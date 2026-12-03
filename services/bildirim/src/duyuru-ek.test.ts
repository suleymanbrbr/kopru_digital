import {
  medyaDosyaHazirV1,
  medyaDosyaIslenemediV1,
  medyaDosyaSilindiV1,
  type Rol,
} from '@kopru/contracts';
import { withTenant, type Service } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { medyaKopyasiniIsle } from './duyuru-ek.js';
import { T0, aliciKur, dk, ortamKur, type Ortam } from './test/ortam.js';
import {
  dbYok,
  hataMetni,
  kullaniciTokeni,
  servisTokeni,
  testServisi,
  yetki,
  type Kimlik,
} from './test/yardimcilar.js';

const SIMDI = dk(T0, 30);

interface Uye extends Kimlik {
  rol: Rol;
}

describe.skipIf(dbYok())('duyuru ek dosyalari, alici sayisi, ic yetki ucu (bildirim_app)', () => {
  let o: Ortam;
  let servis: Service;

  const url = (kurum: string, ek = '') => `/v1/bildirim/kurumlar/${kurum}/duyurular${ek}`;
  const git = async (
    k: Kimlik,
    yontem: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    yol: string,
    govde?: unknown,
  ) =>
    servis.app.inject({
      method: yontem,
      url: yol,
      headers: yetki(await kullaniciTokeni(k)),
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  const uye = async (kurumId: string, rol: Rol): Promise<Uye> => {
    const a = await aliciKur(o, { kurumId, rol });
    return { kullaniciId: a.kullaniciId, kurumId, uyelikId: a.uyelikId, rol };
  };
  const grup = async (kurumId: string, kademeId: string | null = null) => {
    const id = uuidv7();
    await o.sistem`insert into bildirim.grup_kopyalari (grup_id, kurum_id, kademe_id, tur, ad, durum, son_olay_at, son_olay_id)
                   values (${id}, ${kurumId}, ${kademeId}, 'grup', 'G', 'aktif', now(), ${uuidv7()})`;
    return id;
  };
  const kademe = async (kurumId: string) => {
    const id = uuidv7();
    await o.sistem`insert into bildirim.kademe_kopyalari (kademe_id, kurum_id, ad, son_olay_at, son_olay_id)
                   values (${id}, ${kurumId}, 'K', now(), ${uuidv7()})`;
    return id;
  };
  const grubaKat = async (kurumId: string, grupId: string, ogrenci: string) => {
    await o.sistem`insert into bildirim.grup_uyesi_kopyalari
      (grup_id, ogrenci_id, kurum_id, grup_uyesi_id, baslangic_tarihi, son_olay_at, son_olay_id)
      values (${grupId}, ${ogrenci}, ${kurumId}, ${uuidv7()}, '2026-01-01', now(), ${uuidv7()})`;
  };
  const ata = async (kurumId: string, grupId: string, ogretmen: string) => {
    await o.sistem`insert into bildirim.atama_kopyalari
      (atama_id, kurum_id, grup_id, ogretmen_id, brans_kodu, baslangic_tarihi, son_olay_at, son_olay_id)
      values (${uuidv7()}, ${kurumId}, ${grupId}, ${ogretmen}, 'mat', '2026-01-01', now(), ${uuidv7()})`;
  };
  /** Medyada hazir bir dosyanin yerel kopyasi. */
  const dosya = async (
    kurumId: string,
    sahip: string,
    s: { tur?: string; durum?: string } = {},
  ): Promise<string> => {
    const id = uuidv7();
    await o.sistem`insert into bildirim.medya_dosya_kopyalari (id, kurum_id, sahip_kullanici_id, tur, durum, mime_tipi, boyut_bayt, kaynak_olay_id)
                   values (${id}, ${kurumId}, ${sahip}, ${s.tur ?? 'duyuru_eki'}, ${s.durum ?? 'hazir'}, 'application/pdf', 1234, ${uuidv7()})`;
    return id;
  };
  const dosyaOlaylari = async (kurumId: string): Promise<{ subject: string; dosya_id: string }[]> =>
    (
      await o.sistem<{ subject: string; payload: { data: Record<string, unknown> } }[]>`
        select subject, payload from ortak.outbox where kurum_id = ${kurumId}
           and subject like 'evt.ortak.dosya.%' order by id`
    ).map((r) => ({ subject: r.subject, dosya_id: '', ...r.payload.data }));

  async function dunya() {
    const kurumId = uuidv7();
    const yonetici = await uye(kurumId, 'yonetici');
    const ogretmen = await uye(kurumId, 'ogretmen');
    const kd = await kademe(kurumId);
    const g1 = await grup(kurumId, kd);
    await ata(kurumId, g1, ogretmen.uyelikId);
    const o1 = await uye(kurumId, 'ogrenci');
    const o2 = await uye(kurumId, 'ogrenci');
    const o3 = await uye(kurumId, 'ogrenci');
    await grubaKat(kurumId, g1, o1.uyelikId);
    await grubaKat(kurumId, g1, o2.uyelikId);
    await o.sistem`update bildirim.uyelik_kopyalari set kademe_id = ${kd} where uyelik_id in (${o1.uyelikId}, ${o2.uyelikId})`;
    return { kurumId, yonetici, ogretmen, kd, g1, o1, o2, o3 };
  }

  beforeAll(async () => {
    o = ortamKur();
    servis = testServisi({}, { simdi: () => SIMDI });
    await servis.app.ready();
  });
  afterAll(async () => {
    await servis.stop();
    await o.kapat();
  });

  describe('ek dosya', () => {
    it('taslaga ek baglanir, baglandi olayi yazilir; alici yayindan sonra gorur', async () => {
      const w = await dunya();
      const f = await dosya(w.kurumId, w.yonetici.kullaniciId);
      const r = await git(w.yonetici, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'kademe',
        hedef_id: w.kd,
        ekler: [{ medya_dosya_id: f, ad: 'program.pdf' }],
      });
      expect(r.statusCode, r.body).toBe(201);
      const d = r.json<{ id: string; ek_sayisi: number }>();
      expect(d.ek_sayisi).toBe(1);
      expect(await dosyaOlaylari(w.kurumId)).toEqual([
        {
          subject: 'evt.ortak.dosya.baglandi.v1',
          dosya_id: f,
          bagli_tur: 'duyuru_eki',
          bagli_id: d.id,
        },
      ]);

      // Taslak alicida yok; yayindan sonra kademe uyeleri (kademe hedefi) gorur.
      expect((await git(w.o1, 'GET', url(w.kurumId, `/${d.id}`))).statusCode).toBe(404);
      const y = await git(w.yonetici, 'POST', url(w.kurumId, `/${d.id}/yayinla`));
      expect(y.statusCode, y.body).toBe(200);
      expect(y.json<{ alici_sayisi: number }>().alici_sayisi).toBe(2);
      const g = await git(w.o1, 'GET', url(w.kurumId, `/${d.id}`));
      expect(g.statusCode, g.body).toBe(200);
      expect(g.json<{ ekler: unknown[] }>().ekler).toEqual([
        {
          medya_dosya_id: f,
          sira: 0,
          ad: 'program.pdf',
          mime_tipi: 'application/pdf',
          boyut_bayt: 1234,
        },
      ]);
      const liste = await git(w.o1, 'GET', url(w.kurumId));
      expect(liste.json<{ ogeler: { ek_sayisi: number }[] }>().ogeler[0]?.ek_sayisi).toBe(1);
      // Kademede olmayan ogrenci gormez.
      expect((await git(w.o3, 'GET', url(w.kurumId, `/${d.id}`))).statusCode).toBe(404);
    });

    it('dosya sahibi, tur, hazir olma ve tekil baglama denetlenir', async () => {
      const w = await dunya();
      const govde = (ekler: unknown) => ({
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'kurum',
        ekler,
      });
      const baskasinin = await dosya(w.kurumId, w.ogretmen.kullaniciId);
      expect(
        (
          await git(
            w.yonetici,
            'POST',
            url(w.kurumId),
            govde([{ medya_dosya_id: baskasinin, ad: 'a' }]),
          )
        ).statusCode,
      ).toBe(422);
      const yanlisTur = await dosya(w.kurumId, w.yonetici.kullaniciId, { tur: 'odev_eki' });
      expect(
        (
          await git(
            w.yonetici,
            'POST',
            url(w.kurumId),
            govde([{ medya_dosya_id: yanlisTur, ad: 'a' }]),
          )
        ).statusCode,
      ).toBe(422);
      const silinmis = await dosya(w.kurumId, w.yonetici.kullaniciId, { durum: 'silindi' });
      expect(
        (
          await git(
            w.yonetici,
            'POST',
            url(w.kurumId),
            govde([{ medya_dosya_id: silinmis, ad: 'a' }]),
          )
        ).statusCode,
      ).toBe(422);
      const kopyasiz = await git(
        w.yonetici,
        'POST',
        url(w.kurumId),
        govde([{ medya_dosya_id: uuidv7(), ad: 'a' }]),
      );
      expect(kopyasiz.statusCode).toBe(409);
      expect(kopyasiz.json()).toMatchObject({ error: { code: 'dosya_hazir_degil' } });

      const f = await dosya(w.kurumId, w.yonetici.kullaniciId);
      expect(
        (await git(w.yonetici, 'POST', url(w.kurumId), govde([{ medya_dosya_id: f, ad: 'a' }])))
          .statusCode,
      ).toBe(201);
      const tekrar = await git(
        w.yonetici,
        'POST',
        url(w.kurumId),
        govde([{ medya_dosya_id: f, ad: 'a' }]),
      );
      expect(tekrar.statusCode).toBe(409);
      expect(tekrar.json()).toMatchObject({ error: { code: 'dosya_zaten_bagli' } });

      // En cok 5 ek, yinelenen dosya yok.
      const alti = await Promise.all(
        Array.from({ length: 6 }, async () => ({
          medya_dosya_id: await dosya(w.kurumId, w.yonetici.kullaniciId),
          ad: 'x',
        })),
      );
      expect((await git(w.yonetici, 'POST', url(w.kurumId), govde(alti))).statusCode).toBe(400);
      const [ilk] = alti;
      expect((await git(w.yonetici, 'POST', url(w.kurumId), govde([ilk, ilk]))).statusCode).toBe(
        400,
      );
    });

    it('baska kurumun dosyasi baglanamaz (kopya kurum baglaminda gorunmez)', async () => {
      const w = await dunya();
      const b = await dunya();
      const yabanci = await dosya(b.kurumId, w.yonetici.kullaniciId);
      const r = await git(w.yonetici, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'kurum',
        ekler: [{ medya_dosya_id: yabanci, ad: 'a' }],
      });
      expect(r.statusCode).toBe(409);
      const bagli =
        await o.sistem`select 1 from bildirim.duyuru_ekleri where medya_dosya_id = ${yabanci}`;
      expect(bagli.length).toBe(0);
    });

    it('taslakta ek degisince cikan dosya birakilir; yayindaki duyuruda ek degismez; silinince hepsi birakilir', async () => {
      const w = await dunya();
      const f1 = await dosya(w.kurumId, w.yonetici.kullaniciId);
      const f2 = await dosya(w.kurumId, w.yonetici.kullaniciId);
      const r = await git(w.yonetici, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'kurum',
        ekler: [{ medya_dosya_id: f1, ad: 'bir.pdf' }],
      });
      const id = r.json<{ id: string }>().id;

      const p = await git(w.yonetici, 'PATCH', url(w.kurumId, `/${id}`), {
        ekler: [
          { medya_dosya_id: f2, ad: 'iki.pdf' },
          { medya_dosya_id: f1, ad: 'bir-yeni-ad.pdf' },
        ],
      });
      expect(p.statusCode, p.body).toBe(200);
      expect(p.json<{ ek_sayisi: number }>().ek_sayisi).toBe(2);
      const ad = await o.sistem<{ medya_dosya_id: string; sira: number; ad: string }[]>`
        select medya_dosya_id, sira, ad from bildirim.duyuru_ekleri where duyuru_id = ${id} order by sira`;
      expect(ad.map((a) => [a.medya_dosya_id, a.sira, a.ad])).toEqual([
        [f2, 0, 'iki.pdf'],
        [f1, 1, 'bir-yeni-ad.pdf'],
      ]);

      const k = await git(w.yonetici, 'PATCH', url(w.kurumId, `/${id}`), {
        ekler: [{ medya_dosya_id: f2, ad: 'iki.pdf' }],
      });
      expect(k.statusCode).toBe(200);
      const olaylar = await dosyaOlaylari(w.kurumId);
      expect(olaylar.filter((e) => e.subject.includes('birakildi'))).toEqual([
        {
          subject: 'evt.ortak.dosya.birakildi.v1',
          dosya_id: f1,
          bagli_tur: 'duyuru_eki',
          bagli_id: id,
          hemen_sil: true,
        },
      ]);

      expect((await git(w.yonetici, 'POST', url(w.kurumId, `/${id}/yayinla`))).statusCode).toBe(
        200,
      );
      const yayinda = await git(w.yonetici, 'PATCH', url(w.kurumId, `/${id}`), { ekler: [] });
      expect(yayinda.statusCode).toBe(409);

      expect((await git(w.yonetici, 'DELETE', url(w.kurumId, `/${id}`))).statusCode).toBe(200);
      const son = await dosyaOlaylari(w.kurumId);
      expect(son.filter((e) => e.subject.includes('birakildi')).map((e) => e.dosya_id)).toEqual([
        f1,
        f2,
      ]);
      const kalan = await o.sistem`select 1 from bildirim.duyuru_ekleri where duyuru_id = ${id}`;
      expect(kalan.length).toBe(0);
    });

    it('medyada silinen dosya ekler listesinden ve ek_sayisindan duser', async () => {
      const w = await dunya();
      const f = await dosya(w.kurumId, w.yonetici.kullaniciId);
      const r = await git(w.yonetici, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'kurum',
        ekler: [{ medya_dosya_id: f, ad: 'a.pdf' }],
      });
      const id = r.json<{ id: string }>().id;
      await o.sistem`update bildirim.medya_dosya_kopyalari set durum = 'silindi' where id = ${f}`;
      const g = await git(w.yonetici, 'GET', url(w.kurumId, `/${id}`));
      expect(g.json<{ ekler: unknown[]; ek_sayisi: number }>()).toMatchObject({
        ekler: [],
        ek_sayisi: 0,
      });
    });
  });

  describe('medya olay tuketicisi', () => {
    const baglam = (kurumId: string) => ({
      kurumId,
      actor: { tur: 'servis' as const, id: 'medya' },
      correlationId: 'c',
    });

    it('hazir, islenemedi ve silindi kopyayi gunceller; eski olay ezmez; silindi kalicidir', async () => {
      const kurumId = uuidv7();
      const sahip = uuidv7();
      const id = uuidv7();
      const hazir = medyaDosyaHazirV1.create({
        ...baglam(kurumId),
        data: {
          dosya_id: id,
          sahip_kullanici_id: sahip,
          sahip_uyelik_id: uuidv7(),
          tur: 'duyuru_eki',
          mime_tipi: 'application/pdf',
          boyut_bayt: 99,
          genislik: null,
          yukseklik: null,
          sure_sn: null,
          kucuk_resim_var: false,
        },
      });
      await o.isle(kurumId, (tx) => medyaKopyasiniIsle(tx, hazir));
      const oku = () =>
        o.sistem<
          { durum: string; tur: string; boyut_bayt: string }[]
        >`select durum, tur, boyut_bayt from bildirim.medya_dosya_kopyalari where id = ${id}`;
      expect((await oku())[0]).toMatchObject({ durum: 'hazir', tur: 'duyuru_eki' });

      const silindi = medyaDosyaSilindiV1.create({
        ...baglam(kurumId),
        data: {
          dosya_id: id,
          tur: 'duyuru_eki',
          silme_nedeni: 'birakildi',
          silindi_at: new Date().toISOString(),
        },
      });
      await o.isle(kurumId, (tx) => medyaKopyasiniIsle(tx, silindi));
      expect((await oku())[0]?.durum).toBe('silindi');
      // Sonradan gelen (daha yeni kimlikli) hazir olayi silinmis kopyayi geri getirmez.
      const yeniHazir = medyaDosyaHazirV1.create({ ...baglam(kurumId), data: hazir.data });
      await o.isle(kurumId, (tx) => medyaKopyasiniIsle(tx, yeniHazir));
      expect((await oku())[0]?.durum).toBe('silindi');

      const islenemeyen = uuidv7();
      await o.isle(kurumId, (tx) =>
        medyaKopyasiniIsle(
          tx,
          medyaDosyaIslenemediV1.create({
            ...baglam(kurumId),
            data: {
              dosya_id: islenemeyen,
              sahip_kullanici_id: sahip,
              tur: 'duyuru_eki',
              hata_kodu: 'bozuk_dosya',
            },
          }),
        ),
      );
      const [s] = await o.sistem<
        { durum: string }[]
      >`select durum from bildirim.medya_dosya_kopyalari where id = ${islenemeyen}`;
      expect(s?.durum).toBe('islenemedi');
    });

    it('baska kurum baglaminda kopya/ek yazilamaz (RLS, bildirim_app)', async () => {
      const a = uuidv7();
      const b = uuidv7();
      const yaz = await hataMetni(
        withTenant(o.app, { kurumId: a }, (tx) =>
          tx.execute(sql`insert into bildirim.medya_dosya_kopyalari (id, kurum_id, sahip_kullanici_id, tur, durum, mime_tipi, boyut_bayt, kaynak_olay_id)
                         values (${uuidv7()}, ${b}, ${uuidv7()}, 'duyuru_eki', 'hazir', 'application/pdf', 1, ${uuidv7()})`),
        ),
      );
      expect(yaz).toMatch(/row-level security/);
      const yazEk = await hataMetni(
        withTenant(o.app, { kurumId: a }, (tx) =>
          tx.execute(sql`insert into bildirim.duyuru_ekleri (id, kurum_id, duyuru_id, medya_dosya_id, sira, ad)
                         values (${uuidv7()}, ${b}, ${uuidv7()}, ${uuidv7()}, 0, 'x')`),
        ),
      );
      expect(yazEk).toMatch(/row-level security/);
    });
  });

  describe('yayin oncesi alici sayisi', () => {
    const say = (k: Kimlik, govde: unknown) =>
      git(k, 'POST', url(k.kurumId, '/alici-sayisi'), govde);

    it('grup, kademe ve kurum hedefi icin yazar haric alici sayisi doner', async () => {
      const w = await dunya();
      const grupSayisi = await say(w.yonetici, { hedef_turu: 'grup', hedef_id: w.g1 });
      expect(grupSayisi.json()).toEqual({ alici_sayisi: 2, modul_acik: true });
      const rolluGrup = await say(w.yonetici, {
        hedef_turu: 'grup',
        hedef_id: w.g1,
        hedef_roller: ['ogrenci', 'ogretmen'],
      });
      expect(rolluGrup.json<{ alici_sayisi: number }>().alici_sayisi).toBe(3);
      const kademeSayisi = await say(w.yonetici, { hedef_turu: 'kademe', hedef_id: w.kd });
      expect(kademeSayisi.json<{ alici_sayisi: number }>().alici_sayisi).toBe(2);
      const kurum = await say(w.yonetici, {
        hedef_turu: 'kurum',
        hedef_roller: ['ogrenci', 'ogretmen'],
      });
      // 3 ogrenci + 1 ogretmen; yazar (yonetici) haric.
      expect(kurum.json<{ alici_sayisi: number }>().alici_sayisi).toBe(4);
    });

    it('yayindaki sayiyla ayni; ogretmen yalniz atandigi grup icin sorar; ogrenci 403; bilinmeyen hedef 404', async () => {
      const w = await dunya();
      const sayi = (await say(w.ogretmen, { hedef_turu: 'grup', hedef_id: w.g1 })).json<{
        alici_sayisi: number;
      }>().alici_sayisi;
      const r = await git(w.ogretmen, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'grup',
        hedef_id: w.g1,
      });
      const y = await git(
        w.ogretmen,
        'POST',
        url(w.kurumId, `/${r.json<{ id: string }>().id}/yayinla`),
      );
      expect(y.json<{ alici_sayisi: number }>().alici_sayisi).toBe(sayi);

      expect((await say(w.ogretmen, { hedef_turu: 'kademe', hedef_id: w.kd })).statusCode).toBe(
        403,
      );
      expect((await say(w.ogretmen, { hedef_turu: 'kurum' })).statusCode).toBe(403);
      expect((await say(w.o1, { hedef_turu: 'grup', hedef_id: w.g1 })).statusCode).toBe(403);
      expect((await say(w.yonetici, { hedef_turu: 'grup', hedef_id: uuidv7() })).statusCode).toBe(
        404,
      );
      expect((await say(w.yonetici, { hedef_turu: 'grup' })).statusCode).toBe(400);
    });

    it('baska kurumun grubu icin sayi alinamaz (404)', async () => {
      const w = await dunya();
      const b = await dunya();
      expect((await say(w.yonetici, { hedef_turu: 'grup', hedef_id: b.g1 })).statusCode).toBe(404);
    });

    it('modul kapaliysa modul_acik=false doner', async () => {
      const w = await dunya();
      await o.sistem`insert into bildirim.modul_ayari_kopyalari (kurum_id, modul_kodu, kapsam, kapsam_id, acik, son_olay_at, son_olay_id)
                     values (${w.kurumId}, 'duyuru', 'kademe', ${w.kd}, false, now(), ${uuidv7()})`;
      const r = await say(w.yonetici, { hedef_turu: 'kademe', hedef_id: w.kd });
      expect(r.json()).toEqual({ alici_sayisi: 2, modul_acik: false });
    });
  });

  describe('ic uc: POST /ic/duyuru-ekleri/yetki', () => {
    const sor = async (k: Kimlik, duyuruId: string, token: string | null, rol: string = k.rol) =>
      servis.app.inject({
        method: 'POST',
        url: '/ic/duyuru-ekleri/yetki',
        headers: token ? { authorization: `Bearer ${token}` } : {},
        payload: {
          kurum_id: k.kurumId,
          duyuru_id: duyuruId,
          kullanici_id: k.kullaniciId,
          uyelik_id: k.uyelikId,
          rol,
        },
      });

    it('yalniz servis JWT; alici, yazar ve yonetici gorur, ilgisiz uye 404', async () => {
      const w = await dunya();
      const f = await dosya(w.kurumId, w.ogretmen.kullaniciId);
      const r = await git(w.ogretmen, 'POST', url(w.kurumId), {
        baslik: 'B',
        govde: 'G',
        hedef_turu: 'grup',
        hedef_id: w.g1,
        ekler: [{ medya_dosya_id: f, ad: 'a.pdf' }],
      });
      const id = r.json<{ id: string }>().id;
      const servisJwt = await servisTokeni();

      // Taslak: yalniz yazar ve yonetici.
      expect((await sor(w.ogretmen, id, servisJwt)).statusCode).toBe(200);
      expect((await sor(w.yonetici, id, servisJwt)).statusCode).toBe(200);
      expect((await sor(w.o1, id, servisJwt)).statusCode).toBe(404);
      await git(w.ogretmen, 'POST', url(w.kurumId, `/${id}/yayinla`));
      const alici = await sor(w.o1, id, servisJwt);
      expect(alici.statusCode, alici.body).toBe(200);
      expect(alici.json()).toEqual({
        ekler: [{ medya_dosya_id: f, sira: 0, mime_tipi: 'application/pdf', boyut_bayt: 1234 }],
      });
      // Alici olmayan ogrenci ve baska kurumdaki duyuru.
      expect((await sor(w.o3, id, servisJwt)).statusCode).toBe(404);
      const b = await dunya();
      expect((await sor(b.yonetici, id, servisJwt)).statusCode).toBe(404);
      // Gecersiz rol.
      expect((await sor(w.o1, id, servisJwt, 'hayalet')).statusCode).toBe(404);
    });

    it('kullanici JWTsi, yanlis scope, yanlis hedef ve kimliksiz istek reddedilir', async () => {
      const w = await dunya();
      const id = uuidv7();
      expect((await sor(w.yonetici, id, await kullaniciTokeni(w.yonetici))).statusCode).toBe(401);
      expect((await sor(w.yonetici, id, null)).statusCode).toBe(401);
      expect(
        (await sor(w.yonetici, id, await servisTokeni({ scope: 'kvkk.veri' }))).statusCode,
      ).toBe(403);
      expect(
        (await sor(w.yonetici, id, await servisTokeni({ audience: 'medya' }))).statusCode,
      ).toBe(401);
    });
  });
});
