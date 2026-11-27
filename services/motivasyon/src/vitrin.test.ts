import { MotivasyonOgrenciDurumuSema, ROL_IZINLERI, ROLLER, type Rol } from '@kopru/contracts';
import type { Service } from '@kopru/service-kit';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { T0, dk, ortamKur, type Ortam } from './test/ortam.js';
import {
  dbYok,
  kullaniciTokeni,
  testServisi,
  yeniKimlik,
  yetki,
  type Kimlik,
} from './test/yardimcilar.js';

describe.skipIf(dbYok())('rozet vitrini ve yazma izinleri (kullanici JWT, motivasyon_app)', () => {
  let o: Ortam;
  let servis: Service;
  const kurumId = uuidv7();
  const baskaKurum = uuidv7();
  const ogrenci = yeniKimlik('ogrenci', kurumId);
  const digerOgrenci = yeniKimlik('ogrenci', kurumId);
  const baskaKurumOgrenci = yeniKimlik('ogrenci', baskaKurum);
  const grup = uuidv7();
  const taban = `/v1/motivasyon/kurumlar/${kurumId}`;

  const cagir = async (
    k: Kimlik,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: unknown,
  ) =>
    servis.app.inject({
      method,
      url,
      headers: yetki(await kullaniciTokeni(k)),
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const vitrinYaz = (k: Kimlik, rozet_kodlari: string[], kurum = kurumId) =>
    cagir(k, 'PUT', `/v1/motivasyon/kurumlar/${kurum}/benim/rozet-vitrini`, { rozet_kodlari });
  const benim = async (k: Kimlik) =>
    MotivasyonOgrenciDurumuSema.parse((await cagir(k, 'GET', `${taban}/benim`)).json());
  const kod = (r: { json: () => unknown }) => (r.json() as { error: { code: string } }).error.code;

  const rozetVer = async (kurum: string, ogr: string, kodlar: string[]) => {
    await o.sistem`insert into motivasyon.ogrenci_durumlari (id, kurum_id, ogrenci_id)
                   values (${uuidv7()}, ${kurum}, ${ogr}) on conflict do nothing`;
    for (const k of kodlar) {
      await o.sistem`insert into motivasyon.ogrenci_rozetleri (id, kurum_id, ogrenci_id, rozet_kodu, kaynak_olay_id)
                     values (${uuidv7()}, ${kurum}, ${ogr}, ${k}, ${uuidv7()})`;
    }
  };

  beforeAll(async () => {
    o = ortamKur();
    servis = testServisi({}, { simdi: () => dk(T0, 30) });
    await servis.app.ready();
    for (const k of [kurumId, baskaKurum]) {
      await o.sistem`insert into motivasyon.kurum_kopyalari (kurum_id, tur, durum, saat_dilimi, son_olay_at, son_olay_id)
                     values (${k}, 'kurum', 'aktif', 'Europe/Istanbul', now(), ${uuidv7()})`;
    }
    await o.sistem`insert into motivasyon.grup_kopyalari (grup_id, kurum_id, tur, durum, son_olay_at, son_olay_id)
                   values (${grup}, ${kurumId}, 'grup', 'aktif', now(), ${uuidv7()})`;
    await rozetVer(kurumId, ogrenci.uyelikId, [
      'odev_bronz',
      'seri_bronz',
      'merak_soru_bronz',
      'odak_bronz',
    ]);
    await rozetVer(kurumId, digerOgrenci.uyelikId, ['odev_gumus']);
    await rozetVer(baskaKurum, baskaKurumOgrenci.uyelikId, ['odev_bronz']);
  });
  afterAll(async () => {
    await servis.stop();
    await o.kapat();
  });

  it('vitrin baslangicta bos; kazanilmis rozetler sirayla secilir ve `benim` yanitinda gelir', async () => {
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual([]);
    const r = await vitrinYaz(ogrenci, ['seri_bronz', 'odev_bronz']);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ vitrin: ['seri_bronz', 'odev_bronz'] });
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual(['seri_bronz', 'odev_bronz']);
  });

  it('en cok 3 rozet; 4 rozet ve tekrar eden kod 400; kazanilmamis 422; yazma idempotent ve bosaltir', async () => {
    const dolu = await vitrinYaz(ogrenci, ['odev_bronz', 'seri_bronz', 'merak_soru_bronz']);
    expect(dolu.statusCode).toBe(200);
    expect(
      (await vitrinYaz(ogrenci, ['odev_bronz', 'seri_bronz', 'merak_soru_bronz'])).statusCode,
    ).toBe(200);
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual([
      'odev_bronz',
      'seri_bronz',
      'merak_soru_bronz',
    ]);
    const dort = await vitrinYaz(ogrenci, [
      'odev_bronz',
      'seri_bronz',
      'merak_soru_bronz',
      'odak_bronz',
    ]);
    expect(dort.statusCode).toBe(400);
    const tekrar = await vitrinYaz(ogrenci, ['odev_bronz', 'odev_bronz']);
    expect(tekrar.statusCode).toBe(400);
    const kazanilmamis = await vitrinYaz(ogrenci, ['odev_bronz', 'odev_altin']);
    expect(kazanilmamis.statusCode).toBe(422);
    expect(kod(kazanilmamis)).toBe('rozet_kazanilmamis');
    // Basarisiz istek mevcut vitrini bozmaz.
    expect((await benim(ogrenci)).rozetler.vitrin).toHaveLength(3);
    // Baskasinin rozeti (digerOgrenci'nin odev_gumus'u) bu ogrenciye ait degil.
    expect(kod(await vitrinYaz(ogrenci, ['odev_gumus']))).toBe('rozet_kazanilmamis');
    const bos = await vitrinYaz(ogrenci, []);
    expect(bos.json()).toEqual({ vitrin: [] });
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual([]);
  });

  it('vitrin ogrenciye ozeldir: digerinin vitrini degismez; ogretmen/yonetici ozetinde gorunur', async () => {
    await vitrinYaz(ogrenci, ['merak_soru_bronz']);
    await vitrinYaz(digerOgrenci, ['odev_gumus']);
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual(['merak_soru_bronz']);
    expect((await benim(digerOgrenci)).rozetler.vitrin).toEqual(['odev_gumus']);
    const yonetici = yeniKimlik('yonetici', kurumId);
    const ozet = await cagir(yonetici, 'GET', `${taban}/ogrenciler/${ogrenci.uyelikId}/ozet`);
    expect(MotivasyonOgrenciDurumuSema.parse(ozet.json()).rozetler.vitrin).toEqual([
      'merak_soru_bronz',
    ]);
  });

  it('baska kurumun yolu 403; baska kurum ogrencisinin rozeti bu kurumda secilemez', async () => {
    expect((await vitrinYaz(ogrenci, ['odev_bronz'], baskaKurum)).statusCode).toBe(403);
    expect((await vitrinYaz(baskaKurumOgrenci, ['odev_bronz'])).statusCode).toBe(403);
    expect((await vitrinYaz(baskaKurumOgrenci, ['odev_bronz'], baskaKurum)).statusCode).toBe(200);
    // Kurum A ogrencisinin vitrini B'nin yazmasindan etkilenmez.
    expect((await benim(ogrenci)).rozetler.vitrin).toEqual(['merak_soru_bronz']);
  });

  it('modul kapaliysa vitrin yazma 403 modul_kapali', async () => {
    await o.sistem`insert into motivasyon.modul_ayari_kopyalari (kurum_id, modul_kodu, kapsam, kapsam_id, acik, son_olay_at, son_olay_id)
                   values (${kurumId}, 'oyunlastirma', 'kurum', ${kurumId}, false, now(), ${uuidv7()})`;
    try {
      const r = await vitrinYaz(ogrenci, ['odev_bronz']);
      expect(r.statusCode).toBe(403);
      expect(kod(r)).toBe('modul_kapali');
    } finally {
      await o.sistem`delete from motivasyon.modul_ayari_kopyalari where kurum_id = ${kurumId}`;
    }
  });

  // --- Yazma izinleri (izin sozlugu 13): onceki rol + kapsam kararinin ayni sonucu verdigi kanit ---
  it('sozluk: yazma izinleri tam olarak onceki rol kararini yansitir', () => {
    const var_ = (
      rol: Rol,
      izin: 'oyunlastirma.yaz' | 'oyunlastirma.yildiz.ver' | 'oyunlastirma.seri.duraklat',
    ) => ROL_IZINLERI[rol][izin] !== undefined;
    for (const rol of ROLLER) {
      expect(var_(rol, 'oyunlastirma.yaz'), `${rol} yaz`).toBe(rol === 'ogrenci');
      const personel = rol === 'ogretmen' || rol === 'yonetici' || rol === 'sahip';
      expect(var_(rol, 'oyunlastirma.yildiz.ver'), `${rol} yildiz`).toBe(personel);
      expect(var_(rol, 'oyunlastirma.seri.duraklat'), `${rol} duraklat`).toBe(personel);
    }
  });

  it('ogrenci yazma uclari: ogrenci disi her rol 403 izin_yok', async () => {
    const uclar: [string, string, unknown][] = [
      [
        'POST',
        `${taban}/odak-oturumlari`,
        { istemci_id: uuidv7(), baslangic_at: new Date(T0).toISOString(), mod: '25_5' },
      ],
      ['POST', `${taban}/karakter`, { tur_kodu: 'sedir', ad: 'Mese' }],
      ['PATCH', `${taban}/karakter/ad`, { ad: 'Yeni' }],
      ['PUT', `${taban}/karakter/kusanimlar/sapka`, { kozmetik_kodu: 'sapka_kasket' }],
      ['DELETE', `${taban}/karakter/kusanimlar/sapka`, undefined],
      ['PUT', `${taban}/benim/rozet-vitrini`, { rozet_kodlari: [] }],
    ];
    for (const rol of ['sahip', 'yonetici', 'ogretmen', 'veli'] as const) {
      const k = yeniKimlik(rol, kurumId);
      for (const [m, url, govde] of uclar) {
        const r = await cagir(k, m as 'POST', url, govde);
        expect(r.statusCode, `${rol} ${m} ${url}`).toBe(403);
        expect(kod(r)).toBe('izin_yok');
      }
    }
  });

  it('yildiz ve duraklatma uclari: ogrenci ve veli 403 izin_yok; ogretmen/yonetici/sahip izne sahip', async () => {
    const duraklatma = `${taban}/gruplar/${grup}/seri-duraklatmalari`;
    for (const rol of ['ogrenci', 'veli'] as const) {
      const k = yeniKimlik(rol, kurumId);
      const sonuclar = [
        await cagir(k, 'POST', `${taban}/haftanin-yildizlari`, {
          ogrenci_id: ogrenci.uyelikId,
          grup_id: grup,
        }),
        await cagir(k, 'GET', `${taban}/haftanin-yildizlari/verdiklerim`),
        await cagir(k, 'GET', duraklatma),
        await cagir(k, 'POST', duraklatma, {
          baslangic_gun: '2026-11-12',
          bitis_gun: '2026-11-13',
        }),
        await cagir(k, 'DELETE', `${duraklatma}/${uuidv7()}`),
      ];
      for (const r of sonuclar) {
        expect(r.statusCode, `${rol} ${r.body}`).toBe(403);
        expect(kod(r)).toBe('izin_yok');
      }
    }
    const yonetici = yeniKimlik('yonetici', kurumId);
    const sahip = yeniKimlik('sahip', kurumId);
    for (const k of [yonetici, sahip]) {
      expect((await cagir(k, 'GET', `${taban}/haftanin-yildizlari/verdiklerim`)).statusCode).toBe(
        200,
      );
      expect((await cagir(k, 'GET', duraklatma)).statusCode).toBe(200);
    }
  });
});
