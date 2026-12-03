import { afterAll, describe, expect, it } from 'vitest';

import { buildService } from './app.js';
import { loadServiceEnv } from './config.js';
import { YakalayanEpostaGonderici, YakalayanSmsGonderici } from './modules/hesap/index.js';
import { dbYok, otpIleGiris, rastgeleTelefon, testDb, yeniIp } from './test/yardimcilar.js';

/** S1-08: kayit ucu ve OTP akisi hesap numaralandirmaya kapali (kayitli/kayitsiz yanit ayirt edilemez). */
describe.skipIf(dbYok())('guvenlik: hesap numaralandirma (S1-08)', () => {
  const urls = testDb();
  if (!urls) throw new Error('testDb yok');
  const sms = new YakalayanSmsGonderici();
  const eposta = new YakalayanEpostaGonderici();
  const service = buildService(
    loadServiceEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: urls.appUrl,
      DATABASE_SISTEM_URL: urls.sistemUrl,
      PUBLIC_URL: 'http://api.test',
      WEB_URL: 'http://web.test',
      RATE_LIMIT_MAX: '100000',
      EPOSTA_KAYIT_DOGRULAMALI: 'true',
    }),
    { sms, eposta },
  );
  const { app } = service;
  afterAll(() => service.stop());

  const benzersiz = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1e6))}`;
  const kayitOl = (adres: string, parola = 'cok-gizli-parola') =>
    app.inject({
      method: 'POST',
      url: '/auth/eposta/kayit',
      remoteAddress: yeniIp(),
      payload: { eposta: adres, parola },
    });
  const norm = (b: string) => b.replace(/"requestId":"[^"]+"/, '');

  it('kayit: kayitli ve kayitsiz adres ayni durum kodu ve govdeyi alir, oturum verilmez', async () => {
    const adres = `kayitli${benzersiz()}@example.com`;
    const ilk = await kayitOl(adres);
    const tekrar = await kayitOl(adres, 'baska-parola-1234');
    const yeni = await kayitOl(`yeni${benzersiz()}@example.com`);
    expect(ilk.statusCode).toBe(200);
    expect(tekrar.statusCode).toBe(200);
    expect(yeni.statusCode).toBe(200);
    expect(norm(tekrar.body)).toBe(norm(ilk.body));
    expect(norm(yeni.body)).toBe(norm(ilk.body));
    expect(ilk.json()).toEqual({ dogrulama_gerekli: true });
    expect(ilk.headers['set-cookie']).toBeUndefined();
    expect(tekrar.headers['set-cookie']).toBeUndefined();
    // Adres buyuk/kucuk harf farkina da ayni yaniti verir.
    const buyuk = await kayitOl(adres.toUpperCase());
    expect(norm(buyuk.body)).toBe(norm(ilk.body));
  });

  it('ayrim yalniz e-posta icerigiyle: yeni adrese dogrulama baglantisi, kayitli adrese uyari gider', async () => {
    const adres = `icerik${benzersiz()}@example.com`;
    await kayitOl(adres);
    await kayitOl(adres, 'baska-parola-1234');
    const mesajlar = eposta.mesajlar.filter((m) => m.alici === adres);
    expect(mesajlar).toHaveLength(2);
    expect(mesajlar[0]?.konu).toMatch(/doğrulayın/);
    expect(mesajlar[0]?.metin).toContain('eposta-dogrula?belirtec=');
    expect(mesajlar[1]?.konu).toMatch(/kayıt denemesi/);
    expect(mesajlar[1]?.metin).not.toContain('belirtec=');
  });

  it('dogrulanmamis hesap giris yapamaz; dogrulama sonrasi giris acilir; kayit tekrari parolayi degistirmez', async () => {
    const adres = `dogrula${benzersiz()}@example.com`;
    await kayitOl(adres, 'ilk-parola-12345');
    await kayitOl(adres, 'saldirgan-parola-1');
    const giris = (parola: string) =>
      app.inject({
        method: 'POST',
        url: '/auth/eposta/giris',
        remoteAddress: yeniIp(),
        payload: { eposta: adres, parola },
      });
    const dogrulanmamis = await giris('ilk-parola-12345');
    expect(dogrulanmamis.statusCode).toBe(403);
    expect((await giris('saldirgan-parola-1')).statusCode).toBe(401);

    const baglanti = /eposta-dogrula\?belirtec=([^\s]+)/.exec(
      eposta.mesajlar.find((m) => m.alici === adres && m.konu.includes('doğrulayın'))?.metin ?? '',
    )?.[1];
    expect(baglanti).toBeDefined();
    const dogrula = await app.inject({
      url: `/auth/eposta/dogrula?belirtec=${encodeURIComponent(baglanti ?? '')}`,
    });
    expect(dogrula.statusCode).toBe(200);
    const acik = await giris('ilk-parola-12345');
    expect(acik.statusCode, acik.body).toBe(200);
    expect(acik.json<{ oturum_belirteci: string }>().oturum_belirteci).toBeTruthy();
  });

  it('sure: kayitli ve kayitsiz adres icin yanit suresi ayirt edilemez (en hizli denemeler karsilastirilir)', async () => {
    const olc = async (adresUret: () => string): Promise<number> => {
      let en = Infinity;
      for (let i = 0; i < 6; i++) {
        const t0 = performance.now();
        await kayitOl(adresUret());
        en = Math.min(en, performance.now() - t0);
      }
      return en;
    };
    const mevcut = `sure${benzersiz()}@example.com`;
    await kayitOl(mevcut);
    const kayitliSure = await olc(() => mevcut);
    const kayitsizSure = await olc(() => `sure${benzersiz()}@example.com`);
    // Sifre ozeti her iki yolda da hesaplanir (scrypt, onlarca ms); fark gurultu duzeyinde kalmali.
    expect(Math.abs(kayitliSure - kayitsizSure)).toBeLessThan(75);
  });

  it('otp/gonder: kayitli ve kayitsiz telefon ayni durum kodu ve govde; kod ayni sekilde SMS ile gider', async () => {
    const kayitli = rastgeleTelefon();
    await otpIleGiris({ service, sms }, kayitli);
    const kayitsiz = rastgeleTelefon();
    const gonder = (telefon: string) =>
      app.inject({
        method: 'POST',
        url: '/auth/otp/gonder',
        remoteAddress: yeniIp(),
        payload: { telefon },
      });
    const a = await gonder(kayitli);
    const b = await gonder(kayitsiz);
    expect(a.statusCode).toBe(200);
    expect(norm(a.body)).toBe(norm(b.body));
    expect(sms.sonKod(kayitli)).toMatch(/^[0-9]{6}$/);
    expect(sms.sonKod(kayitsiz)).toMatch(/^[0-9]{6}$/);

    // Sure ayrimi: iki yolda da ayni is yapilir (kod uret + SMS); fark gurultu duzeyinde kalmali.
    const olc = async (telefonUret: () => string): Promise<number> => {
      let en = Infinity;
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        await gonder(telefonUret());
        en = Math.min(en, performance.now() - t0);
      }
      return en;
    };
    // Telefon basina saatlik sinir nedeniyle her olcumde ayri kayitli numara kullanilir.
    const kayitlilar: string[] = [];
    for (let i = 0; i < 5; i++) {
      const tel = rastgeleTelefon();
      await otpIleGiris({ service, sms }, tel);
      kayitlilar.push(tel);
    }
    const kayitliOlc = await olc(() => kayitlilar.shift() ?? rastgeleTelefon());
    const kayitsizOlc = await olc(() => rastgeleTelefon());
    expect(Math.abs(kayitliOlc - kayitsizOlc)).toBeLessThan(75);
  });
});
