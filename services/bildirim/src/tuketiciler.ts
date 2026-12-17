import {
  hesapKullaniciDegistiV1,
  hesapKullaniciSilindiV1,
  hesapAtamaDegistiV1,
  hesapGrupDegistiV1,
  hesapGrupUyesiDegistiV1,
  hesapKademeDegistiV1,
  hesapKurumDegistiV1,
  hesapModulAyariDegistiV1,
  hesapUyelikDegistiV1,
} from '@kopru/contracts';
import {
  startConsumer,
  type Database,
  type Tuketici,
  type TuketiciBaglami,
} from '@kopru/service-kit';
import type { NatsConnection } from 'nats';

import { medyaKopyaOlaylari, medyaKopyasiniIsle } from './duyuru-ek.js';
import { sonradanKatilanaDagit } from './duyuru.js';
import { ESLEMELER } from './eslemeler/index.js';
import {
  atamaDegisti,
  grupDegisti,
  grupUyesiDegisti,
  kademeDegisti,
  kurumDegisti,
  modulAyariDegisti,
  uyelikDegisti,
} from './kopya.js';
import { kullaniciDegisti, kullaniciSilindi } from './kvkk.js';

export interface TuketiciBagimliliklari {
  nats: Pick<NatsConnection, 'jetstream' | 'jetstreamManager'>;
  /** `bildirim_app` baglantisi: RLS atlanamaz, `kiraci: 'olaydan'` ile kurum baglami ayarlanir. */
  db: Pick<Database, 'orm'>;
  /**
   * `bildirim_sistem` (BYPASSRLS) baglantisi: kullanici duzeyi olaylar (`hesap.kullanici.*`) kurumlar arasi
   * temizlik yaptigindan bununla ve `kiraci: 'yok'` ile islenir. Verilmezse bu tuketici baslamaz.
   */
  sistemDb?: Pick<Database, 'orm'>;
  log: TuketiciBaglami['log'];
  /** Testlerde paylasilan NATS'ta cakismamak icin tuketici adi soneki (uretimde bos). */
  sonek?: string;
  baslangic?: 'hepsi' | 'yeni';
}

/**
 * Tuketicileri baslatir: `bildirim.kopya` (hesap kopyalari) ve `bildirim.uretim` (olaydan bildirim; olay
 * eslemeleri `eslemeler/index.ts` listesinden).
 *
 * `bildirim.medya`: `medya.dosya.hazir/islenemedi/silindi` (duyuru ek dosyasi kopyasi, duyuru-ek.ts).
 * `bildirim.kullanici` (yalniz `sistemDb` verilirse): `hesap.kullanici.degisti/silindi` (KVKK, kvkk.ts).
 * Abonelik olaylari henuz tuketilmez (kurum kopyasinda abonelik alani yok; bildirim urun kapsaminda degil).
 */
export async function tuketicileriBaslat(b: TuketiciBagimliliklari): Promise<Tuketici[]> {
  const ek = b.sonek ?? '';
  const ortak = {
    nats: b.nats,
    db: b.db,
    log: b.log,
    kiraci: 'olaydan',
    ...(b.baslangic ? { baslangic: b.baslangic } : {}),
  } as const;

  const kopya = await startConsumer({
    ...ortak,
    tuketici: `bildirim.kopya${ek}`,
    olaylar: [
      hesapKurumDegistiV1,
      hesapKademeDegistiV1,
      hesapUyelikDegistiV1,
      hesapGrupDegistiV1,
      hesapGrupUyesiDegistiV1,
      hesapAtamaDegistiV1,
      hesapModulAyariDegistiV1,
    ] as const,
    isle: async (tx, olay) => {
      switch (olay.type) {
        case 'hesap.kurum.degisti':
          return kurumDegisti(tx, olay);
        case 'hesap.kademe.degisti':
          return kademeDegisti(tx, olay);
        case 'hesap.uyelik.degisti':
          return uyelikDegisti(tx, olay);
        case 'hesap.grup.degisti':
          return grupDegisti(tx, olay);
        case 'hesap.grup_uyesi.degisti':
          await grupUyesiDegisti(tx, olay);
          // Duyuru: sonradan katilan uyeye yayindaki duyurular (push'suz kutu bildirimi).
          await sonradanKatilanaDagit(tx, {
            kurumId: olay.kurumId,
            grupId: olay.data.grup_id,
            ogrenciId: olay.data.ogrenci_id,
            bitisTarihi: olay.data.bitis_tarihi,
          });
          return;
        case 'hesap.atama.degisti':
          return atamaDegisti(tx, olay);
        case 'hesap.modul_ayari.degisti':
          return modulAyariDegisti(tx, olay);
      }
    },
  });

  const eslemeler = new Map(ESLEMELER.map((e) => [e.olay.type, e]));
  const uretim = await startConsumer({
    ...ortak,
    tuketici: `bildirim.uretim${ek}`,
    olaylar: ESLEMELER.map((e) => e.olay),
    isle: async (tx, olay, baglam) => {
      const esleme = eslemeler.get((olay as { type: string }).type);
      if (!esleme) return;
      await esleme.isle(tx, olay, baglam);
    },
  });
  // Duyuru ek dosyalari: `medya.dosya.*` olaylarindan yerel dosya kopyasi (sahip, tur, durum, mime, boyut).
  const medya = await startConsumer({
    ...ortak,
    tuketici: `bildirim.medya${ek}`,
    olaylar: medyaKopyaOlaylari,
    isle: medyaKopyasiniIsle,
  });
  const tuketiciler = [kopya, uretim, medya];
  if (b.sistemDb) {
    tuketiciler.push(
      await startConsumer({
        nats: b.nats,
        db: b.sistemDb,
        log: b.log,
        kiraci: 'yok',
        ...(b.baslangic ? { baslangic: b.baslangic } : {}),
        tuketici: `bildirim.kullanici${ek}`,
        olaylar: [hesapKullaniciDegistiV1, hesapKullaniciSilindiV1] as const,
        isle: async (tx, olay) => {
          if (olay.type === 'hesap.kullanici.degisti') return kullaniciDegisti(tx, olay);
          await kullaniciSilindi(tx, olay);
        },
      }),
    );
  }
  return tuketiciler;
}
