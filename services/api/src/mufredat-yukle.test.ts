import { readFileSync } from 'node:fs';

import { createDb, type Database } from '@kopru/service-kit';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { duzlestir, mufredatDosyaYolu, mufredatDosyasiOku } from './mufredat-veri.js';
import { mufredatTaslakYukle } from './sistem/mufredat-yukle.js';
import { dersYardimcilari } from './test/ders-yardimcilar.js';
import {
  bearer,
  dbYok,
  hazirPlatformKullanicisi,
  izoleVeritabani,
  testServisi,
  type TestServisi,
} from './test/yardimcilar.js';

const TOHUM = readFileSync(new URL('../scripts/mufredat-tohum.sql', import.meta.url), 'utf8');

describe.skipIf(dbYok())('mufredat katalog yukleme (taslak uretimi)', () => {
  let temizle: () => Promise<void>;
  let t: TestServisi;
  let owner: postgres.Sql;
  let sistem: postgres.Sql;
  let uygulama: postgres.Sql;
  let db: Database;
  let y: ReturnType<typeof dersYardimcilari>;

  beforeAll(async () => {
    const iz = await izoleVeritabani();
    temizle = iz.temizle;
    t = testServisi({ RATE_LIMIT_MAX: '100000' }, iz.urls);
    owner = postgres(iz.urls.ownerUrl, { max: 1, onnotice: () => undefined });
    sistem = postgres(iz.urls.sistemUrl, { max: 2, onnotice: () => undefined });
    uygulama = postgres(iz.urls.appUrl, { max: 1, onnotice: () => undefined });
    db = createDb({ url: iz.urls.sistemUrl, max: 2 });
    y = dersYardimcilari({ t, sistem });
    // Yalniz ornek tohumla kurulmus veritabani (LGS v1 yayinli, 5 ornek konu).
    await sistem.unsafe(TOHUM);
  });

  afterAll(async () => {
    await db.close();
    await uygulama.end();
    await sistem.end();
    await owner.end();
    await t.service.stop();
    await temizle();
  });

  const lgs = mufredatDosyasiOku(mufredatDosyaYolu('lgs'));
  const sayim = async (surum: number) =>
    sistem<{ seviye: string; n: number }[]>`
      select seviye, count(*)::int as n from ogrenme.konular
      where kurum_id is null and katalog_kodu = 'lgs'
        and gecerli_surum_baslangic <= ${surum} and (gecerli_surum_bitis is null or gecerli_surum_bitis > ${surum})
      group by seviye`;

  it('uygulama rolu global konu yazamaz (RLS)', async () => {
    await expect(
      uygulama`insert into ogrenme.konular (id, katalog_kodu, brans_kodu, seviye, ad, sira, gecerli_surum_baslangic)
        values (gen_random_uuid(), 'lgs', 'matematik', 'unite', 'Yetkisiz', 1, 1)`,
    ).rejects.toThrow();
  });

  it('kuru calisma hicbir sey yazmaz; gercek calisma taslak acar ve ornek konulari atlar', async () => {
    const kuru = await mufredatTaslakYukle(db, lgs, { dosyaAdi: 'lgs.json', kuru: true });
    expect(kuru.taslak_acildi).toBe(true);
    expect(kuru.mevcut.unite).toBe(2); // tohumdaki iki unite adla eslesir
    const [{ n } = { n: 0 }] = await sistem<
      { n: number }[]
    >`select count(*)::int as n from ogrenme.mufredat_surumleri where yayinlandi_at is null`;
    expect(n).toBe(0);

    const r = await mufredatTaslakYukle(db, lgs, { dosyaAdi: 'lgs.json' });
    expect(r.taslak_surum_no).toBe(2);
    expect(r.taslak_acildi).toBe(true);
    const dosyada = duzlestir(lgs).length;
    const mevcut = r.mevcut.unite + r.mevcut.konu + r.mevcut.alt_konu;
    const eklenen = r.eklenen.unite + r.eklenen.konu + r.eklenen.alt_konu;
    expect(mevcut).toBe(5);
    expect(eklenen).toBe(dosyada - 5);
    const [{ d } = { d: 0 }] = await sistem<{ d: number }[]>`
      select count(*)::int as d from ogrenme.mufredat_degisiklikleri where katalog_kodu = 'lgs' and surum_no = 2 and tur = 'ekle'`;
    expect(d).toBe(eklenen);
    const [{ a } = { a: 0 }] = await sistem<{ a: number }[]>`
      select count(*)::int as a from hesap.denetim_kayitlari where eylem = 'sistem.mufredat_yukle'`;
    expect(a).toBe(1);
  }, 120_000);

  it('idempotent: ikinci calisma degisiklik yapmaz, taslak ve denetim eklemez', async () => {
    const r = await mufredatTaslakYukle(db, lgs, { dosyaAdi: 'lgs.json' });
    expect(r.taslak_surum_no).toBeNull();
    expect(r.eklenen).toEqual({ unite: 0, konu: 0, alt_konu: 0 });
    const [{ s } = { s: 0 }] = await sistem<
      { s: number }[]
    >`select count(*)::int as s from ogrenme.mufredat_surumleri where katalog_kodu = 'lgs'`;
    expect(s).toBe(2);
    const [{ a } = { a: 0 }] = await sistem<{ a: number }[]>`
      select count(*)::int as a from hesap.denetim_kayitlari where eylem = 'sistem.mufredat_yukle'`;
    expect(a).toBe(1);
  }, 120_000);

  it("yeni kurum yayina kadar taslagi gormez; yayindan sonra konular API'den okunur ve ağaç doğru", async () => {
    const kurum = await y.kur();
    // Taslak (surum 2) yayinli degil: kuruma gorunmez (en yuksek yayinli = 1 -> 5 konu).
    const once = await y.app.inject({
      url: `/v1/ogrenme/kurumlar/${kurum.k.kurumId}/konular?katalog_kodu=lgs&limit=200`,
      headers: bearer(kurum.k.token),
    });
    expect(once.statusCode, once.body).toBe(200);
    expect(once.json<{ konular: unknown[] }>().konular).toHaveLength(5);

    const plat = await hazirPlatformKullanicisi(t, sistem, 'yonetici');
    const yayin = await y.app.inject({
      method: 'POST',
      url: '/platform/mufredat/kataloglar/lgs/taslak/yayinla',
      headers: bearer(plat.token),
      payload: { not: 'LGS taslağı yüklendi ve yayınlandı (test).' },
    });
    expect(yayin.statusCode, yayin.body).toBe(200);

    const sonra = await y.app.inject({
      url: `/v1/ogrenme/kurumlar/${kurum.k.kurumId}/konular?katalog_kodu=lgs&brans_kodu=matematik&seviye=unite&limit=200`,
      headers: bearer(kurum.k.token),
    });
    expect(sonra.statusCode, sonra.body).toBe(200);
    const uniteler = sonra.json<{ konular: { ad: string; sinif_seviyesi: number }[] }>().konular;
    const beklenen = lgs.branslar.find((b) => b.brans_kodu === 'matematik')?.uniteler.length ?? -1;
    expect(uniteler).toHaveLength(beklenen);
    expect(uniteler.every((u) => u.sinif_seviyesi === 8)).toBe(true);
    const say = await sayim(2);
    const toplam = say.reduce((s, x) => s + x.n, 0);
    expect(toplam).toBe(duzlestir(lgs).length);
  }, 120_000);
  it('okul katalogu: ayni branş farkli siniflarda ayri bolum yuklenir, ikinci calisma degisiklik yapmaz', async () => {
    const okul = mufredatDosyasiOku(mufredatDosyaYolu('okul'));
    const r = await mufredatTaslakYukle(db, okul, { dosyaAdi: 'okul.json' });
    const dosyada = duzlestir(okul).length;
    expect(r.taslak_acildi).toBe(true);
    expect(r.eklenen.unite + r.eklenen.konu + r.eklenen.alt_konu).toBe(dosyada);
    const siniflar = await sistem<{ sinif_seviyesi: number }[]>`
      select distinct sinif_seviyesi from ogrenme.konular
      where kurum_id is null and katalog_kodu = 'okul' and brans_kodu = 'matematik' order by 1`;
    expect(siniflar.map((x) => x.sinif_seviyesi)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    const [{ n } = { n: 0 }] = await sistem<{ n: number }[]>`
      select count(*)::int as n from ogrenme.konular where kurum_id is null and katalog_kodu = 'okul'`;
    expect(n).toBe(dosyada);
    const ikinci = await mufredatTaslakYukle(db, okul, { dosyaAdi: 'okul.json' });
    expect(ikinci.taslak_surum_no).toBeNull();
    expect(ikinci.eklenen).toEqual({ unite: 0, konu: 0, alt_konu: 0 });
  }, 120_000);
});
