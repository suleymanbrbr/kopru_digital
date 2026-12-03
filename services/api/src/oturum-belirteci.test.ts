import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

import { belirtecCoz, belirtecUret } from './modules/hesap/index.js';
import { bearer, dbYok, otpIleGiris, testDb, testServisi, yeniIp } from './test/yardimcilar.js';

interface TokenYaniti {
  access_token: string;
  oturum_belirteci?: string;
}

/** S1-11: yenileme (oturum) belirteci donusumu, yeniden kullanim tespiti ve tolerans. */
describe.skipIf(dbYok())('guvenlik: oturum belirteci donusumu (S1-11)', () => {
  const urls = testDb();
  if (!urls) throw new Error('testDb yok');
  const sistem = postgres(urls.sistemUrl, { max: 2, onnotice: () => undefined });
  // Tolerans 0: her yenileme doner ve eski belirtec hemen "yeniden kullanim" sayilir.
  const sert = testServisi({ OTURUM_YENILEME_TOLERANS_SN: '0', RATE_LIMIT_MAX: '100000' });
  // Varsayilan tolerans (30 sn).
  const toleransli = testServisi({ OTURUM_YENILEME_TOLERANS_SN: '30', RATE_LIMIT_MAX: '100000' });
  afterAll(async () => {
    await sert.service.stop();
    await toleransli.service.stop();
    await sistem.end();
  });

  const yenile = (t: typeof sert, belirtec: string) =>
    t.service.app.inject({
      method: 'POST',
      url: '/auth/token',
      headers: { authorization: `Bearer ${belirtec}` },
      payload: {},
    });
  const ben = (t: typeof sert, erisim: string) =>
    t.service.app.inject({ url: '/v1/hesap/ben', headers: bearer(erisim) });
  const oturumSatiri = (kullaniciId: string) =>
    sistem<{ belirtec_nesil: number; belirtec: string }[]>`
      select belirtec_nesil, belirtec from hesap.oturumlar where kullanici_id = ${kullaniciId}`;

  it('belirtec bicimi: HMAC dogrulanir, sahte/bozuk bicim reddedilir', () => {
    const sid = '0198c0de-0000-7000-8000-000000000001';
    const b = belirtecUret('sir-sir-sir-sir', sid, 3);
    expect(belirtecCoz('sir-sir-sir-sir', b)).toEqual({ sid, nesil: 3 });
    expect(belirtecCoz('baska-sir-baska-sir', b)).toBeNull();
    expect(belirtecCoz('sir-sir-sir-sir', b.replace('~3~', '~2~'))).toBeNull();
    expect(belirtecCoz('sir-sir-sir-sir', `${sid}~0~x`)).toBeNull();
    expect(belirtecCoz('sir-sir-sir-sir', 'rastgele')).toBeNull();
  });

  it('normal donusum: her yenilemede yeni belirtec, yenisi calisir, erisim belirteci gecerli', async () => {
    const g = await otpIleGiris(sert);
    const bir = await yenile(sert, g.oturum);
    expect(bir.statusCode, bir.body).toBe(200);
    const b1 = bir.json<TokenYaniti>();
    expect(b1.oturum_belirteci).toBeTruthy();
    expect(b1.oturum_belirteci).not.toBe(g.oturum);
    expect((await ben(sert, b1.access_token)).statusCode).toBe(200);

    const iki = await yenile(sert, b1.oturum_belirteci ?? '');
    expect(iki.statusCode, iki.body).toBe(200);
    const b2 = iki.json<TokenYaniti>();
    expect(b2.oturum_belirteci).not.toBe(b1.oturum_belirteci);
    expect((await oturumSatiri(g.kullaniciId))[0]?.belirtec_nesil).toBe(2);
    // Duz Better Auth belirteci (nesil 0) veritabaninda duz metin saklanmaz: yalniz SHA-256.
    const [ilk] = await sistem<{ ilk: boolean }[]>`
      select ilk_belirtec_sha256 is not null as ilk from hesap.oturumlar where kullanici_id = ${g.kullaniciId}`;
    expect(ilk?.ilk).toBe(true);
  });

  it('yeniden kullanim: eski belirtec 401 verir, oturum ve tum erisim belirteclari iptal olur', async () => {
    const g = await otpIleGiris(sert);
    const b1 = (await yenile(sert, g.oturum)).json<TokenYaniti>(); // nesil 0 -> 1
    const b2 = (await yenile(sert, b1.oturum_belirteci ?? '')).json<TokenYaniti>(); // 1 -> 2
    expect((await ben(sert, b2.access_token)).statusCode).toBe(200);

    // Nesil 1 belirteci (donusmus) tekrar sunuluyor: calinti sinyali.
    const calinti = await yenile(sert, b1.oturum_belirteci ?? '');
    expect(calinti.statusCode).toBe(401);
    // Aile iptali: satir silindi, mesru taraf da dusurulur, erisim belirteci aninda 401.
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(0);
    expect((await yenile(sert, b2.oturum_belirteci ?? '')).statusCode).toBe(401);
    expect((await ben(sert, b2.access_token)).statusCode).toBe(401);
    // Denetim kaydi (kisisel veri yok).
    const [kayit] = await sistem<{ eylem: string }[]>`
      select eylem from hesap.denetim_kayitlari
      where aktor_kullanici_id = ${g.kullaniciId} and eylem = 'hesap.oturum_belirteci_yeniden_kullanildi'`;
    expect(kayit).toBeDefined();
  });

  it('yeniden kullanim: ilk (nesil 0) Better Auth belirteci de tespit edilir', async () => {
    const g = await otpIleGiris(sert);
    const b1 = (await yenile(sert, g.oturum)).json<TokenYaniti>();
    expect((await yenile(sert, g.oturum)).statusCode).toBe(401);
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(0);
    expect((await yenile(sert, b1.oturum_belirteci ?? '')).statusCode).toBe(401);
  });

  it('sahte eski belirtec: baskasinin oturumunu iptal ettiremez (HMAC), bilinmeyen belirtec 401', async () => {
    const g = await otpIleGiris(sert);
    const b1 = (await yenile(sert, g.oturum)).json<TokenYaniti>();
    const sid = (b1.oturum_belirteci ?? '').split('~')[0] ?? '';
    // Oturum kimligi bilinse de (JWT `sid` claim'i) HMAC'siz sahte belirtec oturuma dokunmaz.
    expect((await yenile(sert, `${sid}~1~sahte`)).statusCode).toBe(401);
    expect((await yenile(sert, `${sid}~0~sahte`)).statusCode).toBe(401);
    expect((await yenile(sert, 'tamamen-bilinmeyen-belirtec')).statusCode).toBe(401);
    expect((await yenile(sert, b1.oturum_belirteci ?? '')).statusCode).toBe(200);
  });

  // Es zamanli yenilemeyi toleransli kurulum karsilar (uretim varsayilani); tolerans 0'da donusumden
  // sonra gelen es zamanli istek tasarim geregi yeniden kullanim sayilir.
  it('yaris: ayni belirtecle es zamanli yenilemeler hepsi 200 ve ayni yeni belirteci alir; oturum yasar', async () => {
    const g = await otpIleGiris(toleransli);
    const sonuclar = await Promise.all(
      Array.from({ length: 6 }, () => yenile(toleransli, g.oturum)),
    );
    for (const s of sonuclar) expect(s.statusCode, s.body).toBe(200);
    const belirtecler = new Set(sonuclar.map((s) => s.json<TokenYaniti>().oturum_belirteci));
    expect(belirtecler.size).toBe(1);
    const [satir] = await oturumSatiri(g.kullaniciId);
    expect(satir?.belirtec_nesil).toBe(1);
    expect([...belirtecler][0]).toBe(satir?.belirtec);
    // Kazanan belirtec calisir.
    expect((await yenile(toleransli, [...belirtecler][0] ?? '')).statusCode).toBe(200);
  });

  it('tolerans: donusumden hemen sonra eski belirtec (yanit kaybi / ikinci sekme) iptal yerine guncel belirteci alir', async () => {
    const g = await otpIleGiris(toleransli);
    const b1 = (await yenile(toleransli, g.oturum)).json<TokenYaniti>();
    // Tolerans icinde yeni belirtec yeniden donusturulmez (nesil 1 kalir).
    const b1b = (await yenile(toleransli, b1.oturum_belirteci ?? '')).json<TokenYaniti>();
    expect(b1b.oturum_belirteci).toBe(b1.oturum_belirteci);
    // Eski (nesil 0) belirtec: 200 ve ayni guncel belirtec.
    const tekrar = await yenile(toleransli, g.oturum);
    expect(tekrar.statusCode, tekrar.body).toBe(200);
    expect(tekrar.json<TokenYaniti>().oturum_belirteci).toBe(b1.oturum_belirteci);
    expect((await ben(toleransli, tekrar.json<TokenYaniti>().access_token)).statusCode).toBe(200);
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(1);

    // Tolerans dolunca ayni eski belirtec "yeniden kullanim" olur ve oturum iptal edilir.
    await sistem`update hesap.oturumlar set belirtec_degisti_at = now() - interval '60 seconds'
                 where kullanici_id = ${g.kullaniciId}`;
    expect((await yenile(toleransli, g.oturum)).statusCode).toBe(401);
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(0);
  });

  it('tolerans disindaki guncel belirtec yeniden donusur; bir oncekinin onceki nesli toleransta bile kesin eskidir', async () => {
    const g = await otpIleGiris(toleransli);
    const b1 = (await yenile(toleransli, g.oturum)).json<TokenYaniti>();
    await sistem`update hesap.oturumlar set belirtec_degisti_at = now() - interval '60 seconds'
                 where kullanici_id = ${g.kullaniciId}`;
    const b2 = (await yenile(toleransli, b1.oturum_belirteci ?? '')).json<TokenYaniti>();
    expect(b2.oturum_belirteci).not.toBe(b1.oturum_belirteci);
    // Nesil 0 artik iki nesil geride: tolerans kapsamaz.
    expect((await yenile(toleransli, g.oturum)).statusCode).toBe(401);
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(0);
  });

  it('cikis: donusumden hemen sonra eski belirtecle de oturumu kapatir', async () => {
    const g = await otpIleGiris(toleransli);
    const b1 = (await yenile(toleransli, g.oturum)).json<TokenYaniti>();
    const cikis = await toleransli.service.app.inject({
      method: 'POST',
      url: '/auth/cikis',
      remoteAddress: yeniIp(),
      headers: { authorization: `Bearer ${g.oturum}` },
    });
    expect(cikis.statusCode).toBe(200);
    expect(await oturumSatiri(g.kullaniciId)).toHaveLength(0);
    expect((await ben(toleransli, b1.access_token)).statusCode).toBe(401);
  });
});
