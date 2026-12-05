import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dersYardimcilari } from './test/ders-yardimcilar.js';
import {
  bearer,
  dbYok,
  hazirPlatformKullanicisi,
  izoleVeritabani,
  testServisi,
  type TestServisi,
} from './test/yardimcilar.js';

/**
 * Yayinin toplu outbox yazimi: cok kurumda her aktif kuruma tam bir olay, askidaki/kapali kuruma yok.
 * Sure olcumu icin `MUFREDAT_OLCUM_KURUM=5000` verilir (varsayilan 1.500; sonuc konsola yazilir).
 */
const KURUM_SAYISI = Number(process.env.MUFREDAT_OLCUM_KURUM ?? 1500);

describe.skipIf(dbYok())('mufredat yayini toplu outbox', () => {
  let temizle: () => Promise<void>;
  let t: TestServisi;
  let sistem: postgres.Sql;
  let platToken: string;
  let platKullaniciId: string;

  beforeAll(async () => {
    const iz = await izoleVeritabani();
    temizle = iz.temizle;
    t = testServisi({ RATE_LIMIT_MAX: '100000' }, iz.urls);
    sistem = postgres(iz.urls.sistemUrl, { max: 2, onnotice: () => undefined });
    dersYardimcilari({ t, sistem });
    const plat = await hazirPlatformKullanicisi(t, sistem, 'yonetici');
    platToken = plat.token;
    platKullaniciId = plat.kullaniciId;
    await sistem`insert into ogrenme.mufredat_surumleri (id, katalog_kodu, surum_no, ad, yayinlandi_at)
      values (${uuidv7()}, 'okul', 1, 'Okul 2026', now())`;
    // Kurumlar: uuidv7 yerine tohumda gen_random_uuid yeterli (kurumlar.id icin bicim siniri yok).
    await sistem`insert into hesap.kurumlar (id, ad, tur, durum, olusturan_kullanici_id)
      select gen_random_uuid(), 'Toplu ' || i, 'kurum', 'aktif', ${platKullaniciId}
      from generate_series(1, ${KURUM_SAYISI}) i`;
    await sistem`insert into hesap.kurumlar (id, ad, tur, durum, olusturan_kullanici_id)
      values (gen_random_uuid(), 'Askıda', 'kurum', 'askida', ${platKullaniciId}),
             (gen_random_uuid(), 'Kapalı', 'kurum', 'kapali', ${platKullaniciId})`;
  }, 120_000);

  afterAll(async () => {
    await t.service.stop();
    await sistem.end();
    await temizle();
  });

  it('her aktif kuruma bir olay yazar; askida ve kapali kuruma yazmaz; sure olculur', async () => {
    const api = (method: 'POST', yol: string, payload: object) =>
      t.service.app.inject({
        method,
        url: `/platform/mufredat/kataloglar/okul${yol}`,
        headers: bearer(platToken),
        payload,
      });
    expect((await api('POST', '/taslak', { ad: 'Okul 2027' })).statusCode).toBe(201);
    const ekle = await api('POST', '/taslak/konular', {
      brans_kodu: 'matematik',
      seviye: 'unite',
      ad: 'Yeni ünite',
      not: 'Toplu olay denemesi.',
    });
    expect(ekle.statusCode, ekle.body).toBe(201);

    const [aktif] = await sistem<{ n: number }[]>`
      select count(*)::int n from hesap.kurumlar where durum = 'aktif'`;
    const bas = performance.now();
    const yayin = await api('POST', '/taslak/yayinla', { not: 'Toplu yayın.' });
    const sureMs = performance.now() - bas;
    expect(yayin.statusCode, yayin.body).toBe(200);
    expect(yayin.json<{ bildirilen_kurum_sayisi: number }>().bildirilen_kurum_sayisi).toBe(
      aktif?.n,
    );
    console.log(`[olcum] ${String(aktif?.n)} aktif kurum, yayin istegi ${sureMs.toFixed(0)} ms`);

    const [say] = await sistem<{ n: number; farkli: number; kurum: number }[]>`
      select count(*)::int n, count(distinct id)::int farkli, count(distinct kurum_id)::int kurum
      from ortak.outbox where subject = 'evt.ogrenme.mufredat.yayinlandi.v1'`;
    expect(say).toEqual({ n: aktif?.n, farkli: aktif?.n, kurum: aktif?.n });
    const [disarda] = await sistem<{ n: number }[]>`
      select count(*)::int n from ortak.outbox o join hesap.kurumlar k on k.id = o.kurum_id
      where o.subject = 'evt.ogrenme.mufredat.yayinlandi.v1' and k.durum <> 'aktif'`;
    expect(disarda?.n).toBe(0);

    // Zarf: tuketicinin ayristirabilecegi tam olay; sirali (uuidv7) kimlik, ortak correlationId.
    const [ornek] = await sistem<{ payload: unknown; kurum_id: string }[]>`
      select payload, kurum_id from ortak.outbox
      where subject = 'evt.ogrenme.mufredat.yayinlandi.v1' limit 1`;
    const { ogrenmeMufredatYayinlandiV1 } = await import('@kopru/contracts');
    const olay = ogrenmeMufredatYayinlandiV1.parse(ornek?.payload);
    expect(olay.kurumId).toBe(ornek?.kurum_id);
    expect(olay.correlationId).toBe('mufredat-yayin:okul:2');
    expect(olay.actor).toEqual({ tur: 'kullanici', id: platKullaniciId });
    expect(olay.data).toMatchObject({ katalog_kodu: 'okul', surum_no: 2, eklenen: 1 });
  }, 180_000);
});
