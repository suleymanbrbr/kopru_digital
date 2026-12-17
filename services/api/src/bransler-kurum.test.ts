import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dersYardimcilari } from './test/ders-yardimcilar.js';
import { bearer, dbYok, kurumluKullanici, testDb, testServisi } from './test/yardimcilar.js';

/** `GET /v1/hesap/bransler?kurum_id=`: kurumda kullanilabilen (atanmis ya da soru masasi olan) branslar. */
describe.skipIf(dbYok())('kuruma gore brans listesi', () => {
  const urls = testDb();
  const t = testServisi({ RATE_LIMIT_MAX: '100000' });
  let sistem: postgres.Sql;
  let y: ReturnType<typeof dersYardimcilari>;

  beforeAll(() => {
    if (!urls) return;
    sistem = postgres(urls.sistemUrl, { max: 3, onnotice: () => undefined });
    y = dersYardimcilari({ t, sistem });
  });
  afterAll(async () => {
    await t.service.stop();
    await sistem.end();
  });

  interface Liste {
    bransler: { kod: string; ad: string; sira: number }[];
  }
  const liste = (token: string, q = '') =>
    t.service.app.inject({ url: `/v1/hesap/bransler${q}`, headers: bearer(token) });
  const kodlar = (res: { json: () => unknown }) => (res.json() as Liste).bransler.map((b) => b.kod);

  it('kurumda atanmis branslar ile aktif soru masasi olan branslar doner; kurumsuz cagri hepsini verir', async () => {
    const s = await y.kur({ ogrenciSayisi: 0 }); // hoca gruba `matematik` ile atanir
    const tumu = await liste(s.k.token);
    expect(tumu.statusCode).toBe(200);
    expect(kodlar(tumu).length).toBeGreaterThanOrEqual(17);

    const res = await liste(s.k.token, `?kurum_id=${s.k.kurumId}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(kodlar(res)).toEqual(['matematik']);
    expect(res.json<Liste>().bransler[0]).toEqual({ kod: 'matematik', ad: 'Matematik', sira: 10 });

    // Aktif soru masasi olan brans da listelenir; arsivlenmis masa listelenmez.
    await sistem`
      insert into ogrenme.soru_masalari (id, kurum_id, brans_kodu, ad)
      values (${uuidv7()}, ${s.k.kurumId}, 'fizik', 'Fizik masası')`;
    await sistem`
      insert into ogrenme.soru_masalari (id, kurum_id, brans_kodu, ad, aktif, arsivlendi_at)
      values (${uuidv7()}, ${s.k.kurumId}, 'kimya', 'Eski masa', false, now())`;
    expect(kodlar(await liste(s.k.token, `?kurum_id=${s.k.kurumId}`))).toEqual([
      'matematik',
      'fizik',
    ]);
  });

  it('`atandigim=true` ogretmen icin yalniz kendi etkin atamalarini verir; sahip/yoneticide yok sayilir', async () => {
    const s = await y.kur({ ogrenciSayisi: 0 }); // hoca gruba `matematik` ile atanir
    // Baska ogretmenin atamasi (fizik) kurum listesinde vardir ama hocanin listesinde yoktur.
    const hoca2 = await y.davetliUye(s.k, 'ogretmen');
    await y.ata(s.k, s.grup.id, hoca2.uyelikId, 'fizik');
    const kurumTumu = await liste(s.hoca.token, `?kurum_id=${s.k.kurumId}`);
    expect(kodlar(kurumTumu).sort()).toEqual(['fizik', 'matematik']);
    const kendi = await liste(s.hoca.token, `?kurum_id=${s.k.kurumId}&atandigim=true`);
    expect(kendi.statusCode, kendi.body).toBe(200);
    expect(kodlar(kendi)).toEqual(['matematik']);
    expect(kodlar(await liste(hoca2.token, `?kurum_id=${s.k.kurumId}&atandigim=true`))).toEqual([
      'fizik',
    ]);
    const yonetim = await liste(s.k.token, `?kurum_id=${s.k.kurumId}&atandigim=true`);
    expect(kodlar(yonetim).sort()).toEqual(['fizik', 'matematik']);
  });

  it('atamasi olmayan kurumsal kurumda bos; bireysel kurumda tum aktif branslar', async () => {
    const bos = await kurumluKullanici(t, 'kurum', 'Atamasiz');
    expect(kodlar(await liste(bos.token, `?kurum_id=${bos.kurumId}`))).toEqual([]);
    const solo = await kurumluKullanici(t, 'bireysel', 'Solo Hoca');
    const res = await liste(solo.token, `?kurum_id=${solo.kurumId}`);
    expect(kodlar(res).length).toBeGreaterThanOrEqual(17);
  });

  it('baska kurumun kimligi 403; gecersiz kimlik 400; kimliksiz 401', async () => {
    const a = await kurumluKullanici(t, 'kurum', 'A');
    const b = await kurumluKullanici(t, 'kurum', 'B');
    expect((await liste(a.token, `?kurum_id=${b.kurumId}`)).statusCode).toBe(403);
    expect((await liste(a.token, '?kurum_id=yok')).statusCode).toBe(400);
    expect(
      (await t.service.app.inject({ url: `/v1/hesap/bransler?kurum_id=${a.kurumId}` })).statusCode,
    ).toBe(401);
  });
});
