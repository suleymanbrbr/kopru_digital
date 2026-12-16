import { createDb, type Database } from '@kopru/service-kit';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  bearer,
  dbYok,
  hazirPlatformKullanicisi,
  izoleVeritabani,
  otpIleGiris,
  rastgeleTelefon,
  testServisi,
  yeniIp,
  type HazirPlatformKullanicisi,
  type TestServisi,
} from './test/yardimcilar.js';

interface Hata {
  error: { code: string; message: string };
}

const DEMO_KOD = '482915';
const TOHUM = '+905551110001';

describe.skipIf(dbYok())('giriş izin listesi ve demo giriş kodu', () => {
  let iz: Awaited<ReturnType<typeof izoleVeritabani>>;
  let kapali: TestServisi;
  let zorunlu: TestServisi;
  let demo: TestServisi;
  let sistem: postgres.Sql;
  let sistemDb: Database;
  let yonetici: HazirPlatformKullanicisi;
  let destek: HazirPlatformKullanicisi;

  beforeAll(async () => {
    iz = await izoleVeritabani();
    const ortak = { RATE_LIMIT_MAX: '100000' };
    kapali = testServisi(ortak, iz.urls);
    zorunlu = testServisi(
      { ...ortak, GIRIS_IZIN_LISTESI: 'zorunlu', GIRIS_IZINLI_TELEFONLAR: TOHUM },
      iz.urls,
    );
    demo = testServisi(
      {
        ...ortak,
        GIRIS_IZIN_LISTESI: 'zorunlu',
        SMS_SAGLAYICI: 'demo',
        DEMO_GIRIS_KODU: DEMO_KOD,
        GIRIS_IZINLI_TELEFONLAR: TOHUM,
      },
      iz.urls,
    );
    sistem = postgres(iz.urls.sistemUrl, { max: 3, onnotice: () => undefined });
    sistemDb = createDb({ url: iz.urls.sistemUrl, max: 2 });
    // Platform kullanicilari izin listesi kapali servisle hazirlanir; belirtec ayni anahtarlarla her serviste gecer.
    yonetici = await hazirPlatformKullanicisi(kapali, sistem, 'yonetici');
    destek = await hazirPlatformKullanicisi(kapali, sistem, 'destek');
  }, 60_000);
  afterAll(async () => {
    await kapali.service.stop();
    await zorunlu.service.stop();
    await demo.service.stop();
    await sistem.end();
    await sistemDb.close();
    await iz.temizle();
  }, 60_000);

  const otpIste = (servis: TestServisi, telefon: string) =>
    servis.service.app.inject({
      method: 'POST',
      url: '/auth/otp/gonder',
      remoteAddress: yeniIp(),
      payload: { telefon },
    });
  const otpDogrula = (servis: TestServisi, telefon: string, kod: string) =>
    servis.service.app.inject({
      method: 'POST',
      url: '/auth/otp/dogrula',
      remoteAddress: yeniIp(),
      payload: { telefon, kod },
    });
  const izinEkle = async (telefon: string) => {
    await sistem`insert into hesap.giris_izinleri (id, telefon_e164) values (gen_random_uuid(), ${telefon})`;
  };
  const kullaniciSayisi = async (telefon: string) =>
    (
      await sistem`select count(*)::int as n from hesap.kullanicilar where telefon_e164 = ${telefon}`
    )[0]?.n as number;

  describe('izin listesi kapalı (varsayılan)', () => {
    it('listede olmayan numara dahil herkes giriş yapabilir', async () => {
      const g = await otpIleGiris(kapali);
      expect(g.oturum.length).toBeGreaterThan(10);
    });
  });

  describe('GIRIS_IZIN_LISTESI=zorunlu', () => {
    it('listede olmayan numara için OTP isteği 403 giris_izinli_degil; SMS gitmez, kullanıcı oluşmaz', async () => {
      const telefon = rastgeleTelefon();
      const r = await otpIste(zorunlu, telefon);
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error).toMatchObject({
        code: 'giris_izinli_degil',
        message: 'Bu numara şu an giriş için tanımlı değil.',
      });
      expect(zorunlu.sms.mesajlar).toHaveLength(0);
      expect(await kullaniciSayisi(telefon)).toBe(0);
    });

    it('doğrulama da izin listesine bağlıdır: listede olmayan numara hangi kodla olursa olsun 403', async () => {
      const r = await otpDogrula(zorunlu, rastgeleTelefon(), '123456');
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('giris_izinli_degil');
    });

    it('ortam tohumundaki numara giriş yapar', async () => {
      const g = await otpIleGiris(zorunlu, TOHUM);
      expect(g.telefon).toBe(TOHUM);
    });

    it('geçersiz telefon izin kontrolünden önce 400 gecersiz_telefon verir', async () => {
      const r = await otpIste(zorunlu, '1234567890');
      expect(r.statusCode).toBe(400);
      expect(r.json<Hata>().error.code).toBe('gecersiz_telefon');
    });

    it('veritabanı tablosundaki numara giriş yapar; silinince OTP isteği yeniden reddedilir', async () => {
      const telefon = rastgeleTelefon();
      expect((await otpIste(zorunlu, telefon)).statusCode).toBe(403);
      await izinEkle(telefon);
      const g = await otpIleGiris(zorunlu, telefon);
      expect(g.telefon).toBe(telefon);
      await sistem`delete from hesap.giris_izinleri where telefon_e164 = ${telefon}`;
      expect((await otpIste(zorunlu, telefon)).statusCode).toBe(403);
    });

    it('uygulama rolü tabloya yazamaz (yalnız okur)', async () => {
      const app = postgres(iz.urls.appUrl, { max: 1, onnotice: () => undefined });
      try {
        await expect(app`select count(*) from hesap.giris_izinleri`).resolves.toBeDefined();
        await expect(
          app`insert into hesap.giris_izinleri (id, telefon_e164) values (gen_random_uuid(), '+905559990000')`,
        ).rejects.toThrow(/permission denied/);
        await expect(app`delete from hesap.giris_izinleri`).rejects.toThrow(/permission denied/);
        await expect(app`update hesap.giris_izinleri set "not" = 'x'`).rejects.toThrow(
          /permission denied/,
        );
      } finally {
        await app.end();
      }
    });
  });

  describe('SMS_SAGLAYICI=demo', () => {
    it('izinli numara demo koduyla giriş yapar; SMS gönderilmez; yeni kullanıcı oluşur', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      const gonder = await otpIste(demo, telefon);
      expect(gonder.statusCode).toBe(200);
      expect(gonder.json()).toMatchObject({ gonderildi: true, gecerlilik_sn: 300 });
      expect(demo.sms.mesajlar).toHaveLength(0);
      const r = await otpDogrula(demo, telefon, DEMO_KOD);
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json<{ yeni_kullanici: boolean; oturum_belirteci: string }>()).toMatchObject({
        yeni_kullanici: true,
      });
      expect(await kullaniciSayisi(telefon)).toBe(1);
      // Kod tek kullanimliktir: ayni kodla ikinci dogrulama yeni bir OTP istegi olmadan reddedilir.
      expect((await otpDogrula(demo, telefon, DEMO_KOD)).statusCode).toBeGreaterThanOrEqual(400);
    });

    it('ortam tohumundaki numara demo koduyla girer', async () => {
      expect((await otpIste(demo, TOHUM)).statusCode).toBe(200);
      expect((await otpDogrula(demo, TOHUM, DEMO_KOD)).statusCode).toBe(200);
    });

    it('yanlış kod reddedilir ve oturum açılmaz', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      await otpIste(demo, telefon);
      const r = await otpDogrula(demo, telefon, '000000');
      expect(r.statusCode).toBe(400);
      expect(r.json<Hata>().error.code).toBe('kod_gecersiz');
      expect(await kullaniciSayisi(telefon)).toBe(0);
    });

    it('OTP istenmeden demo kodu işe yaramaz', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      const r = await otpDogrula(demo, telefon, DEMO_KOD);
      expect(r.statusCode).toBeGreaterThanOrEqual(400);
      expect(await kullaniciSayisi(telefon)).toBe(0);
    });

    it('izinli olmayan numara demo kodunu bilse de giremez (istek ve doğrulama 403)', async () => {
      const telefon = rastgeleTelefon();
      const gonder = await otpIste(demo, telefon);
      expect(gonder.statusCode).toBe(403);
      expect(gonder.json<Hata>().error.code).toBe('giris_izinli_degil');
      const r = await otpDogrula(demo, telefon, DEMO_KOD);
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('giris_izinli_degil');
      expect(await kullaniciSayisi(telefon)).toBe(0);
    });

    it('istekten sonra numara listeden çıkarılırsa demo kodu artık geçmez', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      await otpIste(demo, telefon);
      await sistem`delete from hesap.giris_izinleri where telefon_e164 = ${telefon}`;
      expect((await otpDogrula(demo, telefon, DEMO_KOD)).statusCode).toBe(403);
    });

    it('deneme sınırı korunur: 5 yanlış denemeden sonra doğru demo kodu da reddedilir', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      await otpIste(demo, telefon);
      for (let i = 0; i < 5; i++) {
        expect((await otpDogrula(demo, telefon, '000000')).statusCode).toBe(400);
      }
      const r = await otpDogrula(demo, telefon, DEMO_KOD);
      expect(r.statusCode).toBeGreaterThanOrEqual(400);
      expect(r.statusCode).not.toBe(200);
      expect(await kullaniciSayisi(telefon)).toBe(0);
    });

    it('OTP istek hız sınırı korunur: aynı numara saatte en fazla 5 istek', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      for (let i = 0; i < 5; i++) expect((await otpIste(demo, telefon)).statusCode).toBe(200);
      const r = await otpIste(demo, telefon);
      expect(r.statusCode).toBe(429);
    });
  });

  describe('platform uçları (/platform/giris-izinleri)', () => {
    const cagri = (method: 'GET' | 'POST', url: string, token: string | null, payload?: unknown) =>
      kapali.service.app.inject({
        method,
        url,
        ...(token ? { headers: bearer(token) } : {}),
        ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
      });

    it('kimliksiz 401, destek rolü 403 (liste dahil), yönetici 200', async () => {
      expect((await cagri('GET', '/platform/giris-izinleri', null)).statusCode).toBe(401);
      for (const [m, u, g] of [
        ['GET', '/platform/giris-izinleri', undefined],
        ['POST', '/platform/giris-izinleri', { telefon: '+905551119999' }],
        ['POST', '/platform/giris-izinleri/0197a1b2-0000-7000-8000-000000000000/sil', {}],
      ] as const) {
        const r = await cagri(m, u, destek.token, g);
        expect(r.statusCode, `${m} ${u}`).toBe(403);
        expect(r.json<Hata>().error.code).toBe('platform_izin_yok');
      }
      expect((await cagri('GET', '/platform/giris-izinleri', yonetici.token)).statusCode).toBe(200);
    });

    it('ikinci adımı tamamlamamış yönetici erişemez', async () => {
      const yarim = await hazirPlatformKullanicisi(kapali, sistem, 'yonetici', false);
      const r = await cagri('GET', '/platform/giris-izinleri', yarim.token);
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('ikinci_adim_gerekli');
    });

    it('ekle (normalleştirir, maskeler), tekrarı 409, listele, giriş aç, sil, giriş kapat; denetimde ham telefon yok', async () => {
      const telefon = rastgeleTelefon();
      const ham = `0${telefon.slice(3)}`;
      const ekle = await cagri('POST', '/platform/giris-izinleri', yonetici.token, {
        telefon: ham,
        not: 'Ahmet hoca',
      });
      expect(ekle.statusCode, ekle.body).toBe(200);
      const kayit = ekle.json<{ id: string; telefon_maskeli: string; not: string | null }>();
      expect(kayit.not).toBe('Ahmet hoca');
      expect(kayit.telefon_maskeli).toContain('***');
      // Kayitlar ayirt edilebilsin: son dort hane gorunur (`+90 5** *** 12 34`).
      expect(kayit.telefon_maskeli).toBe(
        `+90 ${telefon[3] ?? ''}** *** ${telefon.slice(-4, -2)} ${telefon.slice(-2)}`,
      );
      expect(JSON.stringify(kayit)).not.toContain(telefon.slice(3));
      expect(
        (await cagri('POST', '/platform/giris-izinleri', yonetici.token, { telefon })).statusCode,
      ).toBe(409);
      expect(
        (await cagri('POST', '/platform/giris-izinleri', yonetici.token, { telefon: '1234567890' }))
          .statusCode,
      ).toBe(400);

      const liste = await cagri('GET', '/platform/giris-izinleri', yonetici.token);
      const l = liste.json<{
        izinler: { id: string }[];
        mod: string;
        env_tohum_sayisi: number;
      }>();
      expect(l.mod).toBe('kapali');
      expect(l.env_tohum_sayisi).toBe(0);
      expect(l.izinler.some((i) => i.id === kayit.id)).toBe(true);
      expect(liste.body).not.toContain(telefon.slice(3));

      // Tabloya eklenen numara izin listesi zorunlu serviste giris yapabilir.
      expect((await otpIleGiris(zorunlu, telefon)).telefon).toBe(telefon);

      const sil = await cagri(
        'POST',
        `/platform/giris-izinleri/${kayit.id}/sil`,
        yonetici.token,
        {},
      );
      expect(sil.statusCode).toBe(200);
      expect(sil.json()).toEqual({ id: kayit.id, silindi: true });
      expect(
        (await cagri('POST', `/platform/giris-izinleri/${kayit.id}/sil`, yonetici.token, {}))
          .statusCode,
      ).toBe(404);
      expect((await otpIste(zorunlu, telefon)).statusCode).toBe(403);

      const denetim = await sistem`
        select eylem, hedef_id::text as hedef_id, sonra::text as sonra from hesap.denetim_kayitlari
        where eylem like 'platform.giris_izni_%' order by created_at`;
      const eylemler = denetim.map((d) => d.eylem as string);
      expect(eylemler).toEqual(expect.arrayContaining(['platform.giris_izni_ekle']));
      expect(eylemler).toEqual(expect.arrayContaining(['platform.giris_izni_sil']));
      const tumu = JSON.stringify(denetim);
      expect(tumu).not.toContain(telefon);
      expect(tumu).not.toContain(telefon.slice(3));
    });

    it('zorunlu modda liste yanıtı mod ve ortam tohumu sayısını bildirir', async () => {
      const r = await zorunlu.service.app.inject({
        method: 'GET',
        url: '/platform/giris-izinleri',
        headers: bearer(yonetici.token),
      });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toMatchObject({ mod: 'zorunlu', env_tohum_sayisi: 1 });
    });
  });
});
