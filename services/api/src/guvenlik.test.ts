import { BellekIptalDeposu } from '@kopru/service-kit';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

import { buildService } from './app.js';
import { loadServiceEnv } from './config.js';
import { YakalayanEpostaGonderici, YakalayanSmsGonderici } from './modules/hesap/index.js';
import { bearer, dbYok, otpIleGiris, testDb, tokenAl, yeniIp } from './test/yardimcilar.js';

describe.skipIf(dbYok())('guvenlik: sid iptal listesi ve e-posta dogrulama', () => {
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
    }),
    { sms, eposta },
  );
  const t = { service, sms };
  const { app } = service;
  const sistem = postgres(urls.sistemUrl, { max: 2, onnotice: () => undefined });
  afterAll(async () => {
    await service.stop();
    await sistem.end();
  });

  /** E-posta artik giris yontemi degil, profil alani: dogrulanmamis adresli telefon kullanicisi tohumlar. */
  async function epostaliKullanici(adres: string): Promise<{ oturum: string }> {
    const g = await otpIleGiris(t);
    await sistem`update hesap.kullanicilar set eposta = ${adres} where id = ${g.kullaniciId}`;
    return { oturum: g.oturum };
  }

  const uyeliklerim = (token: string) =>
    app.inject({ url: '/v1/hesap/ben', headers: bearer(token) });

  it('cikis sonrasi ayni erisim belirteci hemen 401; baska oturumun belirteci etkilenmez', async () => {
    const a = await otpIleGiris(t);
    const b = await otpIleGiris(t);
    const ta = (await tokenAl(t, a.oturum)).accessToken;
    const ta2 = (await tokenAl(t, a.oturum)).accessToken; // ayni oturum, ikinci belirtec
    const tb = (await tokenAl(t, b.oturum)).accessToken;
    expect((await uyeliklerim(ta)).statusCode).toBe(200);

    const cikis = await app.inject({
      method: 'POST',
      url: '/auth/cikis',
      headers: bearer(a.oturum),
    });
    expect(cikis.statusCode).toBe(200);

    expect((await uyeliklerim(ta)).statusCode).toBe(401);
    expect((await uyeliklerim(ta2)).statusCode).toBe(401); // ayni sid'li tum belirtecler
    expect((await uyeliklerim(tb)).statusCode).toBe(200); // baska oturum etkilenmez
  });

  it('iptal listesi bellekte TTL ile temizlenir (sonsuza buyumez)', () => {
    expect(app.iptal).toBeInstanceOf(BellekIptalDeposu);
    // kayit omru ve temizligi service-kit testlerinde (iptal.test.ts) zaman kaydirilarak sinanir
    expect((app.iptal as BellekIptalDeposu).boyut).toBeGreaterThanOrEqual(1);
  });

  it('profildeki e-posta icin dogrulama e-postasi yollanir; baglantidaki belirtec adresi dogrular', async () => {
    const adres = `dogrula${String(Date.now())}@example.com`;
    const { oturum } = await epostaliKullanici(adres);
    const gonder = await app.inject({
      method: 'POST',
      url: '/auth/eposta/dogrulama-gonder',
      payload: { eposta: adres },
    });
    expect(gonder.statusCode).toBe(200);
    const token = (await tokenAl(t, oturum)).accessToken;

    const once = await app.inject({ url: '/v1/hesap/ben', headers: bearer(token) });
    expect(once.statusCode, once.body).toBe(200);
    expect(
      once.json<{ kullanici: { eposta_dogrulandi: boolean } }>().kullanici.eposta_dogrulandi,
    ).toBe(false);

    const mesaj = eposta.mesajlar.findLast((m) => m.alici === adres);
    expect(mesaj?.konu).toMatch(/doğrulayın/);
    // Baglanti web sayfasina gider; sayfa belirteci api ucuna iletir.
    const baglanti = /http:\/\/web\.test\/eposta-dogrula\?belirtec=[^\s]+/.exec(
      mesaj?.metin ?? '',
    )?.[0];
    expect(baglanti).toBeDefined();
    const belirtec = new URL(baglanti ?? '').searchParams.get('belirtec') ?? '';

    const kotu = await app.inject({ url: '/auth/eposta/dogrula?belirtec=gecersiz-belirtec-xyz' });
    expect(kotu.statusCode).toBe(400);

    const dogrula = await app.inject({
      url: `/auth/eposta/dogrula?belirtec=${encodeURIComponent(belirtec)}`,
    });
    expect(dogrula.statusCode).toBe(200);
    expect(dogrula.json<{ dogrulandi: boolean }>().dogrulandi).toBe(true);

    const sonra = await app.inject({ url: '/v1/hesap/ben', headers: bearer(token) });
    expect(
      sonra.json<{ kullanici: { eposta_dogrulandi: boolean } }>().kullanici.eposta_dogrulandi,
    ).toBe(true);
  });

  it('dogrulama yeniden gonder: kayitsiz adres de 200 doner (ifsa yok), kayitliya yeni e-posta gider', async () => {
    const adres = `yeniden${String(Date.now())}@example.com`;
    await epostaliKullanici(adres);
    const onceki = eposta.mesajlar.filter((m) => m.alici === adres).length;
    const yanit = await app.inject({
      method: 'POST',
      url: '/auth/eposta/dogrulama-gonder',
      payload: { eposta: adres },
    });
    expect(yanit.statusCode).toBe(200);
    expect(eposta.mesajlar.filter((m) => m.alici === adres).length).toBe(onceki + 1);
    const yok = await app.inject({
      method: 'POST',
      url: '/auth/eposta/dogrulama-gonder',
      payload: { eposta: `yok${String(Date.now())}@example.com` },
    });
    expect(yok.statusCode).toBe(200);
  });

  it('POST /ben/eposta: adres profile yazilir, dogrulama e-postasi gider, baglanti dogrular; ayni adres yeniden gonderir; baska hesaptaki adres ifsa edilmez', async () => {
    const g = await otpIleGiris(t);
    const token = (await tokenAl(t, g.oturum)).accessToken;
    const adres = `ekle${String(Date.now())}@example.com`;
    const ekle = (govde: { eposta: string }, tk = token) =>
      app.inject({
        method: 'POST',
        url: '/v1/hesap/ben/eposta',
        headers: bearer(tk),
        remoteAddress: yeniIp(),
        payload: govde,
      });
    const r = await ekle({ eposta: adres.toUpperCase() });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json<{ eposta: string; eposta_dogrulandi: boolean }>()).toMatchObject({
      eposta: adres,
      eposta_dogrulandi: false,
    });
    const ben = await app.inject({ url: '/v1/hesap/ben', headers: bearer(token) });
    expect(ben.json<{ kullanici: { eposta: string } }>().kullanici.eposta).toBe(adres);
    const mesajlar = eposta.mesajlar.filter((m) => m.alici === adres);
    expect(mesajlar).toHaveLength(1);

    // Ayni dogrulanmamis adres: yeniden gonderir
    expect((await ekle({ eposta: adres })).statusCode).toBe(200);
    expect(eposta.mesajlar.filter((m) => m.alici === adres)).toHaveLength(2);

    // Baglanti adresi dogrular; sonra ayni adres tekrar gonderim yapmaz
    const baglanti = /belirtec=([^\s]+)/.exec(eposta.mesajlar.at(-1)?.metin ?? '');
    const dogrula = await app.inject({
      url: `/auth/eposta/dogrula?belirtec=${baglanti?.[1] ?? ''}`,
    });
    expect(dogrula.statusCode).toBe(200);
    const sonra = await ekle({ eposta: adres });
    expect(sonra.json<{ eposta_dogrulandi: boolean }>().eposta_dogrulandi).toBe(true);
    expect(eposta.mesajlar.filter((m) => m.alici === adres)).toHaveLength(2);

    // Baska hesapta kayitli adres: ayni yanit, kayit ve gonderim yok
    const g2 = await otpIleGiris(t);
    const t2 = (await tokenAl(t, g2.oturum)).accessToken;
    const cakisan = await ekle({ eposta: adres }, t2);
    expect(cakisan.statusCode).toBe(200);
    expect(cakisan.json<{ eposta_dogrulandi: boolean }>().eposta_dogrulandi).toBe(false);
    const ben2 = await app.inject({ url: '/v1/hesap/ben', headers: bearer(t2) });
    expect(ben2.json<{ kullanici: { eposta: string | null } }>().kullanici.eposta).toBeNull();
    expect(eposta.mesajlar.filter((m) => m.alici === adres)).toHaveLength(2);

    // Adres degisince dogrulama sifirlanir
    const yeni = `degis${String(Date.now())}@example.com`;
    const d = await ekle({ eposta: yeni });
    expect(d.json<{ eposta_dogrulandi: boolean }>().eposta_dogrulandi).toBe(false);
    expect((await ekle({ eposta: 'gecersiz' })).statusCode).toBe(400);
  });

  it('telefon kullanicisinda eposta_dogrulandi false', async () => {
    const g = await otpIleGiris(t);
    const token = (await tokenAl(t, g.oturum)).accessToken;
    const ben = await app.inject({ url: '/v1/hesap/ben', headers: bearer(token) });
    expect(
      ben.json<{ kullanici: { eposta_dogrulandi: boolean } }>().kullanici.eposta_dogrulandi,
    ).toBe(false);
  });
});
