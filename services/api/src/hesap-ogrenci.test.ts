import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { finansDunyasi, type FinansDunyasi } from './finans-test-yardimcilari.js';
import { bearer, dbYok, testDb, testServisi } from './test/yardimcilar.js';

interface Profil {
  uyelik_id: string;
  durum: string;
  kademe_id: string | null;
  hedef_sinav: string | null;
  notlar: string | null;
  yas_alti_18: boolean;
  telefon_maskeli: string | null;
  yapi_duzenlenebilir: boolean;
}

describe.skipIf(dbYok())('hesap: ogrenci profili ve yasam dongusu', () => {
  const urls = testDb();
  const t = testServisi();
  const { app } = t.service;
  let sistem: postgres.Sql;
  let d: FinansDunyasi;
  let kademeId: string;

  beforeAll(async () => {
    if (!urls) return;
    sistem = postgres(urls.sistemUrl, { max: 3, onnotice: () => undefined });
    d = await finansDunyasi(t, sistem);
    kademeId = uuidv7();
    await sistem`insert into hesap.kademeler (id, kurum_id, ad, seviye) values (${kademeId}, ${d.kurumId}, '8. sınıf', 8)`;
  });
  afterAll(async () => {
    await t.service.stop();
    await sistem.end();
  });

  const yol = (id: string, ek = '') => `/v1/hesap/kurumlar/${d.kurumId}/ogrenciler/${id}${ek}`;
  const cagir = (
    method: 'GET' | 'PATCH' | 'POST',
    url: string,
    token = d.owner.token,
    payload?: unknown,
  ) => app.inject({ method, url, headers: bearer(token), ...(payload ? { payload } : {}) });

  it('profil: varsayilan bos; hedef sinav, not ve 18 yas alti kaydedilir; telefon maskeli doner', async () => {
    const o = await d.ogrenciEkle('Deniz');
    const ilk = await cagir('GET', yol(o.uyelikId, '/profil'));
    expect(ilk.statusCode).toBe(200);
    expect(ilk.json<Profil>()).toMatchObject({
      hedef_sinav: null,
      notlar: null,
      yas_alti_18: false,
      yapi_duzenlenebilir: true,
    });
    expect(ilk.json<Profil>().telefon_maskeli).toMatch(/\*/);
    expect(ilk.body).not.toMatch(/\+90\d{10}/);

    const yaz = await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, {
      hedef_sinav: 'lgs',
      notlar: 'Geometride destek gerek.',
      yas_alti_18: true,
      kademe_id: kademeId,
    });
    expect(yaz.statusCode).toBe(200);
    expect(yaz.json<Profil>()).toMatchObject({
      hedef_sinav: 'lgs',
      notlar: 'Geometride destek gerek.',
      yas_alti_18: true,
      kademe_id: kademeId,
    });
    // Kismi guncelleme digerlerini korur; bos not temizler.
    const kismi = await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, { notlar: '' });
    expect(kismi.json<Profil>()).toMatchObject({ notlar: null, hedef_sinav: 'lgs' });
    expect((await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, {})).statusCode).toBe(
      400,
    );
    expect(
      (await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, { hedef_sinav: 'sat' }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, {
          kademe_id: uuidv7(),
        })
      ).statusCode,
    ).toBe(404);
    // Liste: arama ve durum suzgeci.
    const liste = await cagir(
      'GET',
      `/v1/hesap/kurumlar/${d.kurumId}/uyelikler?rol=ogrenci&q=deni`,
    );
    expect(
      liste.json<{ uyeler: { uyelik_id: string }[] }>().uyeler.map((u) => u.uyelik_id),
    ).toContain(o.uyelikId);
    const yok = await cagir('GET', `/v1/hesap/kurumlar/${d.kurumId}/uyelikler?rol=ogrenci&q=zzzz`);
    expect(yok.json<{ uyeler: unknown[] }>().uyeler).toHaveLength(0);
  });

  it('ogretmen yalniz kendi grubundaki ogrencinin profilini gorur/yazar; kademe ve arsiv yonetimde', async () => {
    const hoca = await d.uyeEkle('ogretmen');
    const benim = await d.ogrenciEkle('Benim');
    const baskasi = await d.ogrenciEkle('Başkası');
    const grup = await d.grupAc();
    await d.grubaEkle(grup, benim.uyelikId);
    await d.ata(grup, hoca.uyelikId);

    const gor = await cagir('GET', yol(benim.uyelikId, '/profil'), hoca.token);
    expect(gor.statusCode).toBe(200);
    expect(gor.json<Profil>().yapi_duzenlenebilir).toBe(false);
    expect((await cagir('GET', yol(baskasi.uyelikId, '/profil'), hoca.token)).statusCode).toBe(404);
    expect(
      (await cagir('PATCH', yol(baskasi.uyelikId, '/profil'), hoca.token, { notlar: 'x' }))
        .statusCode,
    ).toBe(404);
    const yaz = await cagir('PATCH', yol(benim.uyelikId, '/profil'), hoca.token, {
      notlar: 'Çalışkan.',
    });
    expect(yaz.statusCode).toBe(200);
    expect(
      (await cagir('PATCH', yol(benim.uyelikId, '/profil'), hoca.token, { kademe_id: kademeId }))
        .statusCode,
    ).toBe(403);
    expect((await cagir('POST', yol(benim.uyelikId, '/arsivle'), hoca.token)).statusCode).toBe(403);

    // Ogrenci kendi profilini (ogretmen notlari) goremez.
    const ogr = await d.uyeEkle('ogrenci');
    expect((await cagir('GET', yol(ogr.uyelikId, '/profil'), ogr.token)).statusCode).toBe(403);
  });

  it('arsivle / arsivden cikar: etkin gruplar biter, tekrar etkisiz, finans gecmisi korunur', async () => {
    const o = await d.ogrenciEkle('Arşivlik');
    const grup = await d.grupAc();
    await d.grubaEkle(grup, o.uyelikId);

    const a = await cagir('POST', yol(o.uyelikId, '/arsivle'));
    expect(a.statusCode).toBe(200);
    expect(a.json<Profil>().durum).toBe('ayrildi');
    expect((await cagir('POST', yol(o.uyelikId, '/arsivle'))).statusCode).toBe(200);
    const [acik] = await sistem<{ n: number }[]>`
      select count(*)::int n from hesap.grup_uyeleri where ogrenci_id = ${o.uyelikId} and bitis_tarihi is null`;
    expect(acik?.n).toBe(0);
    const olay = await sistem<{ n: number }[]>`
      select count(*)::int n from ortak.outbox where kurum_id = ${d.kurumId} and payload::text like ${'%' + o.uyelikId + '%'}`;
    expect(olay[0]?.n).toBeGreaterThan(0);

    // Arsivdeki ogrenci duzenlenemez; listede durum suzgeciyle gorunur.
    expect(
      (await cagir('PATCH', yol(o.uyelikId, '/profil'), d.owner.token, { notlar: 'x' })).statusCode,
    ).toBe(409);
    const arsivListe = await cagir(
      'GET',
      `/v1/hesap/kurumlar/${d.kurumId}/uyelikler?rol=ogrenci&durum=ayrildi`,
    );
    expect(
      arsivListe.json<{ uyeler: { uyelik_id: string }[] }>().uyeler.map((u) => u.uyelik_id),
    ).toContain(o.uyelikId);

    const geri = await cagir('POST', yol(o.uyelikId, '/arsivden-cikar'));
    expect(geri.json<Profil>().durum).toBe('aktif');
    expect((await cagir('POST', yol(o.uyelikId, '/arsivden-cikar'))).statusCode).toBe(200);
    expect((await cagir('POST', yol(uuidv7(), '/arsivle'))).statusCode).toBe(404);
  });

  it('paket sablonu duzenlemesi satilmis paketi etkilemez', async () => {
    const o = await d.ogrenciEkle('Satış');
    const p = await d.paketOlustur({ ad: 'Eski Ad', kredi_adedi: 8, fiyat_kurus: 600_000 });
    const satis = await d.paketSat(o.uyelikId, p.id);
    expect(satis.statusCode).toBe(201);
    const patch = await app.inject({
      method: 'PATCH',
      url: d.api(`/paketler/${p.id}`),
      headers: bearer(d.owner.token),
      payload: { ad: 'Yeni Ad', kredi_adedi: 12, fiyat_kurus: 900_000 },
    });
    expect(patch.statusCode).toBe(200);
    const [s] = await sistem<{ ad: string; toplam_kredi: number; fiyat_kurus: string }[]>`
      select ad, toplam_kredi, fiyat_kurus from finans.paket_satislari where id = ${satis.govde.satis.id}`;
    expect(s).toMatchObject({ ad: 'Eski Ad', toplam_kredi: 8 });
    expect(Number(s?.fiyat_kurus)).toBe(600_000);
  });

  it('finans ogrenci listesi finans kaydi olmayan ogrenciyi de (bakiye 0) listeler', async () => {
    const o = await d.ogrenciEkle('Yeni Öğrenci');
    const res = await app.inject({
      url: d.api('/ogrenciler?q=Yeni'),
      headers: bearer(d.owner.token),
    });
    const bulunan = res
      .json<{ ogrenciler: { ogrenci_id: string; bakiye_kurus: number; model: string }[] }>()
      .ogrenciler.find((x) => x.ogrenci_id === o.uyelikId);
    expect(bulunan).toMatchObject({ bakiye_kurus: 0 });
  });
});
