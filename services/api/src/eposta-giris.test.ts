import { randomUUID } from 'node:crypto';

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  bearer,
  dbYok,
  hazirPlatformKullanicisi,
  izoleVeritabani,
  otpIleGiris,
  rastgeleTelefon,
  rizaKabulEt,
  tokenAl,
  testServisi,
  yeniIp,
  type HazirPlatformKullanicisi,
  type EpostaYakalayanTestServisi,
} from './test/yardimcilar.js';

interface Hata {
  error: { code: string; message: string; details?: unknown };
}
interface OturumYaniti {
  oturum_belirteci: string;
  kullanici: { id: string; eposta: string | null; telefon_e164: string | null };
  yeni_kullanici: boolean;
}

const NEDEN = 'Test için platform işlemi gerekçesi';
const rastgeleEposta = () => `${randomUUID().slice(0, 8)}@ornek.test`;

/**
 * E-posta kodu (OTP) girisi, ikinci giris yontemi (ADR 0004, 2026-12-17): uclar, yontemler ucu, hiz siniri, hesap
 * esleme, giris izni, davet hedefi ve admin uye ekleme.
 */
describe.skipIf(dbYok())('e-posta kodu girişi', () => {
  let iz: Awaited<ReturnType<typeof izoleVeritabani>>;
  let acik: EpostaYakalayanTestServisi; // smtp, giris izni kapali
  let kapali: EpostaYakalayanTestServisi; // smtp, giris izni zorunlu, KURUM_ACMA=platform
  let log: EpostaYakalayanTestServisi; // EPOSTA_SAGLAYICI=log
  let sistem: postgres.Sql;
  let yonetici: HazirPlatformKullanicisi;

  beforeAll(async () => {
    iz = await izoleVeritabani();
    const ortak = { RATE_LIMIT_MAX: '100000' };
    const smtp = { EPOSTA_SAGLAYICI: 'smtp', SMTP_HOST: 'localhost' };
    acik = testServisi({ ...ortak, ...smtp }, iz.urls);
    kapali = testServisi(
      { ...ortak, ...smtp, GIRIS_IZIN_LISTESI: 'zorunlu', KURUM_ACMA: 'platform' },
      iz.urls,
    );
    log = testServisi(ortak, iz.urls);
    sistem = postgres(iz.urls.sistemUrl, { max: 3, onnotice: () => undefined });
    yonetici = await hazirPlatformKullanicisi(acik, sistem, 'yonetici');
  }, 60_000);
  afterAll(async () => {
    await acik.service.stop();
    await kapali.service.stop();
    await log.service.stop();
    await sistem.end();
    await iz.temizle();
  }, 60_000);

  const gonder = (s: EpostaYakalayanTestServisi, eposta: string, ip = yeniIp()) =>
    s.service.app.inject({
      method: 'POST',
      url: '/auth/eposta-otp/gonder',
      remoteAddress: ip,
      payload: { eposta },
    });
  const dogrula = (s: EpostaYakalayanTestServisi, eposta: string, kod: string, ip = yeniIp()) =>
    s.service.app.inject({
      method: 'POST',
      url: '/auth/eposta-otp/dogrula',
      remoteAddress: ip,
      payload: { eposta, kod },
    });
  const sonKod = (s: EpostaYakalayanTestServisi, adres: string): string => {
    const m = s.eposta.mesajlar.findLast(
      (x) => x.alici === adres.toLowerCase() && x.konu.includes('giriş kodu'),
    );
    const kod = /(\d{6})/.exec(m?.metin ?? '')?.[1];
    if (!kod) throw new Error(`kod e-postası yok: ${adres}`);
    return kod;
  };
  /** Gonder + dogrula; basarili oturum yaniti. */
  async function epostaGiris(s: EpostaYakalayanTestServisi, adres: string) {
    const ip = yeniIp();
    const g = await gonder(s, adres, ip);
    if (g.statusCode !== 200) throw new Error(`gonder: ${g.body}`);
    const d = await dogrula(s, adres, sonKod(s, adres), ip);
    if (d.statusCode !== 200) throw new Error(`dogrula: ${d.body}`);
    const j = d.json<OturumYaniti>();
    return {
      adres,
      oturum: j.oturum_belirteci,
      kullaniciId: j.kullanici.id,
      yeni: j.yeni_kullanici,
      j,
    };
  }
  const platform = (
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: Record<string, unknown>,
    token = yonetici.token,
  ) =>
    acik.service.app.inject({
      method,
      url,
      headers: bearer(token),
      ...(payload ? { payload } : {}),
    });
  const kullaniciSatiri = async (adres: string) =>
    (
      await sistem<
        {
          id: string;
          eposta: string | null;
          dogrulandi: boolean;
          atandi: boolean;
          telefon: string | null;
        }[]
      >`select id, eposta::text, eposta_dogrulandi_at is not null as dogrulandi,
               eposta_atandi_at is not null as atandi, telefon_e164 as telefon
          from hesap.kullanicilar where eposta = ${adres}`
    )[0];

  describe('yöntemler ucu ve kapalı sağlayıcı', () => {
    it('GET /auth/yontemler herkese açık: smtp iken eposta true, log iken false', async () => {
      const a = await acik.service.app.inject({ url: '/auth/yontemler' });
      expect(a.statusCode).toBe(200);
      expect(a.json()).toEqual({ telefon: true, eposta: true });
      const l = await log.service.app.inject({ url: '/auth/yontemler' });
      expect(l.json()).toEqual({ telefon: true, eposta: false });
    });

    it('log sağlayıcıda e-posta uçları 503 eposta_girisi_kapali; telefon girişi çalışır', async () => {
      const g = await gonder(log, rastgeleEposta());
      expect(g.statusCode).toBe(503);
      expect(g.json<Hata>().error.code).toBe('eposta_girisi_kapali');
      const d = await dogrula(log, rastgeleEposta(), '123456');
      expect(d.statusCode).toBe(503);
      expect(d.json<Hata>().error.code).toBe('eposta_girisi_kapali');
      await otpIleGiris(log);
      expect(log.eposta.mesajlar).toHaveLength(0);
    });

    it("Better Auth'un kendi uçları dışarı açık değil", async () => {
      for (const url of [
        '/auth/email-otp/send-verification-otp',
        '/auth/sign-in/email-otp',
        '/auth/email-otp/verify-email',
        '/auth/email-otp/check-verification-otp',
      ]) {
        const r = await acik.service.app.inject({
          method: 'POST',
          url,
          payload: { email: rastgeleEposta(), otp: '123456', type: 'sign-in' },
        });
        // Better Auth isleyicisi baglanmadigi icin bilinmeyen `/auth/*` yolu kimliksiz 401/404 alir; asla 200.
        expect([401, 404], url).toContain(r.statusCode);
      }
    });

    it('geçersiz adres 400; kod biçimi 6 hane', async () => {
      expect((await gonder(acik, 'gecersiz')).statusCode).toBe(400);
      const r = await dogrula(acik, rastgeleEposta(), '12345');
      expect(r.statusCode).toBe(400);
    });
  });

  describe('kod gönderme ve doğrulama', () => {
    it('yeni adres: kod Türkçe, sade ve kişisel veri içermez; giriş yeni hesap açar ve adresi doğrulanmış yazar', async () => {
      const adres = rastgeleEposta();
      const g = await epostaGiris(acik, adres);
      expect(g.yeni).toBe(true);
      const mesaj = acik.eposta.mesajlar.findLast((m) => m.alici === adres);
      expect(mesaj?.konu).toBe('Köprü giriş kodunuz');
      expect(mesaj?.metin).toMatch(/Köprü giriş kodunuz: \d{6}/);
      expect(mesaj?.metin).toContain('5 dakika');
      expect(mesaj?.metin).not.toContain(adres);
      expect(mesaj?.baglamId).toBe('eposta-giris-kodu');
      const satir = await kullaniciSatiri(adres);
      expect(satir).toMatchObject({ id: g.kullaniciId, dogrulandi: true, atandi: false });
      expect(g.j.kullanici.eposta).toBe(adres);
      expect(g.j.kullanici.telefon_e164).toBeNull();
      // Oturum gecerli: token alinir, /ben adresi dogrulanmis gosterir
      const t = await tokenAl(acik, g.oturum);
      const ben = await acik.service.app.inject({
        url: '/v1/hesap/ben',
        headers: bearer(t.accessToken),
      });
      expect(
        ben.json<{ kullanici: { eposta_dogrulandi: boolean }; eposta_acik: boolean }>(),
      ).toMatchObject({
        kullanici: { eposta_dogrulandi: true },
        eposta_acik: true,
      });
    });

    it('aynı adresle ikinci giriş aynı hesaba girer (yeni_kullanici false); büyük/küçük harf fark etmez', async () => {
      const adres = rastgeleEposta();
      const ilk = await epostaGiris(acik, adres);
      const ikinci = await epostaGiris(acik, adres.toUpperCase());
      expect(ikinci.kullaniciId).toBe(ilk.kullaniciId);
      expect(ikinci.yeni).toBe(false);
    });

    it('numaralandırma yok: kayıtlı ve kayıtsız adres için gönderme yanıtı aynıdır', async () => {
      const kayitli = rastgeleEposta();
      await epostaGiris(acik, kayitli);
      const a = await gonder(acik, kayitli);
      const b = await gonder(acik, rastgeleEposta());
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      expect(a.json()).toEqual(b.json());
      expect(a.json()).toEqual({ gonderildi: true, gecerlilik_sn: 300 });
    });

    it('yanlış kod 400 kod_gecersiz; 5 yanlış denemeden sonra doğru kod bile 429 olur (yeni kod gerekir)', async () => {
      const adres = rastgeleEposta();
      const ip = yeniIp();
      expect((await gonder(acik, adres, ip)).statusCode).toBe(200);
      const dogru = sonKod(acik, adres);
      const yanlis = dogru === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i += 1) {
        const r = await dogrula(acik, adres, yanlis, ip);
        expect(r.statusCode).toBe(400);
        expect(r.json<Hata>().error.code).toBe('kod_gecersiz');
      }
      const kilitli = await dogrula(acik, adres, dogru, ip);
      expect(kilitli.statusCode).toBe(429);
      // Yeni kod isteyince tekrar calisir
      expect((await gonder(acik, adres, ip)).statusCode).toBe(200);
      expect((await dogrula(acik, adres, sonKod(acik, adres), ip)).statusCode).toBe(200);
    });

    it('kod tek kullanımlıktır; kodsuz adrese doğrulama 400', async () => {
      const adres = rastgeleEposta();
      const ip = yeniIp();
      await gonder(acik, adres, ip);
      const kod = sonKod(acik, adres);
      expect((await dogrula(acik, adres, kod, ip)).statusCode).toBe(200);
      expect((await dogrula(acik, adres, kod, ip)).statusCode).toBe(400);
      expect((await dogrula(acik, rastgeleEposta(), '123456', ip)).statusCode).toBe(400);
    });

    it('kod veritabanında yalnız özet olarak durur; olaylarda ve denetimde adres ya da kod yok', async () => {
      const adres = rastgeleEposta();
      await gonder(acik, adres);
      const kod = sonKod(acik, adres);
      const [satir] = await sistem<{ deger: string }[]>`
        select deger from hesap.dogrulamalar where tanimlayici = ${`sign-in-otp-${adres}`}`;
      expect(satir?.deger).toBeTruthy();
      expect(satir?.deger).not.toContain(kod);
      await dogrula(acik, adres, kod);
      const [olay] = await sistem<{ n: number }[]>`
        select count(*)::int n from ortak.outbox where payload::text ilike ${`%${adres}%`}`;
      expect(olay?.n).toBe(0);
      const [kayit] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.denetim_kayitlari
         where sonra::text ilike ${`%${adres}%`} or once::text ilike ${`%${adres}%`}`;
      expect(kayit?.n).toBe(0);
    });
  });

  describe('hız sınırları', () => {
    it('adres başına saatte 5 kod: 6. istek 429 retry_after_sn ile', async () => {
      const adres = rastgeleEposta();
      for (let i = 0; i < 5; i += 1) {
        expect((await gonder(acik, adres)).statusCode, String(i)).toBe(200);
      }
      const r = await gonder(acik, adres);
      expect(r.statusCode).toBe(429);
      expect(r.json<Hata>().error.code).toBe('cok_fazla_istek');
      expect(
        (r.json<Hata>().error.details as { retry_after_sn: number }).retry_after_sn,
      ).toBeGreaterThan(0);
    });

    it('IP başına saatte 20 kod: 21. istek (farklı adres) 429', async () => {
      const ip = yeniIp();
      for (let i = 0; i < 20; i += 1) {
        expect((await gonder(acik, rastgeleEposta(), ip)).statusCode, String(i)).toBe(200);
      }
      const r = await gonder(acik, rastgeleEposta(), ip);
      expect(r.statusCode).toBe(429);
      expect(r.json<Hata>().error.message).toContain('Çok fazla kod');
    });
  });

  describe('hesap eşleme', () => {
    /** Telefonla giren kullanici Hesabim'dan adres ekler ve baglantiyla dogrular. */
    async function telefonKullanicisiEpostaDogrular(adres: string) {
      const g = await otpIleGiris(acik);
      const t = await tokenAl(acik, g.oturum);
      const ekle = await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(t.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: adres },
      });
      expect(ekle.statusCode, ekle.body).toBe(200);
      const baglanti = /belirtec=([^\s]+)/.exec(
        acik.eposta.mesajlar.findLast((m) => m.alici === adres)?.metin ?? '',
      );
      const dogrulama = await acik.service.app.inject({
        url: `/auth/eposta/dogrula?belirtec=${baglanti?.[1] ?? ''}`,
      });
      expect(dogrulama.statusCode, dogrulama.body).toBe(200);
      return g;
    }

    it('telefonla giren kullanıcı Hesabım’dan e-posta ekleyip doğrularsa e-postayla aynı hesaba girer', async () => {
      const adres = rastgeleEposta();
      const tel = await telefonKullanicisiEpostaDogrular(adres);
      const e = await epostaGiris(acik, adres);
      expect(e.kullaniciId).toBe(tel.kullaniciId);
      expect(e.yeni).toBe(false);
      expect(e.j.kullanici.telefon_e164).toBe(tel.telefon);
      // Telefonla yeniden giris de ayni hesap
      expect((await otpIleGiris(acik, tel.telefon)).kullaniciId).toBe(tel.kullaniciId);
    });

    it('başka hesapta DOĞRULANMAMIŞ duran adres: OTP ile sahipliği kanıtlayan kazanır, adres o hesaptan bırakılır', async () => {
      const adres = rastgeleEposta();
      const yazan = await otpIleGiris(acik);
      const t = await tokenAl(acik, yazan.oturum);
      const ekle = await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(t.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: adres },
      });
      expect(ekle.statusCode).toBe(200);
      expect(await kullaniciSatiri(adres)).toMatchObject({
        id: yazan.kullaniciId,
        dogrulandi: false,
      });

      const sahip = await epostaGiris(acik, adres);
      expect(sahip.kullaniciId).not.toBe(yazan.kullaniciId);
      expect(sahip.yeni).toBe(true);
      expect(await kullaniciSatiri(adres)).toMatchObject({
        id: sahip.kullaniciId,
        dogrulandi: true,
      });
      // Yazan kisinin hesabi duruyor: telefonuyla girer, adresi artik yok
      const [yazanSatir] = await sistem<{ eposta: string | null; telefon: string | null }[]>`
        select eposta::text, telefon_e164 as telefon from hesap.kullanicilar where id = ${yazan.kullaniciId}`;
      expect(yazanSatir).toEqual({ eposta: null, telefon: yazan.telefon });
      expect((await otpIleGiris(acik, yazan.telefon)).kullaniciId).toBe(yazan.kullaniciId);
    });

    it('yanlış kodla başkasının doğrulanmamış adresi bırakılmaz (hesaba dokunulmaz)', async () => {
      const adres = rastgeleEposta();
      const yazan = await otpIleGiris(acik);
      const t = await tokenAl(acik, yazan.oturum);
      await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(t.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: adres },
      });
      const ip = yeniIp();
      await gonder(acik, adres, ip);
      const dogru = sonKod(acik, adres);
      const yanlis = dogru === '000000' ? '111111' : '000000';
      const r = await dogrula(acik, adres, yanlis, ip);
      expect(r.statusCode).toBe(400);
      expect(await kullaniciSatiri(adres)).toMatchObject({ id: yazan.kullaniciId });
    });

    it('doğrulanmış sahibi olan adres: o hesaba girilir, başka hesap açılmaz', async () => {
      const adres = rastgeleEposta();
      const ilk = await epostaGiris(acik, adres);
      const [say] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.kullanicilar where eposta = ${adres}`;
      expect(say?.n).toBe(1);
      const tekrar = await epostaGiris(acik, adres);
      expect(tekrar.kullaniciId).toBe(ilk.kullaniciId);
    });
  });

  describe('kapalı kayıt: giriş izni, admin ve davet', () => {
    let kurumId = '';
    let sahipEposta = '';
    let sahipToken = '';

    const izinsiz = async (adres: string) => {
      const g = await gonder(kapali, adres);
      expect(g.statusCode).toBe(403);
      expect(g.json<Hata>().error.code).toBe('giris_izinli_degil');
      expect(g.json<Hata>().error.message).toBe(
        'Bu e-posta adresi şu an giriş için tanımlı değil.',
      );
      const d = await dogrula(kapali, adres, '123456');
      expect(d.statusCode).toBe(403);
      expect(d.json<Hata>().error.code).toBe('giris_izinli_degil');
    };

    beforeAll(async () => {
      sahipEposta = rastgeleEposta();
      const r = await platform('POST', '/platform/kurumlar', {
        ad: 'E-posta Kurumu',
        tur: 'kurum',
        eposta: sahipEposta.toUpperCase(),
        rol: 'yonetici',
        sahip_gorunen_ad: 'Yönetici Ada',
      });
      expect(r.statusCode, r.body).toBe(201);
      const govde = r.json<{
        kurum: {
          id: string;
          sahipler: { telefon_maskeli: string | null; eposta_maskeli: string | null }[];
        };
        sahip_yeni_kullanici: boolean;
      }>();
      kurumId = govde.kurum.id;
      expect(govde.sahip_yeni_kullanici).toBe(true);
      expect(govde.kurum.sahipler[0]?.telefon_maskeli).toBeNull();
      expect(govde.kurum.sahipler[0]?.eposta_maskeli).toMatch(/^[0-9a-f]\*\*\*@o\*\*\*\.test$/);
      expect(r.body).not.toContain(sahipEposta);
    });

    it('admin: e-postayla eklenen kişinin hesabı adresle, doğrulanmamış ve atanmış olarak açılır', async () => {
      expect(await kullaniciSatiri(sahipEposta)).toMatchObject({
        dogrulandi: false,
        atandi: true,
        telefon: null,
      });
    });

    it('telefon ya da e-posta: ikisi birden ya da hiçbiri 400; denetimde adres yok', async () => {
      const iki = await platform('POST', '/platform/kurumlar', {
        ad: 'X',
        tur: 'kurum',
        eposta: rastgeleEposta(),
        telefon: rastgeleTelefon(),
      });
      expect(iki.statusCode).toBe(400);
      const hic = await platform('POST', '/platform/kurumlar', { ad: 'X', tur: 'kurum' });
      expect(hic.statusCode).toBe(400);
      const uyeIki = await platform('POST', `/platform/kurumlar/${kurumId}/uyelikler`, {
        rol: 'ogrenci',
        neden: NEDEN,
        eposta: rastgeleEposta(),
        telefon: rastgeleTelefon(),
      });
      expect(uyeIki.statusCode).toBe(400);
      const [kayit] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.denetim_kayitlari
         where sonra::text like '%@ornek.test%' or once::text like '%@ornek.test%'`;
      expect(kayit?.n).toBe(0);
    });

    it('izin (a): atanmış (doğrulanmamış) adres üyelik sayesinde girişe izinli; kod girilince doğrulanır ve hesap aynıdır', async () => {
      const onceki = await kullaniciSatiri(sahipEposta);
      const g = await epostaGiris(kapali, sahipEposta);
      expect(g.kullaniciId).toBe(onceki?.id);
      expect(g.yeni).toBe(false);
      expect(await kullaniciSatiri(sahipEposta)).toMatchObject({ dogrulandi: true, atandi: false });
      const ilk = await tokenAl(kapali, g.oturum);
      await rizaKabulEt(kapali, ilk.accessToken);
      sahipToken = (await tokenAl(kapali, g.oturum, { kurum_id: kurumId })).accessToken;
      expect(sahipToken).toBeTruthy();
      // Bundan sonra da dogrulanmis adres + etkin uyelik ile izinli
      expect((await gonder(kapali, sahipEposta)).statusCode).toBe(200);
    });

    it('izin: bilinmeyen adres 403 giris_izinli_degil (gönderme ve doğrulama); kod gönderilmez', async () => {
      const adres = rastgeleEposta();
      const once = kapali.eposta.mesajlar.length;
      await izinsiz(adres);
      expect(kapali.eposta.mesajlar).toHaveLength(once);
    });

    it('izin: kullanıcının kendi yazdığı doğrulanmamış adres (üye hesapta) izin vermez', async () => {
      const uye = await otpIleGiris(acik);
      // Platform telefonla uye ekler; hesap kapali serviste izinli olur
      const ekle = await platform('POST', `/platform/kurumlar/${kurumId}/uyelikler`, {
        telefon: uye.telefon,
        rol: 'ogretmen',
        neden: NEDEN,
      });
      expect(ekle.statusCode, ekle.body).toBe(201);
      const tk = await tokenAl(acik, uye.oturum);
      const baskasi = rastgeleEposta();
      const yaz = await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(tk.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: baskasi },
      });
      expect(yaz.statusCode).toBe(200);
      expect(await kullaniciSatiri(baskasi)).toMatchObject({
        id: uye.kullaniciId,
        dogrulandi: false,
        atandi: false,
      });
      await izinsiz(baskasi);
    });

    it('izin: üyeliği bırakan kullanıcının doğrulanmış adresi artık izinli değil', async () => {
      const adres = rastgeleEposta();
      const r = await platform('POST', `/platform/kurumlar/${kurumId}/uyelikler`, {
        eposta: adres,
        rol: 'ogrenci',
        neden: NEDEN,
        gorunen_ad: 'Geçici Öğrenci',
      });
      expect(r.statusCode, r.body).toBe(201);
      const { uyelik } = r.json<{
        uyelik: {
          uyelik_id: string;
          telefon_maskeli: string | null;
          eposta_maskeli: string | null;
        };
      }>();
      expect(uyelik.telefon_maskeli).toBeNull();
      expect(uyelik.eposta_maskeli).toContain('***@');
      await epostaGiris(kapali, adres);
      const cikar = await platform(
        'PUT',
        `/platform/kurumlar/${kurumId}/uyelikler/${uyelik.uyelik_id}/durum`,
        {
          durum: 'ayrildi',
          neden: NEDEN,
        },
      );
      expect(cikar.statusCode, cikar.body).toBe(200);
      await izinsiz(adres);
    });

    it('platform uye eklemede başkasının kendi yazdığı doğrulanmamış adres o hesaptan bırakılır, yeni hesap açılır', async () => {
      const adres = rastgeleEposta();
      const yazan = await otpIleGiris(acik);
      const tk = await tokenAl(acik, yazan.oturum);
      await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(tk.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: adres },
      });
      const r = await platform('POST', `/platform/kurumlar/${kurumId}/uyelikler`, {
        eposta: adres,
        rol: 'ogretmen',
        neden: NEDEN,
      });
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json<{ yeni_kullanici: boolean }>().yeni_kullanici).toBe(true);
      const satir = await kullaniciSatiri(adres);
      expect(satir?.id).not.toBe(yazan.kullaniciId);
      expect(satir).toMatchObject({ dogrulandi: false, atandi: true });
    });

    describe('davet (e-posta hedefi)', () => {
      const davetEt = (payload: Record<string, unknown>) =>
        kapali.service.app.inject({
          method: 'POST',
          url: `/v1/hesap/kurumlar/${kurumId}/davetler`,
          headers: bearer(sahipToken),
          payload,
        });
      const kabul = (token: string, belirtec: string) =>
        kapali.service.app.inject({
          method: 'POST',
          url: '/v1/hesap/davetler/kabul',
          headers: bearer(token),
          payload: { belirtec },
        });
      const onizle = (token: string, belirtec: string) =>
        kapali.service.app.inject({
          method: 'POST',
          url: '/v1/hesap/davetler/onizle',
          headers: bearer(token),
          payload: { belirtec },
        });
      async function girisVeToken(adres: string) {
        const g = await epostaGiris(kapali, adres);
        const ilk = await tokenAl(kapali, g.oturum);
        await rizaKabulEt(kapali, ilk.accessToken);
        return { ...g, token: ilk.accessToken };
      }

      it('e-posta kanalı: bağlantı gerçekten e-postayla gider; davetli e-posta koduyla girer, önizler ve kabul eder; üyelik girişe izin verir', async () => {
        const adres = rastgeleEposta();
        const r = await davetEt({
          kanal: 'eposta',
          rol: 'ogretmen',
          eposta: adres,
          hedef_ad: 'Hoca Hanım',
        });
        expect(r.statusCode, r.body).toBe(201);
        const d = r.json<{
          belirtec: string;
          gonderim: string;
          davet: { hedef_telefon_e164: string | null; hedef_eposta: string };
        }>();
        expect(d.gonderim).toBe('gonderildi');
        expect(d.davet.hedef_telefon_e164).toBeNull();
        expect(d.davet.hedef_eposta).toBe(adres);
        const posta = kapali.eposta.mesajlar.findLast(
          (m) => m.alici === adres && m.konu === 'Köprü daveti',
        );
        expect(posta?.metin).toContain(`/davet/${d.belirtec}`);

        // (b) bekleyen davet: adres izinli
        const k = await girisVeToken(adres);
        expect(k.yeni).toBe(true);
        const on = await onizle(k.token, d.belirtec);
        expect(on.statusCode, on.body).toBe(200);
        expect(on.json<{ hedef_ad: string | null; kurum_ad: string }>()).toMatchObject({
          hedef_ad: 'Hoca Hanım',
          kurum_ad: 'E-posta Kurumu',
        });
        const ok = await kabul(k.token, d.belirtec);
        expect(ok.statusCode, ok.body).toBe(200);
        // Davet tuketildi; artik (a) etkin uyelik ile izinli
        expect((await gonder(kapali, adres)).statusCode).toBe(200);
      });

      it('başka adresle giriş yapan kullanıcı kabul edemez (403 davet_hedef_uyusmuyor, davet tüketilmez); önizlemede ad görünmez', async () => {
        const hedef = rastgeleEposta();
        const r = await davetEt({ kanal: 'baglanti', rol: 'ogrenci', eposta: hedef });
        expect(r.statusCode, r.body).toBe(201);
        const { belirtec } = r.json<{ belirtec: string }>();
        // Baska adres: izinli olmasi icin kendi davetini al
        const baskaAdres = rastgeleEposta();
        const baskaDavet = await davetEt({ kanal: 'eposta', rol: 'ogrenci', eposta: baskaAdres });
        expect(baskaDavet.statusCode).toBe(201);
        const b = await girisVeToken(baskaAdres);
        const on = await onizle(b.token, belirtec);
        expect(on.statusCode).toBe(200);
        expect(on.json<{ hedef_ad: string | null }>().hedef_ad).toBeNull();
        const red = await kabul(b.token, belirtec);
        expect(red.statusCode).toBe(403);
        expect(red.json<Hata>().error.code).toBe('davet_hedef_uyusmuyor');
        expect(red.body).not.toContain(hedef);
        const [durum] = await sistem<{ durum: string; kullanim_sayisi: number }[]>`
          select durum, kullanim_sayisi from hesap.davetler where kurum_id = ${kurumId} and hedef_eposta = ${hedef}`;
        expect(durum).toEqual({ durum: 'bekliyor', kullanim_sayisi: 0 });
        // Dogru adres kabul eder
        const h = await girisVeToken(hedef);
        expect((await kabul(h.token, belirtec)).statusCode).toBe(200);
      });

      it('kullanıcının DOĞRULANMAMIŞ e-postası davet hedefiyle eşleşse de kabul edemez; telefon hedefli davet e-posta kullanıcısına kapalı', async () => {
        const hedef = rastgeleEposta();
        const telefonHedef = rastgeleTelefon();
        const r = await davetEt({
          kanal: 'baglanti',
          rol: 'ogrenci',
          eposta: hedef,
          telefon: telefonHedef,
        });
        expect(r.statusCode, r.body).toBe(201);
        const { belirtec } = r.json<{ belirtec: string }>();
        // Telefonla giren, ayni telefonda uye (platform izni) bir kullanici hedef adresi dogrulamadan yazar
        const u = await otpIleGiris(acik);
        await platform('POST', `/platform/kurumlar/${kurumId}/uyelikler`, {
          telefon: u.telefon,
          rol: 'ogrenci',
          neden: NEDEN,
        });
        const g = await otpIleGiris(kapali, u.telefon);
        const ilk = await tokenAl(kapali, g.oturum);
        await rizaKabulEt(kapali, ilk.accessToken);
        await kapali.service.app.inject({
          method: 'POST',
          url: '/v1/hesap/ben/eposta',
          headers: bearer(ilk.accessToken),
          remoteAddress: yeniIp(),
          payload: { eposta: hedef },
        });
        expect(await kullaniciSatiri(hedef)).toMatchObject({ dogrulandi: false });
        const red = await kabul(ilk.accessToken, belirtec);
        expect(red.statusCode).toBe(403);
        expect(red.json<Hata>().error.code).toBe('davet_hedef_uyusmuyor');
      });

      it('telefon hedefli davet telefonla kabul edilir (davet hem telefona hem e-postaya bağlıysa ikisinden biri yeter)', async () => {
        const telefon = rastgeleTelefon();
        const eposta = rastgeleEposta();
        const r = await davetEt({ kanal: 'sms', rol: 'ogrenci', telefon, eposta });
        expect(r.statusCode, r.body).toBe(201);
        const { belirtec } = r.json<{ belirtec: string }>();
        const g = await otpIleGiris(kapali, telefon);
        const ilk = await tokenAl(kapali, g.oturum);
        await rizaKabulEt(kapali, ilk.accessToken);
        expect((await kabul(ilk.accessToken, belirtec)).statusCode).toBe(200);
      });

      it('hedef şartı: telefon ya da e-posta; yalnız e-posta ile bağlantı daveti geçerli; hedefsiz 400; toplu satır karışık', async () => {
        expect((await davetEt({ kanal: 'baglanti', rol: 'ogrenci' })).statusCode).toBe(400);
        expect(
          (await davetEt({ kanal: 'sms', rol: 'ogrenci', eposta: rastgeleEposta() })).statusCode,
        ).toBe(400);
        const toplu = await kapali.service.app.inject({
          method: 'POST',
          url: `/v1/hesap/kurumlar/${kurumId}/davetler/toplu`,
          headers: bearer(sahipToken),
          payload: {
            davetler: [
              { kanal: 'eposta', rol: 'ogrenci', eposta: rastgeleEposta(), hedef_ad: 'A' },
              { kanal: 'sms', rol: 'ogrenci', telefon: rastgeleTelefon(), hedef_ad: 'B' },
              { kanal: 'baglanti', rol: 'ogrenci' },
              { kanal: 'eposta', rol: 'ogrenci', eposta: 'gecersiz' },
            ],
          },
        });
        expect(toplu.statusCode, toplu.body).toBe(200);
        const s = toplu.json<{ sonuclar: { durum: string; hata_kodu: string | null }[] }>()
          .sonuclar;
        expect(s.map((x) => x.durum)).toEqual(['basarili', 'basarili', 'hata', 'hata']);
        expect(s[2]?.hata_kodu).toBe('dogrulama_hatasi');
      });

      it('iptal edilen e-posta davetinin adresi izinli değildir', async () => {
        const adres = rastgeleEposta();
        const r = await davetEt({ kanal: 'eposta', rol: 'ogrenci', eposta: adres });
        const { davet } = r.json<{ davet: { id: string } }>();
        const iptal = await kapali.service.app.inject({
          method: 'POST',
          url: `/v1/hesap/kurumlar/${kurumId}/davetler/${davet.id}/iptal`,
          headers: bearer(sahipToken),
        });
        expect(iptal.statusCode).toBe(200);
        await izinsiz(adres);
      });
    });

    it('E2E zinciri: öğrenci telefonla davet edilir, telefonla girer; sonra Hesabım’dan e-posta ekleyip doğrular ve e-postayla aynı hesaba girer', async () => {
      const telefon = rastgeleTelefon();
      const r = await kapali.service.app.inject({
        method: 'POST',
        url: `/v1/hesap/kurumlar/${kurumId}/davetler`,
        headers: bearer(sahipToken),
        payload: { kanal: 'sms', rol: 'ogrenci', telefon },
      });
      expect(r.statusCode, r.body).toBe(201);
      const { belirtec } = r.json<{ belirtec: string }>();
      const g = await otpIleGiris(kapali, telefon);
      const ilk = await tokenAl(kapali, g.oturum);
      await rizaKabulEt(kapali, ilk.accessToken);
      const kabul = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(ilk.accessToken),
        payload: { belirtec },
      });
      expect(kabul.statusCode, kabul.body).toBe(200);
      const adres = rastgeleEposta();
      const ekle = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(ilk.accessToken),
        remoteAddress: yeniIp(),
        payload: { eposta: adres },
      });
      expect(ekle.statusCode).toBe(200);
      // Dogrulanmadan: izin yok
      await izinsiz(adres);
      const baglanti = /belirtec=([^\s]+)/.exec(
        kapali.eposta.mesajlar.findLast((m) => m.alici === adres)?.metin ?? '',
      );
      expect(
        (
          await kapali.service.app.inject({
            url: `/auth/eposta/dogrula?belirtec=${baglanti?.[1] ?? ''}`,
          })
        ).statusCode,
      ).toBe(200);
      // Dogrulanmis + etkin uyelik: izinli ve ayni hesap
      const e = await epostaGiris(kapali, adres);
      expect(e.kullaniciId).toBe(g.kullaniciId);
    });

    it('platform kurum izin listesi telefon olarak kalır: listedeki telefon e-posta izni vermez', async () => {
      const adres = rastgeleEposta();
      const telefon = rastgeleTelefon();
      await sistem`insert into hesap.giris_izinleri (id, telefon_e164) values (gen_random_uuid(), ${telefon})`;
      await izinsiz(adres);
      expect((await otpIleGiris(kapali, telefon)).telefon).toBe(telefon);
    });
  });

  describe('KVKK hesap silme: e-posta koduyla yeniden doğrulama', () => {
    const SILME = '/v1/hesap/ben/silme-talebi';
    const silmeKodu = (s: EpostaYakalayanTestServisi, adres: string): string => {
      const m = s.eposta.mesajlar.findLast(
        (x) => x.alici === adres.toLowerCase() && x.konu.includes('hesap silme'),
      );
      const kod = /(\d{6})/.exec(m?.metin ?? '')?.[1];
      if (!kod) throw new Error(`silme kodu e-postası yok: ${adres}`);
      return kod;
    };
    // `oturum` = giris oturumu belirteci; istekler erisim belirteciyle (JWT) yapilir.
    const jwt = async (s: EpostaYakalayanTestServisi, oturum: string) =>
      bearer((await tokenAl(s, oturum)).accessToken);
    const kodIste = async (s: EpostaYakalayanTestServisi, oturum: string, yontem?: string) =>
      s.service.app.inject({
        method: 'POST',
        url: `${SILME}/kod-gonder`,
        headers: await jwt(s, oturum),
        ...(yontem ? { payload: { yontem } } : {}),
      });
    const talepEt = async (
      s: EpostaYakalayanTestServisi,
      oturum: string,
      yontem: string,
      kod: string,
    ) =>
      s.service.app.inject({
        method: 'POST',
        url: SILME,
        headers: await jwt(s, oturum),
        payload: { dogrulama: { yontem, kod } },
      });
    const durum = async (s: EpostaYakalayanTestServisi, oturum: string) =>
      (await s.service.app.inject({ url: SILME, headers: await jwt(s, oturum) })).json<{
        dogrulama_yontemleri: string[];
        talep: { durum: string } | null;
      }>();
    const talepSayisi = async (kullaniciId: string) =>
      (
        await sistem<
          { yontem: string }[]
        >`select dogrulama_yontemi as yontem from hesap.silme_talepleri where kullanici_id = ${kullaniciId}`
      ).map((x) => x.yontem);

    it('yalnız e-postası olan kullanıcı e-posta koduyla silme talebi açar', async () => {
      const k = await epostaGiris(acik, rastgeleEposta());
      expect((await durum(acik, k.oturum)).dogrulama_yontemleri).toEqual(['eposta_otp']);
      const g = await kodIste(acik, k.oturum, 'eposta_otp');
      expect(g.statusCode).toBe(200);
      const r = await talepEt(acik, k.oturum, 'eposta_otp', silmeKodu(acik, k.adres));
      expect(r.statusCode).toBe(201);
      expect(await talepSayisi(k.kullaniciId)).toEqual(['eposta_otp']);
      expect((await durum(acik, k.oturum)).talep?.durum).toBe('beklemede');
    });

    it('yanlış kod 401 kod_gecersiz; talep açılmaz. Giriş kodu silme için geçerli değildir', async () => {
      const k = await epostaGiris(acik, rastgeleEposta());
      await kodIste(acik, k.oturum, 'eposta_otp');
      const dogru = silmeKodu(acik, k.adres);
      const yanlis = dogru === '000000' ? '111111' : '000000';
      const r = await talepEt(acik, k.oturum, 'eposta_otp', yanlis);
      expect(r.statusCode).toBe(401);
      expect(r.json<Hata>().error.code).toBe('kod_gecersiz');
      // Giris icin giden kod ayri bir kod turudur: silmeyi acamaz.
      const ip = yeniIp();
      await gonder(acik, k.adres, ip);
      const r2 = await talepEt(acik, k.oturum, 'eposta_otp', sonKod(acik, k.adres));
      expect(r2.statusCode).toBe(401);
      expect(await talepSayisi(k.kullaniciId)).toEqual([]);
      // Dogru kod hala calisir
      expect((await talepEt(acik, k.oturum, 'eposta_otp', dogru)).statusCode).toBe(201);
    });

    it('başkasının e-postasına kod istenemez: adres istekten alınmaz, başkasının kodu da işe yaramaz', async () => {
      const a = await epostaGiris(acik, rastgeleEposta());
      const b = await epostaGiris(acik, rastgeleEposta());
      const once = acik.eposta.mesajlar.length;
      const r = await acik.service.app.inject({
        method: 'POST',
        url: `${SILME}/kod-gonder`,
        headers: await jwt(acik, a.oturum),
        payload: { yontem: 'eposta_otp', eposta: b.adres },
      });
      expect(r.statusCode).toBe(200);
      const yeniler = acik.eposta.mesajlar.slice(once);
      expect(yeniler).toHaveLength(1);
      expect(yeniler[0]?.alici).toBe(a.adres);
      // B kendi kodunu alir; A bu kodla talep acamaz.
      await kodIste(acik, b.oturum, 'eposta_otp');
      const bKodu = silmeKodu(acik, b.adres);
      const r2 = await talepEt(acik, a.oturum, 'eposta_otp', bKodu);
      expect(r2.statusCode).toBe(401);
      expect(await talepSayisi(a.kullaniciId)).toEqual([]);
    });

    it('telefonu ve e-postası olan kullanıcı ikisinden birini seçebilir; telefon akışı değişmez', async () => {
      const telefon = rastgeleTelefon();
      const k = await otpIleGiris(acik, telefon);
      const adres = rastgeleEposta();
      await sistem`update hesap.kullanicilar set eposta = ${adres}, eposta_dogrulandi_at = now() where id = ${k.kullaniciId}`;
      expect((await durum(acik, k.oturum)).dogrulama_yontemleri).toEqual(['otp', 'eposta_otp']);
      // Govdesiz/varsayilan istek telefona gider (eski istemci uyumu)
      expect((await kodIste(acik, k.oturum)).statusCode).toBe(200);
      const smsKodu = acik.sms.sonKod(telefon);
      expect(smsKodu).toBeTruthy();
      const r = await talepEt(acik, k.oturum, 'otp', smsKodu ?? '');
      expect(r.statusCode).toBe(201);
      expect(await talepSayisi(k.kullaniciId)).toEqual(['otp']);
    });

    it('e-posta yöntemi seçilen, telefonlu kullanıcı e-posta koduyla da açabilir', async () => {
      const k = await otpIleGiris(acik);
      const adres = rastgeleEposta();
      await sistem`update hesap.kullanicilar set eposta = ${adres}, eposta_dogrulandi_at = now() where id = ${k.kullaniciId}`;
      expect((await kodIste(acik, k.oturum, 'eposta_otp')).statusCode).toBe(200);
      expect((await talepEt(acik, k.oturum, 'eposta_otp', silmeKodu(acik, adres))).statusCode).toBe(
        201,
      );
    });

    it('yalnız telefonu olan kullanıcıda e-posta yöntemi yok: liste yalnız otp, e-posta kodu istemi 409', async () => {
      const k = await otpIleGiris(acik);
      expect((await durum(acik, k.oturum)).dogrulama_yontemleri).toEqual(['otp']);
      const r = await kodIste(acik, k.oturum, 'eposta_otp');
      expect(r.statusCode).toBe(409);
      const t = await talepEt(acik, k.oturum, 'eposta_otp', '123456');
      expect(t.statusCode).toBe(401);
    });

    it('doğrulanmamış (kullanıcının kendi yazdığı) adres yeniden doğrulama için kullanılamaz', async () => {
      const k = await otpIleGiris(acik);
      await sistem`update hesap.kullanicilar set eposta = ${rastgeleEposta()}, eposta_dogrulandi_at = null where id = ${k.kullaniciId}`;
      expect((await durum(acik, k.oturum)).dogrulama_yontemleri).toEqual(['otp']);
      expect((await kodIste(acik, k.oturum, 'eposta_otp')).statusCode).toBe(409);
    });

    it('adres başına saatte 5 kod sınırı: altıncı istek 429', async () => {
      const k = await epostaGiris(acik, rastgeleEposta());
      // epostaGiris bir istek harcadi; kalan 4 hak
      for (let i = 0; i < 4; i++)
        expect((await kodIste(acik, k.oturum, 'eposta_otp')).statusCode).toBe(200);
      const r = await kodIste(acik, k.oturum, 'eposta_otp');
      expect(r.statusCode).toBe(429);
      expect(r.json<Hata>().error.code).toBe('cok_fazla_istek');
    });

    it('e-posta sağlayıcısı kapalıyken e-posta yöntemi sunulmaz, kod istemi 503', async () => {
      const k = await otpIleGiris(log);
      await sistem`update hesap.kullanicilar set eposta = ${rastgeleEposta()}, eposta_dogrulandi_at = now() where id = ${k.kullaniciId}`;
      expect((await durum(log, k.oturum)).dogrulama_yontemleri).toEqual(['otp']);
      const r = await kodIste(log, k.oturum, 'eposta_otp');
      expect(r.statusCode).toBe(503);
      expect(r.json<Hata>().error.code).toBe('eposta_girisi_kapali');
    });
  });

  describe('veritabanı', () => {
    it('epostaya_bekleyen_davet_var_mi yalnız api_app ve api_sistem için çalıştırılabilir (PUBLIC yok)', async () => {
      const [satir] = await sistem<{ acl: string | null }[]>`
        select proacl::text as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'hesap' and p.proname = 'epostaya_bekleyen_davet_var_mi'`;
      expect(satir?.acl).toBeTruthy();
      expect(satir?.acl).toContain('api_app=X/');
      expect(satir?.acl).toContain('api_sistem=X/');
      expect(satir?.acl).not.toMatch(/(^\{|,)=X\//);
    });
  });
});
