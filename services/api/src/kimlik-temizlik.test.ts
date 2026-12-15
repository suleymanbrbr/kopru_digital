import { randomUUID } from 'node:crypto';

import { createDb, type Database } from '@kopru/service-kit';
import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  DOGRULAMA_SAKLAMA_GUN,
  OTP_ISTEK_SAKLAMA_SAAT,
  OTURUM_SAKLAMA_GUN,
  SINIF_KODU_DENEME_SAKLAMA_GUN,
  kimlikKayitlariniTemizle,
} from './sistem/kimlik-temizlik.js';
import {
  dbYok,
  izoleVeritabani,
  otpIleGiris,
  testServisi,
  type TestServisi,
} from './test/yardimcilar.js';

/** S1-14: `hesap.otp_istekleri` ve benzeri biriken kimlik tablolarinin gunluk temizligi. */
describe.skipIf(dbYok())('kimlik kayitlari temizligi', () => {
  // Ayri veritabani: ortak test veritabaninda paralel testlerin OTP akisi (Better Auth) suresi dolmus
  // dogrulama kayitlarini toptan siler ve bu testin "suresi dolmus ama saklama penceresinde" satirini
  // yarisarak goturuyordu.
  let iz: Awaited<ReturnType<typeof izoleVeritabani>>;
  let t: TestServisi;
  let sistem: postgres.Sql;
  let sistemDb: Database;
  const sonek = randomUUID().slice(0, 8);

  beforeAll(async () => {
    iz = await izoleVeritabani();
    t = testServisi({ RATE_LIMIT_MAX: '100000' }, iz.urls);
    sistem = postgres(iz.urls.sistemUrl, { max: 3, onnotice: () => undefined });
    sistemDb = createDb({ url: iz.urls.sistemUrl, max: 4 });
  }, 60_000);
  afterAll(async () => {
    await sistemDb.close();
    await t.service.stop();
    await sistem.end();
    await iz.temizle();
  }, 60_000);

  const saat = (n: number) => `${String(n)} hours`;

  it('saklama suresini asan satirlari siler, pencere icindekilere dokunmaz; ikinci calistirma bir sey silmez', async () => {
    // Better Auth OTP olusturken suresi dolmus dogrulama kayitlarini kendisi de siler: once o akis calisir.
    const g = await otpIleGiris(t);
    const eski = `eski-${sonek}`;
    const yeni = `yeni-${sonek}`;
    // Hiz siniri pencereleri (1 saat / 15 dk) saklama suresinden (48 saat) kisadir.
    expect(OTP_ISTEK_SAKLAMA_SAAT).toBeGreaterThan(24);
    await sistem`insert into hesap.otp_istekleri (id, tanimlayici, created_at) values
      (${uuidv7()}, ${eski}, now() - ${saat(OTP_ISTEK_SAKLAMA_SAAT + 1)}::interval),
      (${uuidv7()}, ${eski}, now() - ${saat(OTP_ISTEK_SAKLAMA_SAAT + 100)}::interval),
      (${uuidv7()}, ${yeni}, now() - interval '2 hours'),
      (${uuidv7()}, ${yeni}, now() - ${saat(OTP_ISTEK_SAKLAMA_SAAT - 1)}::interval),
      (${uuidv7()}, ${yeni}, now())`;
    await sistem`insert into hesap.dogrulamalar (id, tanimlayici, deger, expires_at) values
      (${uuidv7()}, ${eski}, '1', now() - ${`${String(DOGRULAMA_SAKLAMA_GUN + 1)} days`}::interval),
      (${uuidv7()}, ${yeni}, '1', now() - interval '1 hour'),
      (${uuidv7()}, ${yeni}, '1', now() + interval '5 minutes')`;
    const eskiOturum = uuidv7();
    await sistem`insert into hesap.oturumlar (id, kullanici_id, belirtec, expires_at) values
      (${eskiOturum}, ${g.kullaniciId}, ${`b-${sonek}`}, now() - ${`${String(OTURUM_SAKLAMA_GUN + 1)} days`}::interval)`;

    // Sinif kodu deneme sayaci: eski (engeli de bitmis) silinir; yeni ve aktif engelli satir kalir.
    const gun = `${String(SINIF_KODU_DENEME_SAKLAMA_GUN + 1)} days`;
    await sistem`insert into hesap.sinif_kodu_denemeleri (id, anahtar_ozeti, pencere_basi, sayi, engel_bitis, updated_at) values
      (${uuidv7()}, ${`eski-${sonek}`}, now() - ${gun}::interval, 2, null, now() - ${gun}::interval),
      (${uuidv7()}, ${`yeni-${sonek}`}, now() - interval '1 minute', 2, null, now()),
      (${uuidv7()}, ${`engelli-${sonek}`}, now() - interval '1 minute', 5, now() + interval '10 minutes', now() - ${gun}::interval)`;

    const ozet = await kimlikKayitlariniTemizle(sistemDb);
    expect(ozet.otpIstekleri).toBeGreaterThanOrEqual(2);
    expect(ozet.dogrulamalar).toBeGreaterThanOrEqual(1);
    expect(ozet.oturumlar).toBeGreaterThanOrEqual(1);

    const kalan = async (tanimlayici: string, tablo: 'otp_istekleri' | 'dogrulamalar') =>
      (
        await sistem<{ n: number }[]>`select count(*)::int n from ${sistem(`hesap.${tablo}`)}
          where tanimlayici = ${tanimlayici}`
      )[0]?.n;
    expect(await kalan(eski, 'otp_istekleri')).toBe(0);
    expect(await kalan(yeni, 'otp_istekleri')).toBe(3);
    expect(await kalan(eski, 'dogrulamalar')).toBe(0);
    expect(await kalan(yeni, 'dogrulamalar')).toBe(2);
    const [oturumlar] = await sistem<{ eski: number; aktif: number }[]>`
      select count(*) filter (where id = ${eskiOturum})::int eski,
             count(*) filter (where id <> ${eskiOturum})::int aktif
      from hesap.oturumlar where kullanici_id = ${g.kullaniciId}`;
    expect(oturumlar?.eski).toBe(0);
    expect(oturumlar?.aktif).toBe(1);
    const sayac = await sistem<{ anahtar_ozeti: string }[]>`
      select anahtar_ozeti from hesap.sinif_kodu_denemeleri where anahtar_ozeti like ${`%-${sonek}`}`;
    expect(sayac.map((r) => r.anahtar_ozeti).sort()).toEqual([`engelli-${sonek}`, `yeni-${sonek}`]);
    expect(ozet.sinifKoduDenemeleri).toBeGreaterThanOrEqual(1);

    // Idempotent: yapilacak is kalmadiysa (bu testin satirlari icin) tekrar silinecek bir sey yok.
    const ikinci = await kimlikKayitlariniTemizle(sistemDb);
    expect(await kalan(yeni, 'otp_istekleri')).toBe(3);
    expect(ikinci.oturumlar).toBe(0);
  });

  it('es zamanli iki calistirma (coklu worker) hata vermez ve toplamda her satir bir kez silinir', async () => {
    const eski = `es-${sonek}`;
    for (let i = 0; i < 40; i++) {
      await sistem`insert into hesap.otp_istekleri (id, tanimlayici, created_at)
        values (${uuidv7()}, ${eski}, now() - ${saat(OTP_ISTEK_SAKLAMA_SAAT + 5)}::interval)`;
    }
    const [a, b] = await Promise.all([
      kimlikKayitlariniTemizle(sistemDb),
      kimlikKayitlariniTemizle(sistemDb),
    ]);
    expect(a.otpIstekleri + b.otpIstekleri).toBeGreaterThanOrEqual(40);
    const [kalan] = await sistem<{ n: number }[]>`
      select count(*)::int n from hesap.otp_istekleri where tanimlayici = ${eski}`;
    expect(kalan?.n).toBe(0);
  });
});
