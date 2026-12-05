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

interface Konu {
  id: string;
  ad: string;
  gecerli_surum_bitis: number | null;
  yerine_gecen_id: string | null;
}
interface Katalog {
  katalog_kodu: string;
  taslak_surum_no: number | null;
  en_yuksek_yayinlanmis: number | null;
  surumler: { surum_no: number; atanmis_kurum_sayisi: number }[];
}

describe.skipIf(dbYok())('platform mufredat: taslak iptali ve kurum tasima', () => {
  let temizle: () => Promise<void>;
  let t: TestServisi;
  let sistem: postgres.Sql;
  let y: ReturnType<typeof dersYardimcilari>;
  let platToken: string;
  let kurum: Awaited<ReturnType<ReturnType<typeof dersYardimcilari>['kur']>>;
  const U = uuidv7();
  const S = uuidv7();
  const T = uuidv7();

  beforeAll(async () => {
    const iz = await izoleVeritabani();
    temizle = iz.temizle;
    t = testServisi({ RATE_LIMIT_MAX: '100000' }, iz.urls);
    sistem = postgres(iz.urls.sistemUrl, { max: 2, onnotice: () => undefined });
    y = dersYardimcilari({ t, sistem });
    await sistem`insert into ogrenme.mufredat_surumleri (id, katalog_kodu, surum_no, ad, yayinlandi_at)
      values (${uuidv7()}, 'okul', 1, 'Okul 2026', now())`;
    const ekle = (id: string, ad: string, seviye: string, ust: string | null) =>
      sistem`insert into ogrenme.konular (id, katalog_kodu, brans_kodu, ust_id, seviye, ad, sira, gecerli_surum_baslangic)
        values (${id}, 'okul', 'matematik', ${ust}, ${seviye}, ${ad}, 1, 1)`;
    await ekle(U, 'Sayılar', 'unite', null);
    await ekle(S, 'Kareköklü İfadeler', 'konu', U);
    await ekle(T, 'Köklü Sayılar', 'konu', U);
    kurum = await y.kur();
    platToken = (await hazirPlatformKullanicisi(t, sistem, 'yonetici')).token;
  }, 60_000);

  afterAll(async () => {
    await t.service.stop();
    await sistem.end();
    await temizle();
  });

  const platform = (method: 'GET' | 'POST', yol: string, payload?: object, token = platToken) =>
    y.app.inject({
      method,
      url: `/platform/mufredat/${yol}`,
      headers: bearer(token),
      ...(payload ? { payload } : {}),
    });
  const okul = (yol: string, payload?: object) =>
    platform('POST', `kataloglar/okul${yol}`, payload);
  const agac = async (no: number) =>
    (await platform('GET', `kataloglar/okul/surumler/${String(no)}/agac`)).json<{
      konular: Konu[];
    }>().konular;
  const katalog = async () => {
    const r = await platform('GET', 'kataloglar');
    expect(r.statusCode, r.body).toBe(200);
    const okulKatalog = r
      .json<{ kataloglar: Katalog[] }>()
      .kataloglar.find((k) => k.katalog_kodu === 'okul');
    if (!okulKatalog) throw new Error('okul katalogu yok');
    return okulKatalog;
  };

  it('taslak iptali: konular geri acilir, taslakta doganlar kaybolur, numara yeniden kullanilmaz', async () => {
    expect((await okul('/taslak/iptal', { not: 'Taslak yok.' })).statusCode).toBe(404);

    expect((await okul('/taslak', { ad: 'Okul 2027' })).statusCode).toBe(201);
    const ad = await okul(`/taslak/konular/${S}/adlandir`, { ad: 'Kareköklü Sayılar', not: 'Ad.' });
    expect(ad.statusCode, ad.body).toBe(200);
    const yeniKonu = ad.json<{ konu: { id: string } }>().konu.id;
    const ekle = await okul('/taslak/konular', {
      brans_kodu: 'matematik',
      seviye: 'unite',
      ad: 'Geçici ünite',
      not: 'Deneme.',
    });
    expect(ekle.statusCode, ekle.body).toBe(201);
    const kaldir = await okul(`/taslak/konular/${T}/kaldir`, { not: 'Kaldır.' });
    expect(kaldir.statusCode, kaldir.body).toBe(200);
    expect((await agac(2)).map((k) => k.ad).sort()).toEqual([
      'Geçici ünite',
      'Kareköklü Sayılar',
      'Sayılar',
    ]);

    // Notsuz istek gecersiz; destek rolu kapidan gecemez degil, notsuz 400.
    expect((await okul('/taslak/iptal', {})).statusCode).toBe(400);
    const iptal = await okul('/taslak/iptal', { not: 'Yanlış taslak açtım.' });
    expect(iptal.statusCode, iptal.body).toBe(200);
    expect(iptal.json()).toMatchObject({
      iptal_edilen_surum_no: 2,
      geri_alinan_degisiklik: 3,
      geri_acilan_konu: 2,
    });

    // v1 agaci tam; kapatilan konular yeniden acik (bitis ve halef bos), taslakta doganlar bos aralikli.
    const v1 = await agac(1);
    expect(v1.map((k) => k.ad).sort()).toEqual(['Kareköklü İfadeler', 'Köklü Sayılar', 'Sayılar']);
    expect(v1.every((k) => k.gecerli_surum_bitis === null && k.yerine_gecen_id === null)).toBe(
      true,
    );
    const [yeni] = await sistem<{ gecerli_surum_baslangic: number; gecerli_surum_bitis: number }[]>`
      select gecerli_surum_baslangic, gecerli_surum_bitis from ogrenme.konular where id = ${yeniKonu}`;
    expect(yeni).toEqual({ gecerli_surum_baslangic: 2, gecerli_surum_bitis: 2 });

    // Iptal edilen surum listede ve agacta yok; katalogda taslak kalmadi; ikinci iptal 404.
    const k = await katalog();
    expect(k.taslak_surum_no).toBeNull();
    expect(k.surumler.map((s) => s.surum_no)).toEqual([1]);
    expect((await platform('GET', 'kataloglar/okul/surumler/2/agac')).statusCode).toBe(404);
    expect((await okul('/taslak/iptal', { not: 'Tekrar.' })).statusCode).toBe(404);

    // Denetim izi: iptal satiri ve silinmeyen degisiklik gunlugu.
    const [d] = await sistem<{ n: number }[]>`
      select count(*)::int n from hesap.denetim_kayitlari where eylem = 'platform.mufredat.taslak_iptal' and neden = 'Yanlış taslak açtım.'`;
    expect(d?.n).toBe(1);
    const [g] = await sistem<{ n: number }[]>`
      select count(*)::int n from ogrenme.mufredat_degisiklikleri where surum_no = 2`;
    expect(g?.n).toBe(3);
  });

  it('iptalden sonra yeni taslak ve yayin sorunsuz: numara 3, yeni surumde iptal artigi gorunmez', async () => {
    const taslak = await okul('/taslak', { ad: 'Okul 2027 (yeniden)' });
    expect(taslak.statusCode, taslak.body).toBe(201);
    expect(taslak.json<{ surum: { surum_no: number } }>().surum.surum_no).toBe(3);
    expect(
      (
        await okul('/taslak/konular', {
          brans_kodu: 'matematik',
          seviye: 'unite',
          ad: 'Kalıcı ünite',
          not: 'Gerçek ekleme.',
        })
      ).statusCode,
    ).toBe(201);
    const yayin = await okul('/taslak/yayinla', { not: 'Yayın.' });
    expect(yayin.statusCode, yayin.body).toBe(200);
    expect((await agac(3)).map((k) => k.ad).sort()).toEqual([
      'Kalıcı ünite',
      'Kareköklü İfadeler',
      'Köklü Sayılar',
      'Sayılar',
    ]);
    // Yayinli surum iptal edilemez (acik taslak yok).
    expect((await okul('/taslak/iptal', { not: 'Yayını iptal.' })).statusCode).toBe(404);
  });

  it('atanmis kurum sayisi ve tasima: atama satiri korunur, kapsam degismez, yalniz surum_no', async () => {
    const kurumId = kurum.k.kurumId;
    const put = (govde: object) =>
      y.app.inject({
        method: 'PUT',
        url: `/v1/ogrenme/kurumlar/${kurumId}/mufredat-atamalari`,
        headers: bearer(kurum.k.token),
        payload: govde,
      });
    const grup = await y.grupAc(kurum.k, 'grup', 'Eski müfredat grubu');
    const kurumKapsami = { kapsam: 'kurum', kapsam_id: kurumId, katalog_kodu: 'okul', surum_no: 1 };
    expect((await put(kurumKapsami)).statusCode).toBe(200);
    expect((await put({ ...kurumKapsami, kapsam: 'grup', kapsam_id: grup.id })).statusCode).toBe(
      200,
    );

    const k = await katalog();
    expect(k.surumler.find((s) => s.surum_no === 1)?.atanmis_kurum_sayisi).toBe(1);
    expect(k.surumler.find((s) => s.surum_no === 3)?.atanmis_kurum_sayisi).toBe(0);

    const tasi = (no: number, govde: object) =>
      okul(`/surumler/${String(no)}/kurumlari-tasi`, govde);
    expect((await tasi(3, { hedef_surum_no: 1, not: 'Geri.' })).statusCode).toBe(422);
    expect((await tasi(1, { hedef_surum_no: 2, not: 'İptal edilmiş.' })).statusCode).toBe(404);
    expect((await tasi(1, { hedef_surum_no: 3 })).statusCode).toBe(400);

    const sonuc = await tasi(1, { hedef_surum_no: 3, not: 'Kurumlar 2027 müfredatına alındı.' });
    expect(sonuc.statusCode, sonuc.body).toBe(200);
    expect(sonuc.json()).toMatchObject({
      kaynak_surum_no: 1,
      hedef_surum_no: 3,
      tasinan_atama_sayisi: 2,
      tasinan_kurum_sayisi: 1,
    });
    const atamalar = (
      await y.app.inject({
        url: `/v1/ogrenme/kurumlar/${kurumId}/mufredat-atamalari`,
        headers: bearer(kurum.k.token),
      })
    ).json<{ atamalar: { kapsam: string; kapsam_id: string; surum_no: number; surum: number }[] }>()
      .atamalar;
    expect(atamalar.map((a) => [a.kapsam, a.surum_no]).sort()).toEqual([
      ['grup', 3],
      ['kurum', 3],
    ]);
    expect(atamalar.find((a) => a.kapsam === 'grup')?.kapsam_id).toBe(grup.id);
    expect(atamalar.every((a) => a.surum >= 2)).toBe(true);

    const sonra = await katalog();
    expect(sonra.surumler.find((s) => s.surum_no === 1)?.atanmis_kurum_sayisi).toBe(0);
    expect(sonra.surumler.find((s) => s.surum_no === 3)?.atanmis_kurum_sayisi).toBe(1);
    const [d] = await sistem<{ n: number }[]>`
      select count(*)::int n from hesap.denetim_kayitlari where eylem = 'platform.mufredat.kurumlari_tasi'`;
    expect(d?.n).toBeGreaterThanOrEqual(1);
  });
});
