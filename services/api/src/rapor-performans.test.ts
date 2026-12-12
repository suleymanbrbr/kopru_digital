import { readFileSync } from 'node:fs';

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dersYardimcilari } from './test/ders-yardimcilar.js';
import { bearer, dbYok, testDb, testServisi } from './test/yardimcilar.js';

/**
 * Sartname kalite citasi: "1.000 ogrencili kurumda panel 2 saniyede acilir". Tohum:
 * `scripts/rapor-tohum.sql` (1.000 ogrenci, 50 grup, 30 ogretmen, 30 gunluk yoklama/odev/plan/soru/geri
 * bildirim).
 *
 * Iki katman:
 * - Her kosuda zorunlu (sartname): her uc ve panelin uc ozet ucunu paralel cagirmasi (toplam medyani) < 2 sn.
 * - Ic hedef: her uc < 500 ms. Bu test diger test dosyalari ve servislerle paralel, ayni PostgreSQL'e
 *   karsi kostugundan uc basi sure tam pakette guvenilir olculemiyor (yerelde tek basina 188 ms olan uc
 *   tam pakette en hizli olcumde bile 576 ms, CI'da medyan 503 ms olup testi dusurdu). Pakette hedef
 *   asilirsa yalniz uyari yazilir; tek basina kosuda zorunludur:
 *   `RAPOR_PERF_KATI=1 pnpm --filter @kopru/api exec vitest run src/rapor-performans.test.ts`
 * Uc basi sure 5 olcumun en hizlisidir: paralel yuk sureyi yalniz uzatir, kisaltamaz.
 */
const UC_HEDEF_MS = 500;
const SARTNAME_MS = 2000;
const kati = process.env.RAPOR_PERF_KATI === '1';
describe.skipIf(dbYok())('panel rapor ozetleri performansi (1.000 ogrenci)', () => {
  const urls = testDb();
  const t = testServisi({ RATE_LIMIT_MAX: '100000' });
  let sistem: postgres.Sql;

  beforeAll(() => {
    if (!urls) return;
    sistem = postgres(urls.sistemUrl, { max: 2, onnotice: () => undefined });
  });
  afterAll(async () => {
    await t.service.stop();
    await sistem.end();
  });

  const medyan = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)] ?? 0;

  it('her ozet ucu ve panelin paralel toplami 2 sn altinda; tek basina kosuda uc basi 500 ms altinda', async () => {
    const y = dersYardimcilari({ t, sistem });
    const k = await y.kurumluKullanici();
    const sql = readFileSync(
      new URL('../scripts/rapor-tohum.sql', import.meta.url),
      'utf8',
    ).replaceAll('{{KURUM_ID}}', k.kurumId);
    await sistem.unsafe(sql);
    // ANALYZE yalniz tablo sahibinin (migration rolu) yapabildigi bir islem; canlida autovacuum yapar.
    const sahip = postgres(urls?.ownerUrl ?? '', { max: 1, onnotice: () => undefined });
    await sahip.unsafe('analyze');
    await sahip.end();

    const url = (modul: string, yol: string) => `/v1/${modul}/kurumlar/${k.kurumId}/rapor/${yol}`;
    const ucler = [
      url('hesap', 'ozet?donem=30'),
      url('ders', 'ozet?donem=30'),
      url('ogrenme', 'ozet?donem=30'),
      url('hesap', 'ogrenciler'),
      url('ders', 'devam?donem=30'),
      url('ders', 'anladim?donem=30'),
      url('ogrenme', 'odev?donem=30'),
      url('ogrenme', 'plan?donem=30'),
      url('ogrenme', 'soru?donem=30'),
    ];
    const al = (u: string) => y.app.inject({ url: u, headers: bearer(k.token) });
    // Isinma (plan onbellegi, ilk baglantilar).
    for (const u of ucler) expect((await al(u)).statusCode, u).toBe(200);

    const sonuclar: string[] = [];
    const enHizlilar: number[] = [];
    for (const u of ucler) {
      const sureler: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        const bas = performance.now();
        const res = await al(u);
        sureler.push(performance.now() - bas);
        expect(res.statusCode).toBe(200);
      }
      const enHizli = Math.min(...sureler);
      sonuclar.push(
        `${u.split('/rapor/')[1] ?? u}: ${enHizli.toFixed(0)} ms (medyan ${medyan(sureler).toFixed(0)})`,
      );
      enHizlilar.push(enHizli);
    }
    console.log(`[rapor-performans] ${sonuclar.join(' | ')}`);

    const toplamlar: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const bas = performance.now();
      const yanitlar = await Promise.all(ucler.slice(0, 3).map(al));
      toplamlar.push(performance.now() - bas);
      for (const r of yanitlar) expect(r.statusCode).toBe(200);
    }
    const kurumlar = (await Promise.all(ucler.slice(0, 3).map(al))).map(
      (r) => r.json<{ kurum: unknown }>().kurum,
    );
    console.log(
      `[rapor-performans] ${sonuclar.join(' | ')} | paralel uc ozet medyan ${medyan(toplamlar).toFixed(0)} ms | ` +
        `kurum: ${kurumlar.map((x) => JSON.stringify(x)).join(' ')}`,
    );
    for (const ms of enHizlilar) expect(ms).toBeLessThan(SARTNAME_MS);
    expect(medyan(toplamlar)).toBeLessThan(SARTNAME_MS);
    const yavaslar = sonuclar.filter((_, i) => (enHizlilar[i] ?? 0) >= UC_HEDEF_MS);
    if (kati) expect(yavaslar, `uc basi ${String(UC_HEDEF_MS)} ms hedefi`).toEqual([]);
    else if (yavaslar.length > 0) {
      console.warn(
        `[rapor-performans] uc basi ${String(UC_HEDEF_MS)} ms hedefi paralel pakette asildi ` +
          `(tek basina dogrulayin: RAPOR_PERF_KATI=1): ${yavaslar.join(' | ')}`,
      );
    }

    // Excel: tum sayfalar tek istekte.
    const bas = performance.now();
    const xl = await al(url('ogrenme', 'disa-aktar?donem=30'));
    console.log(`[rapor-performans] disa-aktar: ${(performance.now() - bas).toFixed(0)} ms`);
    expect(xl.statusCode).toBe(200);
  }, 120_000);
});
