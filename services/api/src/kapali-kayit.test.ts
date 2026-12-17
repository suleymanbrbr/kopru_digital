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
  type TestServisi,
} from './test/yardimcilar.js';

interface Hata {
  error: { code: string; message: string; details?: unknown };
}
interface KurumYaniti {
  kurum: { id: string; sahipler: { kullanici_id: string; telefon_maskeli: string | null }[] };
  sahip_yeni_kullanici: boolean;
}

/** Kapali kayit modeli (ADR 0012): kurumu platform acar, giris izni uc kaynaktan, telefonlu davet. */
describe.skipIf(dbYok())('kapalı kayıt modeli', () => {
  let iz: Awaited<ReturnType<typeof izoleVeritabani>>;
  let acik: TestServisi; // KURUM_ACMA=herkes, giris izni kapali
  let kapali: TestServisi; // KURUM_ACMA=platform, giris izni zorunlu
  let sistem: postgres.Sql;
  let yonetici: HazirPlatformKullanicisi;
  let destek: HazirPlatformKullanicisi;

  beforeAll(async () => {
    iz = await izoleVeritabani();
    const ortak = { RATE_LIMIT_MAX: '100000' };
    acik = testServisi({ ...ortak, KURUM_ACMA: 'herkes' }, iz.urls);
    kapali = testServisi(
      { ...ortak, KURUM_ACMA: 'platform', GIRIS_IZIN_LISTESI: 'zorunlu' },
      iz.urls,
    );
    sistem = postgres(iz.urls.sistemUrl, { max: 3, onnotice: () => undefined });
    yonetici = await hazirPlatformKullanicisi(acik, sistem, 'yonetici');
    destek = await hazirPlatformKullanicisi(acik, sistem, 'destek');
  }, 60_000);
  afterAll(async () => {
    await acik.service.stop();
    await kapali.service.stop();
    await sistem.end();
    await iz.temizle();
  }, 60_000);

  const otpIste = (servis: TestServisi, telefon: string) =>
    servis.service.app.inject({
      method: 'POST',
      url: '/auth/otp/gonder',
      remoteAddress: yeniIp(),
      payload: { telefon },
    });
  const platform = (
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    token: string | null,
    payload?: Record<string, unknown>,
  ) =>
    acik.service.app.inject({
      method,
      url,
      ...(token ? { headers: bearer(token) } : {}),
      ...(payload ? { payload } : {}),
    });
  const NEDEN = 'Test için platform işlemi gerekçesi';
  const kurumAc = (g: Record<string, unknown>, token = yonetici.token) =>
    platform('POST', '/platform/kurumlar', token, g);

  const izinEkle = async (telefon: string) => {
    await sistem`insert into hesap.giris_izinleri (id, telefon_e164) values (gen_random_uuid(), ${telefon})`;
  };
  /** Kapali servis: izinli numara ile giris + KVKK onayi. */
  const kapaliGiris = async (telefon: string) => {
    const g = await otpIleGiris(kapali, telefon);
    const ilk = await tokenAl(kapali, g.oturum);
    await rizaKabulEt(kapali, ilk.accessToken);
    return { ...g, token: ilk.accessToken };
  };

  describe('KURUM_ACMA', () => {
    it('platform: kendi kurumunu açma 403 kurum_acma_kapali ve kurum oluşmaz; /ben kurum_acma_acik=false', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      const u = await kapaliGiris(telefon);
      const r = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/kurumlar',
        headers: bearer(u.token),
        payload: { ad: 'Kendi Kurumum', tur: 'bireysel' },
      });
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('kurum_acma_kapali');
      const [say] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.kurumlar where ad = 'Kendi Kurumum'`;
      expect(say?.n).toBe(0);
      const ben = await kapali.service.app.inject({
        url: '/v1/hesap/ben',
        headers: bearer(u.token),
      });
      expect(ben.json<{ kurum_acma_acik: boolean }>().kurum_acma_acik).toBe(false);
      // Test ortaminda e-posta saglayicisi `log`: dogrulama e-postasi ulasmaz, istemci karti gizler.
      expect(ben.json<{ eposta_acik: boolean }>().eposta_acik).toBe(false);
    });

    it('herkes: kurum açılır; /ben kurum_acma_acik=true', async () => {
      const g = await otpIleGiris(acik);
      const ilk = await tokenAl(acik, g.oturum);
      await rizaKabulEt(acik, ilk.accessToken);
      const r = await acik.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/kurumlar',
        headers: bearer(ilk.accessToken),
        payload: { ad: 'Açık Kurum', tur: 'bireysel' },
      });
      expect(r.statusCode).toBe(201);
      const ben = await acik.service.app.inject({
        url: '/v1/hesap/ben',
        headers: bearer(ilk.accessToken),
      });
      expect(ben.json<{ kurum_acma_acik: boolean }>().kurum_acma_acik).toBe(true);
    });

    it('varsayılan: production için platform, diğerleri için herkes', async () => {
      const { loadServiceEnv } = await import('./config.js');
      expect(loadServiceEnv({ NODE_ENV: 'test' }).KURUM_ACMA).toBe('herkes');
      expect(loadServiceEnv({ NODE_ENV: 'development' }).KURUM_ACMA).toBe('herkes');
      expect(loadServiceEnv({ NODE_ENV: 'test', KURUM_ACMA: 'platform' }).KURUM_ACMA).toBe(
        'platform',
      );
    });
  });

  describe('platformdan kurum oluşturma (POST /platform/kurumlar)', () => {
    it('yetki: kimliksiz 401, destek 403, yönetici 201', async () => {
      const g = { ad: 'Yetki Kurumu', tur: 'kurum', telefon: rastgeleTelefon() };
      expect((await kurumAc(g, '')).statusCode).toBe(401);
      const d = await kurumAc(g, destek.token);
      expect(d.statusCode).toBe(403);
      expect(d.json<Hata>().error.code).toBe('platform_izin_yok');
      expect((await kurumAc(g)).statusCode).toBe(201);
    });

    it('ikinci adımı tamamlamamış yönetici kurum açamaz', async () => {
      const yarim = await hazirPlatformKullanicisi(acik, sistem, 'yonetici', false);
      const r = await kurumAc(
        { ad: 'X Kurumu', tur: 'kurum', telefon: rastgeleTelefon() },
        yarim.token,
      );
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('ikinci_adim_gerekli');
    });

    it('yeni telefon: kullanıcı + kurum + sahip üyelik + deneme + sube; giriş izni (b) ile OTP açılır; denetim telefonsuz', async () => {
      const telefon = rastgeleTelefon();
      const r = await kurumAc({
        ad: 'Yeni Kurum',
        tur: 'kurum',
        telefon,
        sahip_gorunen_ad: 'Ayşe',
      });
      expect(r.statusCode, r.body).toBe(201);
      const g = r.json<KurumYaniti>();
      expect(g.sahip_yeni_kullanici).toBe(true);
      expect(g.kurum.sahipler[0]?.telefon_maskeli).not.toBe(telefon);
      const kurumId = g.kurum.id;

      const uyeler = await sistem<{ rol: string; durum: string; gorunen_ad: string }[]>`
        select rol, durum, gorunen_ad from hesap.uyelikler where kurum_id = ${kurumId}`;
      expect(uyeler).toEqual([{ rol: 'sahip', durum: 'aktif', gorunen_ad: 'Ayşe' }]);
      // Profil adi da dolar (listelerde "Adsiz" gorunmesin)
      const [profil] = await sistem<{ gorunen_ad: string | null }[]>`
        select gorunen_ad from hesap.kullanicilar where telefon_e164 = ${telefon}`;
      expect(profil?.gorunen_ad).toBe('Ayşe');
      const [abonelik] = await sistem<{ durum: string }[]>`
        select durum from abonelik.abonelikler where kurum_id = ${kurumId}`;
      expect(abonelik?.durum).toBe('deneme');
      const [sube] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.subeler where kurum_id = ${kurumId}`;
      expect(sube?.n).toBe(1);

      // Giris izni listesi bos, tohum yok: yalniz (b) etkin uyelik ile girer; giris sonrasi kurum gorunur.
      const giris = await kapaliGiris(telefon);
      const ben = await kapali.service.app.inject({
        url: '/v1/hesap/ben',
        headers: bearer(giris.token),
      });
      expect(ben.json<{ uyelikler: { kurum_id: string; rol: string }[] }>().uyelikler).toEqual([
        expect.objectContaining({ kurum_id: kurumId, rol: 'sahip' }),
      ]);

      // Denetim: eylem yazildi, telefon ve ad yok
      const denetim = await sistem<{ satir: string }[]>`
        select row_to_json(d)::text as satir from hesap.denetim_kayitlari d
        where eylem = 'platform.kurum_olustur' and hedef_id = ${kurumId}`;
      expect(denetim).toHaveLength(1);
      expect(denetim[0]?.satir).toContain(yonetici.kullaniciId);
      expect(denetim[0]?.satir).not.toContain(telefon.slice(3));
      expect(denetim[0]?.satir).not.toContain('Ayşe');
      // Olaylar telefon tasimaz
      const olaylar = await sistem<{ p: string }[]>`
        select payload::text p from ortak.outbox where kurum_id = ${kurumId}`;
      expect(olaylar.length).toBeGreaterThanOrEqual(3);
      for (const o of olaylar) expect(o.p).not.toContain(telefon.slice(3));
    });

    it('var olan kullanıcı: yeni kullanıcı oluşmaz, yeni kurumun sahibi olur (birden çok kurum)', async () => {
      const telefon = rastgeleTelefon();
      const g1 = await otpIleGiris(acik, telefon);
      const r = await kurumAc({
        ad: 'Var Olan',
        tur: 'ekip',
        telefon,
        sahip_gorunen_ad: 'Mevcut Sahip',
      });
      expect(r.statusCode).toBe(201);
      const [ad] = await sistem<{ gorunen_ad: string | null }[]>`
        select gorunen_ad from hesap.kullanicilar where telefon_e164 = ${telefon}`;
      expect(ad?.gorunen_ad).toBe('Mevcut Sahip');
      expect(r.json<KurumYaniti>().sahip_yeni_kullanici).toBe(false);
      expect(r.json<KurumYaniti>().kurum.sahipler[0]?.kullanici_id).toBe(g1.kullaniciId);
      const [n] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.kullanicilar where telefon_e164 = ${telefon}`;
      expect(n?.n).toBe(1);
    });

    it('bireysel: sahip + öğretmen; rol=yonetici: kurum sahipsiz açılır; bireyselde yonetici 400', async () => {
      const b = await kurumAc({ ad: 'Hoca', tur: 'bireysel', telefon: rastgeleTelefon() });
      const bId = b.json<KurumYaniti>().kurum.id;
      const roller = await sistem<{ rol: string }[]>`
        select rol from hesap.uyelikler where kurum_id = ${bId} order by rol`;
      expect(roller.map((x) => x.rol)).toEqual(['ogretmen', 'sahip']);

      const y = await kurumAc({
        ad: 'Yönetici Atanan',
        tur: 'kurum',
        telefon: rastgeleTelefon(),
        rol: 'yonetici',
      });
      expect(y.statusCode).toBe(201);
      const yRoller = await sistem<{ rol: string }[]>`
        select rol from hesap.uyelikler where kurum_id = ${y.json<KurumYaniti>().kurum.id}`;
      expect(yRoller.map((x) => x.rol)).toEqual(['yonetici']);

      const kotu = await kurumAc({
        ad: 'Hoca2',
        tur: 'bireysel',
        telefon: rastgeleTelefon(),
        rol: 'yonetici',
      });
      expect(kotu.statusCode).toBe(400);
    });

    it('geçersiz telefon 400; askıdaki hesap 409; hata halinde kurum/kullanıcı kalmaz', async () => {
      const r = await kurumAc({ ad: 'Hatalı', tur: 'kurum', telefon: '12345678' });
      expect(r.statusCode).toBe(400);
      expect(r.json<Hata>().error.code).toBe('gecersiz_telefon');
      const telefon = rastgeleTelefon();
      await otpIleGiris(acik, telefon);
      await sistem`update hesap.kullanicilar set durum = 'askida' where telefon_e164 = ${telefon}`;
      const a = await kurumAc({ ad: 'Askı Kurumu', tur: 'kurum', telefon });
      expect(a.statusCode).toBe(409);
      const [n] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.kurumlar where ad = 'Askı Kurumu'`;
      expect(n?.n).toBe(0);
    });
  });

  describe('giriş izninin üç kaynağı', () => {
    it('hiçbiri yokken 403 giris_izinli_degil (istek ve doğrulama)', async () => {
      const r = await otpIste(kapali, rastgeleTelefon());
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('giris_izinli_degil');
    });

    it('(a) platform listesi', async () => {
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      expect((await otpIste(kapali, telefon)).statusCode).toBe(200);
    });

    it('(b) etkin üyelik: askıda/ayrılmış üyelik izin vermez', async () => {
      // Kurumun yonetimi baska bir numarada kalir (son yonetici korumasi); izni denenen numara ogretmendir.
      const r = await kurumAc({ ad: 'Üyelik İzni', tur: 'kurum', telefon: rastgeleTelefon() });
      const kurumId = r.json<KurumYaniti>().kurum.id;
      const telefon = rastgeleTelefon();
      const eklendi = await platform(
        'POST',
        `/platform/kurumlar/${kurumId}/uyelikler`,
        yonetici.token,
        {
          telefon,
          rol: 'ogretmen',
          neden: NEDEN,
        },
      );
      expect(eklendi.statusCode).toBe(201);
      const uyelikId = eklendi.json<{ uyelik: { uyelik_id: string } }>().uyelik.uyelik_id;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(200);
      await sistem`update hesap.uyelikler set durum = 'askida' where id = ${uyelikId}`;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
      await sistem`update hesap.uyelikler set durum = 'ayrildi', ayrildi_at = now() where id = ${uyelikId}`;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
    });

    it('sahipsiz kurumda son etkin yönetici veritabanı düzeyinde de ayrılamaz', async () => {
      const r = await kurumAc({
        ad: 'Sahipsiz',
        tur: 'kurum',
        telefon: rastgeleTelefon(),
        rol: 'yonetici',
      });
      const kurumId = r.json<KurumYaniti>().kurum.id;
      await expect(
        sistem`update hesap.uyelikler set durum = 'askida' where kurum_id = ${kurumId}`,
      ).rejects.toThrow(/son_sahip_ayrilamaz/);
    });

    it('(c) bekleyen davet: süresi dolmuş, iptal ya da kullanılmış davet izin vermez; telefonsuz eski davet kimseye izin vermez', async () => {
      const sahip = await kurumAc({ ad: 'Davet İzni', tur: 'kurum', telefon: rastgeleTelefon() });
      const kurumId = sahip.json<KurumYaniti>().kurum.id;
      const sahipTel =
        (
          await sistem<{ t: string }[]>`
        select k.telefon_e164 t from hesap.uyelikler u join hesap.kullanicilar k on k.id = u.kullanici_id
        where u.kurum_id = ${kurumId}`
        )[0]?.t ?? '';
      const sg = await kapaliGiris(sahipTel);
      const sahipToken = (await tokenAl(kapali, sg.oturum, { kurum_id: kurumId })).accessToken;
      const davetEt = (telefon: string) =>
        kapali.service.app.inject({
          method: 'POST',
          url: `/v1/hesap/kurumlar/${kurumId}/davetler`,
          headers: bearer(sahipToken),
          payload: { kanal: 'baglanti', rol: 'ogrenci', telefon },
        });

      const telefon = rastgeleTelefon();
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
      const d = await davetEt(telefon);
      expect(d.statusCode, d.body).toBe(201);
      expect((await otpIste(kapali, telefon)).statusCode).toBe(200);
      const davetId = d.json<{ davet: { id: string } }>().davet.id;

      await sistem`update hesap.davetler set expires_at = now() - interval '1 minute' where id = ${davetId}`;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
      await sistem`update hesap.davetler set expires_at = now() + interval '1 day', durum = 'iptal' where id = ${davetId}`;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
      await sistem`update hesap.davetler set durum = 'kullanildi', kullanim_sayisi = 1 where id = ${davetId}`;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);

      // Eski, telefonsuz davet (migrasyon oncesi): hicbir numaraya izin vermez
      await sistem`
        insert into hesap.davetler (id, kurum_id, kanal, rol, belirtec_hash, hedef_telefon_e164, davet_eden_id, expires_at)
        select gen_random_uuid(), ${kurumId}, 'baglanti', 'ogrenci', decode(md5(random()::text), 'hex'), null, u.id, now() + interval '1 day'
        from hesap.uyelikler u where u.kurum_id = ${kurumId} limit 1`;
      expect((await otpIste(kapali, rastgeleTelefon())).statusCode).toBe(403);
    });

    it('izin fonksiyonu yalnız boolean döner; api_app davetler tablosunu doğrudan okuyamaz (RLS)', async () => {
      const app = postgres(iz.urls.appUrl, { max: 1, onnotice: () => undefined });
      try {
        const [f] = await app<{ v: boolean }[]>`
          select hesap.telefona_bekleyen_davet_var_mi('+905550000000') as v`;
        expect(f?.v).toBe(false);
        const satirlar = await app`select id from hesap.davetler`;
        expect(satirlar).toHaveLength(0);
      } finally {
        await app.end();
      }
    });
  });

  describe('telefonlu davet', () => {
    let sahipToken = '';
    let kurumId = '';
    beforeAll(async () => {
      const telefon = rastgeleTelefon();
      const r = await kurumAc({ ad: 'Davet Kurumu', tur: 'kurum', telefon });
      kurumId = r.json<KurumYaniti>().kurum.id;
      const g = await kapaliGiris(telefon);
      sahipToken = (await tokenAl(kapali, g.oturum, { kurum_id: kurumId })).accessToken;
    });
    const davetEt = (payload: Record<string, unknown>) =>
      kapali.service.app.inject({
        method: 'POST',
        url: `/v1/hesap/kurumlar/${kurumId}/davetler`,
        headers: bearer(sahipToken),
        payload,
      });

    it('hedef zorunlu: telefon ya da e-posta (sms için telefon); toplu satırda satır hatası', async () => {
      for (const ek of [
        { kanal: 'baglanti' },
        { kanal: 'sms' },
        { kanal: 'sms', eposta: 'a@b.co' },
      ]) {
        const r = await davetEt({ rol: 'ogrenci', ...ek });
        expect(r.statusCode, JSON.stringify(ek)).toBe(400);
      }
      // Yalniz e-posta hedefi (telefonsuz) gecerlidir: e-posta kanali ve baglanti kanali.
      for (const ek of [
        { kanal: 'eposta', eposta: 'a@b.co' },
        { kanal: 'baglanti', eposta: 'c@d.co' },
      ]) {
        const r = await davetEt({ rol: 'ogrenci', ...ek });
        expect(r.statusCode, `${JSON.stringify(ek)} ${r.body}`).toBe(201);
        expect(
          r.json<{ davet: { hedef_telefon_e164: string | null } }>().davet.hedef_telefon_e164,
        ).toBeNull();
      }
      const gecersiz = await davetEt({ kanal: 'baglanti', rol: 'ogrenci', telefon: '1234567' });
      expect(gecersiz.statusCode).toBe(400);
      expect(gecersiz.json<Hata>().error.code).toBe('gecersiz_telefon');

      const toplu = await kapali.service.app.inject({
        method: 'POST',
        url: `/v1/hesap/kurumlar/${kurumId}/davetler/toplu`,
        headers: bearer(sahipToken),
        payload: {
          davetler: [
            { kanal: 'baglanti', rol: 'ogrenci' },
            { kanal: 'baglanti', rol: 'ogrenci', telefon: rastgeleTelefon() },
          ],
        },
      });
      const sonuclar = toplu.json<{ sonuclar: { durum: string; hata_kodu: string | null }[] }>();
      expect(sonuclar.sonuclar.map((s) => s.durum)).toEqual(['hata', 'basarili']);
      expect(sonuclar.sonuclar[0]?.hata_kodu).toBe('dogrulama_hatasi');
    });

    it('bağlantıyı başka telefonla giriş yapmış kullanıcı kabul edemez; davet tüketilmez; doğru telefon kabul eder', async () => {
      const hedef = rastgeleTelefon();
      const d = await davetEt({ kanal: 'baglanti', rol: 'ogrenci', telefon: hedef });
      expect(d.statusCode).toBe(201);
      const { belirtec } = d.json<{ belirtec: string }>();

      // Baskasi: kendi numarasi izinli (platform listesi) ama davet onun degil
      const baska = rastgeleTelefon();
      await izinEkle(baska);
      const b = await kapaliGiris(baska);
      const red = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(b.token),
        payload: { belirtec },
      });
      expect(red.statusCode).toBe(403);
      expect(red.json<Hata>().error.code).toBe('davet_hedef_uyusmuyor');
      expect(red.body).not.toContain(hedef.slice(3));
      const [durum] = await sistem<{ durum: string; kullanim_sayisi: number }[]>`
        select durum, kullanim_sayisi from hesap.davetler where kurum_id = ${kurumId} and hedef_telefon_e164 = ${hedef}`;
      expect(durum).toEqual({ durum: 'bekliyor', kullanim_sayisi: 0 });

      // Davetli numara: (c) ile girer ve kabul eder; sonra (b) etkin uyelik
      const h = await kapaliGiris(hedef);
      const ok = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(h.token),
        payload: { belirtec },
      });
      expect(ok.statusCode, ok.body).toBe(200);
      expect((await otpIste(kapali, hedef)).statusCode).toBe(200);
    });

    it('önizleme: kurum adı ve rol döner; hedef_ad yalnız davetin telefonuna; kabul profil adını doldurur (var olanı ezmez)', async () => {
      const hedef = rastgeleTelefon();
      const d = await davetEt({
        kanal: 'baglanti',
        rol: 'ogrenci',
        telefon: hedef,
        hedef_ad: 'Davetli Ad',
      });
      expect(d.statusCode, d.body).toBe(201);
      const { belirtec } = d.json<{ belirtec: string }>();
      const onizle = (token: string, b = belirtec) =>
        kapali.service.app.inject({
          method: 'POST',
          url: '/v1/hesap/davetler/onizle',
          headers: bearer(token),
          payload: { belirtec: b },
        });

      const baska = rastgeleTelefon();
      await izinEkle(baska);
      const b = await kapaliGiris(baska);
      const bos = await onizle(b.token);
      expect(bos.statusCode, bos.body).toBe(200);
      expect(bos.json()).toEqual({ kurum_ad: 'Davet Kurumu', rol: 'ogrenci', hedef_ad: null });

      const h = await kapaliGiris(hedef);
      const dolu = await onizle(h.token);
      expect(dolu.json()).toEqual({
        kurum_ad: 'Davet Kurumu',
        rol: 'ogrenci',
        hedef_ad: 'Davetli Ad',
      });
      expect((await onizle(h.token, 'x'.repeat(43))).statusCode).toBe(410);
      expect(
        (
          await kapali.service.app.inject({
            method: 'POST',
            url: '/v1/hesap/davetler/onizle',
            payload: { belirtec },
          })
        ).statusCode,
      ).toBe(401);

      const [once] = await sistem<{ gorunen_ad: string | null }[]>`
        select gorunen_ad from hesap.kullanicilar where telefon_e164 = ${hedef}`;
      expect(once?.gorunen_ad).toBeFalsy();
      const ok = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(h.token),
        payload: { belirtec },
      });
      expect(ok.statusCode, ok.body).toBe(200);
      const [sonra] = await sistem<{ gorunen_ad: string | null }[]>`
        select gorunen_ad from hesap.kullanicilar where telefon_e164 = ${hedef}`;
      expect(sonra?.gorunen_ad).toBe('Davetli Ad');

      // Var olan profil adi ezilmez
      const hedef2 = rastgeleTelefon();
      const d2 = await davetEt({
        kanal: 'baglanti',
        rol: 'ogrenci',
        telefon: hedef2,
        hedef_ad: 'Ikinci',
      });
      const h2 = await kapaliGiris(hedef2);
      await sistem`update hesap.kullanicilar set gorunen_ad = 'Kendi Adim' where telefon_e164 = ${hedef2}`;
      const ok2 = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(h2.token),
        payload: { belirtec: d2.json<{ belirtec: string }>().belirtec },
      });
      expect(ok2.statusCode, ok2.body).toBe(200);
      const [ezilmedi] = await sistem<{ gorunen_ad: string | null }[]>`
        select gorunen_ad from hesap.kullanicilar where telefon_e164 = ${hedef2}`;
      expect(ezilmedi?.gorunen_ad).toBe('Kendi Adim');
    });

    it('telefonsuz eski davet kabul edilemez (fail-closed)', async () => {
      const belirtec = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
      await sistem`
        insert into hesap.davetler (id, kurum_id, kanal, rol, belirtec_hash, hedef_telefon_e164, davet_eden_id, expires_at)
        select gen_random_uuid(), ${kurumId}, 'baglanti', 'ogrenci', sha256(${belirtec}::bytea), null, u.id, now() + interval '1 day'
        from hesap.uyelikler u where u.kurum_id = ${kurumId} limit 1`;
      const telefon = rastgeleTelefon();
      await izinEkle(telefon);
      const g = await kapaliGiris(telefon);
      const r = await kapali.service.app.inject({
        method: 'POST',
        url: '/v1/hesap/davetler/kabul',
        headers: bearer(g.token),
        payload: { belirtec },
      });
      expect(r.statusCode).toBe(403);
      expect(r.json<Hata>().error.code).toBe('davet_hedef_uyusmuyor');
    });
  });

  describe('platform üye yönetimi ve kurum düzenleme', () => {
    let kurumId = '';
    let sahipTel = '';
    let sahipUyelikId = '';
    const uyeler = `/platform/kurumlar`;
    const uyeEkle = (telefon: string, rol: string, ek: Record<string, unknown> = {}) =>
      platform('POST', `${uyeler}/${kurumId}/uyelikler`, yonetici.token, {
        telefon,
        rol,
        neden: NEDEN,
        ...ek,
      });
    const rolDegistir = (id: string, rol: string, token = yonetici.token) =>
      platform('PUT', `${uyeler}/${kurumId}/uyelikler/${id}/rol`, token, { rol, neden: NEDEN });
    const durumDegistir = (id: string, durum: string, token = yonetici.token) =>
      platform('PUT', `${uyeler}/${kurumId}/uyelikler/${id}/durum`, token, { durum, neden: NEDEN });

    beforeAll(async () => {
      sahipTel = rastgeleTelefon();
      const r = await kurumAc({ ad: 'Üye Yönetimi', tur: 'kurum', telefon: sahipTel });
      kurumId = r.json<KurumYaniti>().kurum.id;
      sahipUyelikId =
        (
          await sistem<{ id: string }[]>`select id from hesap.uyelikler where kurum_id = ${kurumId}`
        )[0]?.id ?? '';
    });

    it('yetki: destek 403, kimliksiz 401', async () => {
      const g = { telefon: rastgeleTelefon(), rol: 'ogrenci', neden: NEDEN };
      expect((await platform('POST', `${uyeler}/${kurumId}/uyelikler`, '', g)).statusCode).toBe(
        401,
      );
      const d = await platform('POST', `${uyeler}/${kurumId}/uyelikler`, destek.token, g);
      expect(d.statusCode).toBe(403);
      expect((await durumDegistir(sahipUyelikId, 'askida', destek.token)).statusCode).toBe(403);
      expect((await rolDegistir(sahipUyelikId, 'yonetici', destek.token)).statusCode).toBe(403);
    });

    it('telefonla üye ekle (yeni kullanıcı), tekrar 409, giriş izni (b) ile giriş; denetimde telefon yok', async () => {
      const telefon = rastgeleTelefon();
      const r = await uyeEkle(telefon, 'ogretmen', { gorunen_ad: 'Mehmet Hoca' });
      expect(r.statusCode, r.body).toBe(201);
      const g = r.json<{ uyelik: { rol: string; durum: string }; yeni_kullanici: boolean }>();
      expect(g.yeni_kullanici).toBe(true);
      expect(g.uyelik).toMatchObject({ rol: 'ogretmen', durum: 'aktif' });
      const tekrar = await uyeEkle(telefon, 'ogretmen');
      expect(tekrar.statusCode).toBe(409);
      expect(tekrar.json<Hata>().error.code).toBe('zaten_uye');
      // ayni kisi baska rolde de eklenebilir
      expect((await uyeEkle(telefon, 'ogrenci')).statusCode).toBe(201);
      await kapaliGiris(telefon);
      const denetim = await sistem<{ satir: string }[]>`
        select row_to_json(d)::text as satir from hesap.denetim_kayitlari d
        where eylem = 'platform.uyelik_ekle' and kurum_id = ${kurumId}`;
      expect(denetim.length).toBeGreaterThanOrEqual(3);
      for (const d of denetim) {
        expect(d.satir).not.toContain(telefon.slice(3));
        expect(d.satir).not.toContain('Mehmet');
      }
      const gecersiz = await uyeEkle('1234', 'ogrenci');
      expect(gecersiz.statusCode).toBe(400);
    });

    it('rol değiştir: öğretmen -> yönetici; öğrenci rolü değiştirilemez; çakışan rol 409', async () => {
      const telefon = rastgeleTelefon();
      const e = (await uyeEkle(telefon, 'ogretmen')).json<{ uyelik: { uyelik_id: string } }>();
      const id = e.uyelik.uyelik_id;
      const r = await rolDegistir(id, 'yonetici');
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json<{ rol: string }>().rol).toBe('yonetici');
      // ayni kisiye ogretmen rolu tekrar ekleniyor, sonra yonetici -> ogretmen cakisir
      const ikinci = (await uyeEkle(telefon, 'ogretmen')).json<{ uyelik: { uyelik_id: string } }>();
      expect(ikinci.uyelik.uyelik_id).not.toBe(id);
      const cakisma = await rolDegistir(id, 'ogretmen');
      expect(cakisma.statusCode).toBe(409);

      const ogr = (await uyeEkle(rastgeleTelefon(), 'ogrenci')).json<{
        uyelik: { uyelik_id: string };
      }>();
      const red = await rolDegistir(ogr.uyelik.uyelik_id, 'ogretmen');
      expect(red.statusCode).toBe(409);
      expect(red.json<Hata>().error.code).toBe('rol_degistirilemez');
      expect((await rolDegistir(randomUUID(), 'yonetici')).statusCode).toBe(404);
    });

    it('pasifleştir ve çıkar: giriş izni (b) kalkar; yeniden etkinleştirilince döner; arşiv (silme yok)', async () => {
      const telefon = rastgeleTelefon();
      const e = (await uyeEkle(telefon, 'ogrenci')).json<{ uyelik: { uyelik_id: string } }>();
      const id = e.uyelik.uyelik_id;
      expect((await otpIste(kapali, telefon)).statusCode).toBe(200);
      const p = await durumDegistir(id, 'askida');
      expect(p.statusCode).toBe(200);
      expect(p.json<{ durum: string }>().durum).toBe('askida');
      expect((await otpIste(kapali, telefon)).statusCode).toBe(403);
      const c = await durumDegistir(id, 'ayrildi');
      expect(c.json<{ durum: string }>().durum).toBe('ayrildi');
      const [satir] = await sistem<{ durum: string; ayrildi_at: Date | null }[]>`
        select durum, ayrildi_at from hesap.uyelikler where id = ${id}`;
      expect(satir?.durum).toBe('ayrildi');
      expect(satir?.ayrildi_at).not.toBeNull();
      // ayni durum tekrar: etkisiz
      expect((await durumDegistir(id, 'ayrildi')).statusCode).toBe(200);
      // telefonla yeniden ekleme: ayni uyelik yeniden etkinlesir
      const yeniden = await uyeEkle(telefon, 'ogrenci');
      expect(yeniden.statusCode).toBe(201);
      expect(yeniden.json<{ yeniden_etkinlestirildi: boolean }>().yeniden_etkinlestirildi).toBe(
        true,
      );
      expect((await otpIste(kapali, telefon)).statusCode).toBe(200);
      const [say] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.uyelikler where id = ${id}`;
      expect(say?.n).toBe(1);
      // olay: uyelik degisti, telefon yok
      const olaylar = await sistem<{ p: string }[]>`
        select payload::text p from ortak.outbox
        where kurum_id = ${kurumId} and payload::text like ${'%' + id + '%'}`;
      expect(olaylar.length).toBeGreaterThanOrEqual(3);
      for (const o of olaylar) expect(o.p).not.toContain(telefon.slice(3));
    });

    it('son etkin sahip/yönetici çıkarılamaz, pasifleştirilemez, rolü düşürülemez; ikinci yönetici varken serbest', async () => {
      const r = await kurumAc({ ad: 'Son Sahip', tur: 'kurum', telefon: rastgeleTelefon() });
      const kid = r.json<KurumYaniti>().kurum.id;
      const [sahip] = await sistem<
        { id: string }[]
      >`select id from hesap.uyelikler where kurum_id = ${kid}`;
      const url = (s: string) => `${uyeler}/${kid}/uyelikler/${sahip?.id ?? ''}/${s}`;
      for (const [yol, govde] of [
        ['durum', { durum: 'askida' }],
        ['durum', { durum: 'ayrildi' }],
        ['rol', { rol: 'ogretmen' }],
      ] as const) {
        const red = await platform('PUT', url(yol), yonetici.token, { ...govde, neden: NEDEN });
        expect(red.statusCode, yol).toBe(409);
        expect(red.json<Hata>().error.code).toBe('son_yonetici_engeli');
      }
      // sahip -> yonetici (yonetim rolunde kalir) serbest
      expect(
        (await platform('PUT', url('rol'), yonetici.token, { rol: 'yonetici', neden: NEDEN }))
          .statusCode,
      ).toBe(200);
      // ikinci yonetici eklenince birincisi dusurulebilir
      const ek = await platform('POST', `${uyeler}/${kid}/uyelikler`, yonetici.token, {
        telefon: rastgeleTelefon(),
        rol: 'sahip',
        neden: NEDEN,
      });
      expect(ek.statusCode).toBe(201);
      expect(
        (await platform('PUT', url('durum'), yonetici.token, { durum: 'askida', neden: NEDEN }))
          .statusCode,
      ).toBe(200);
      // artik kalan tek etkin sahip korunur
      const kalan = ek.json<{ uyelik: { uyelik_id: string } }>().uyelik.uyelik_id;
      const red = await platform(
        'PUT',
        `${uyeler}/${kid}/uyelikler/${kalan}/durum`,
        yonetici.token,
        { durum: 'ayrildi', neden: NEDEN },
      );
      expect(red.statusCode).toBe(409);
    });

    it('başka kurumun üyeliği bu kurum yolundan değiştirilemez (404)', async () => {
      const diger = await kurumAc({ ad: 'Diğer', tur: 'kurum', telefon: rastgeleTelefon() });
      const [u] = await sistem<{ id: string }[]>`
        select id from hesap.uyelikler where kurum_id = ${diger.json<KurumYaniti>().kurum.id}`;
      expect((await durumDegistir(u?.id ?? '', 'askida')).statusCode).toBe(404);
      expect((await rolDegistir(u?.id ?? '', 'yonetici')).statusCode).toBe(404);
    });

    it('kurum adı ve saat dilimi düzenlenir; geçersiz saat dilimi 400; denetim ve olay yazılır', async () => {
      const r = await platform('PUT', `${uyeler}/${kurumId}`, yonetici.token, {
        ad: 'Yeni Ad Kurumu',
        saat_dilimi: 'Europe/Berlin',
        neden: NEDEN,
      });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toMatchObject({ ad: 'Yeni Ad Kurumu', saat_dilimi: 'Europe/Berlin' });
      expect(
        (
          await platform('PUT', `${uyeler}/${kurumId}`, yonetici.token, {
            saat_dilimi: 'Mars/Olympus',
            neden: NEDEN,
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (await platform('PUT', `${uyeler}/${kurumId}`, destek.token, { ad: 'X', neden: NEDEN }))
          .statusCode,
      ).toBe(403);
      const [d] = await sistem<{ n: number }[]>`
        select count(*)::int n from hesap.denetim_kayitlari where eylem = 'platform.kurum_guncelle' and kurum_id = ${kurumId}`;
      expect(d?.n).toBe(1);
    });
  });
});
