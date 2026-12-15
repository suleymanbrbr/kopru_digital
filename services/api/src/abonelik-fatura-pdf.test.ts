import { randomInt } from 'node:crypto';

import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sahteMedya } from './test/sahte-medya.js';
import {
  bearer,
  dbYok,
  kurumluKullanici,
  testDb,
  testServisi,
  type KurumluKullanici,
} from './test/yardimcilar.js';

const MEDYA_PORT = 40_000 + randomInt(0, 20_000);

interface Hata {
  error: { code: string };
}
interface FaturaListesi {
  faturalar: { id: string; durum: string; fatura_no: string | null; pdf_dosya_id: string | null }[];
  sonraki_imlec: string | null;
}

describe.skipIf(dbYok())('abonelik: fatura listesi ve PDF adresi', { timeout: 90_000 }, () => {
  const urls = testDb();
  const t = testServisi(
    {
      RATE_LIMIT_MAX: '100000',
      LOG_LEVEL: 'error',
      MEDYA_URL: `http://127.0.0.1:${String(MEDYA_PORT)}`,
      MEDYA_ZAMAN_ASIMI_MS: '1500',
    },
    urls,
  );
  let sistem: postgres.Sql;
  let medya: Awaited<ReturnType<typeof sahteMedya>>;

  beforeAll(async () => {
    if (!urls) return;
    sistem = postgres(urls.sistemUrl, { max: 2, onnotice: () => undefined });
    medya = await sahteMedya(
      async () =>
        (await t.service.app.inject({ url: '/.well-known/jwks.json' })).json<{ keys: never[] }>(),
      () => t.service.app.kimlik.issuer,
      MEDYA_PORT,
    );
  });
  afterAll(async () => {
    await medya.kapat();
    await t.service.stop();
    await sistem.end();
  });

  const ab = (k: KurumluKullanici, yol: string) => `/v1/abonelik/kurumlar/${k.kurumId}${yol}`;
  const al = (k: KurumluKullanici, yol: string) =>
    t.service.app.inject({ url: ab(k, yol), headers: bearer(k.token) });

  /** Kuruma bir odeme + fatura satiri yazar (yalniz sistem rolu yazabilir). */
  async function faturaEkle(
    k: KurumluKullanici,
    ek: { durum?: 'bekliyor' | 'kesildi'; pdf?: string | null } = {},
  ): Promise<string> {
    const [ab0] = await sistem<{ id: string }[]>`
      select id from abonelik.abonelikler where kurum_id = ${k.kurumId} limit 1`;
    const odeme = uuidv7();
    await sistem`insert into abonelik.abonelik_odemeleri
      (id, kurum_id, abonelik_id, kaynak, dis_islem_id, durum, tutar_kurus, kdv_kurus, donem_baslangic_at, donem_bitis_at, odeme_at)
      values (${odeme}, ${k.kurumId}, ${ab0?.id ?? ''}, 'iyzico', ${`islem_${odeme}`}, 'basarili', 120, 20, now(), now() + interval '30 days', now())`;
    const id = uuidv7();
    const kesildi = ek.durum === 'kesildi';
    await sistem`insert into abonelik.faturalar
      (id, kurum_id, odeme_id, durum, fatura_no, ettn, kesim_at, pdf_dosya_id, alici_unvan, alici_vergi_no, alici_adres, matrah_kurus, kdv_kurus, toplam_kurus, kdv_orani)
      values (${id}, ${k.kurumId}, ${odeme}, ${ek.durum ?? 'bekliyor'}, ${kesildi ? `T${id.slice(-8)}` : null},
              ${kesildi ? id : null}, ${kesildi ? new Date() : null}, ${ek.pdf ?? null},
              'Ünvan', '1234567890', '{}'::jsonb, 100, 20, 120, 20)`;
    return id;
  }

  it('liste: yeniden eskiye, imlecle sayfali; yalniz kendi kurumunun faturalari', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const baska = await kurumluKullanici(t, 'kurum');
    const idler: string[] = [];
    for (let i = 0; i < 3; i++) idler.push(await faturaEkle(k));
    await faturaEkle(baska);

    const ilk = await al(k, '/faturalar?limit=2');
    expect(ilk.statusCode).toBe(200);
    const s1 = ilk.json<FaturaListesi>();
    expect(s1.faturalar.map((f) => f.id)).toEqual([idler[2], idler[1]]);
    expect(s1.sonraki_imlec).toBe(idler[1]);

    const ikinci = await al(k, `/faturalar?limit=2&imlec=${s1.sonraki_imlec ?? ''}`);
    const s2 = ikinci.json<FaturaListesi>();
    expect(s2.faturalar.map((f) => f.id)).toEqual([idler[0]]);
    expect(s2.sonraki_imlec).toBeNull();

    expect((await al(k, '/faturalar?imlec=gecersiz')).statusCode).toBe(400);
  });

  it('pdf-adresi: PDF hazirsa 200 ve imzali adres; medya kurum ve dosya ile cagrilir', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const dosya = uuidv7();
    const fatura = await faturaEkle(k, { durum: 'kesildi', pdf: dosya });
    medya.durum.mod = 'tamam';
    const onceki = medya.istekler.length;
    const res = await al(k, `/faturalar/${fatura}/pdf-adresi`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ url: `https://depo.test/${dosya}` });
    expect(Object.keys(res.json<object>()).sort()).toEqual([
      'gecerlilik_bitis_at',
      'mime_tipi',
      'url',
    ]);
    expect(medya.istekler.slice(onceki)).toEqual([
      expect.objectContaining({ kurum_id: k.kurumId, dosya_idleri: [dosya] }),
    ]);
  });

  it('pdf-adresi: PDF yoksa 409 fatura_pdf_hazir_degil; medya cagrilmaz', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const fatura = await faturaEkle(k, { durum: 'kesildi', pdf: null });
    const onceki = medya.istekler.length;
    const res = await al(k, `/faturalar/${fatura}/pdf-adresi`);
    expect(res.statusCode).toBe(409);
    expect(res.json<Hata>().error.code).toBe('fatura_pdf_hazir_degil');
    expect(medya.istekler.length).toBe(onceki);
  });

  it('pdf-adresi: medya hata donerse 503 (409 degil); olmayan fatura 404', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const fatura = await faturaEkle(k, { durum: 'kesildi', pdf: uuidv7() });
    medya.durum.mod = 'hata';
    const res = await al(k, `/faturalar/${fatura}/pdf-adresi`);
    medya.durum.mod = 'tamam';
    expect(res.statusCode).toBe(503);
    expect((await al(k, `/faturalar/${uuidv7()}/pdf-adresi`)).statusCode).toBe(404);
  });

  it('erisim: baska kurumun faturasi 404 (medya cagrilmaz); baska kurumun yolu reddedilir', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const baska = await kurumluKullanici(t, 'kurum');
    const baskaninFaturasi = await faturaEkle(baska, { durum: 'kesildi', pdf: uuidv7() });
    const onceki = medya.istekler.length;
    const res = await al(k, `/faturalar/${baskaninFaturasi}/pdf-adresi`);
    expect(res.statusCode).toBe(404);
    const capraz = await t.service.app.inject({
      url: `/v1/abonelik/kurumlar/${baska.kurumId}/faturalar/${baskaninFaturasi}/pdf-adresi`,
      headers: bearer(k.token),
    });
    expect([403, 404]).toContain(capraz.statusCode);
    const liste = await t.service.app.inject({
      url: `/v1/abonelik/kurumlar/${baska.kurumId}/faturalar`,
      headers: bearer(k.token),
    });
    expect([403, 404]).toContain(liste.statusCode);
    expect(medya.istekler.length).toBe(onceki);
  });

  it('kimliksiz istek 401', async () => {
    const k = await kurumluKullanici(t, 'kurum');
    const res = await t.service.app.inject({
      url: ab(k, `/faturalar/${uuidv7()}/pdf-adresi`),
    });
    expect(res.statusCode).toBe(401);
  });
});
