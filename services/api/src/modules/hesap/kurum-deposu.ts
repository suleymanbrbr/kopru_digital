import {
  hesapKademeDegistiV1,
  hesapKurumDegistiV1,
  hesapUyelikDegistiV1,
  kurumAyarlariSema,
  type Actor,
  type KurumSemaTipi,
  type Rol,
} from '@kopru/contracts';
import type { Tx } from '@kopru/service-kit';
import { uuidv7 } from 'uuidv7';

import { kademeler, kurumlar, subeler, uyelikler } from '../../db/schema.js';
import { denemeBaslat } from '../abonelik/index.js';
import { olayYaz, type OlayBaglami } from './olaylar.js';
import { profilAdiniDoldur } from './profil-ad.js';

export type KurumSatiri = typeof kurumlar.$inferSelect;

/** Varsayilan kademe listesi (kurum/ekip). Bireysel ogretmende kademe acilmaz. */
export const VARSAYILAN_KADEMELER = [
  ['5. Sınıf', 5],
  ['6. Sınıf', 6],
  ['7. Sınıf', 7],
  ['8. Sınıf', 8],
  ['9. Sınıf', 9],
  ['10. Sınıf', 10],
  ['11. Sınıf', 11],
  ['12. Sınıf', 12],
  ['Mezun', 13],
] as const;

export function kurumYaniti(satir: KurumSatiri): KurumSemaTipi {
  const ayarlar = kurumAyarlariSema.safeParse(satir.ayarlar);
  return {
    id: satir.id,
    ad: satir.ad,
    tur: satir.tur as KurumSemaTipi['tur'],
    kisa_ad: satir.kisa_ad,
    saat_dilimi: satir.saat_dilimi,
    durum: satir.durum as KurumSemaTipi['durum'],
    ayarlar: ayarlar.success ? ayarlar.data : {},
    surum: satir.surum,
    created_at: satir.created_at.toISOString(),
  };
}

/**
 * Kurum turune gore olusturulacak uyelik rolleri: bireysel ogretmen hem sahip hem ogretmendir.
 * `yonetici` (yalniz platformdan acilista, ADR 0012): kurum sahipsiz acilir; bireyselde kullanilmaz.
 */
export const kurucuRolleri = (
  tur: KurumSemaTipi['tur'],
  rol: 'sahip' | 'yonetici' = 'sahip',
): Rol[] => {
  if (rol === 'yonetici' && tur !== 'bireysel') return ['yonetici'];
  return tur === 'bireysel' ? ['sahip', 'ogretmen'] : ['sahip'];
};

export interface KurumKurGirdisi {
  kurumId: string;
  ad: string;
  tur: KurumSemaTipi['tur'];
  saatDilimi: string;
  /** Sahip olacak kullanici: kurumun olusturanı, uyeliklerin sahibi ve deneme abonelik sahibi. */
  sahipKullaniciId: string;
  gorunenAd: string | null;
  /** Atanan kisinin rolu (varsayilan `sahip`); `yonetici` kurumu sahipsiz acar. */
  sahipRolu?: 'sahip' | 'yonetici';
  /** Olaylarin aktoru: kendi kurumunu acan kullanici ya da kurumu acan platform yoneticisi. */
  actor: Actor;
  correlationId: string;
}

/**
 * Kurum onboarding cekirdegi (kendi kurumunu acma ve platformdan kurum acma ayni kodu kullanir): kurum, olay,
 * 14 gunluk deneme, varsayilan sube ve kademeler, kurucu uyelikleri. Cagiran `api_sistem` islemi (`withSistem`)
 * icinde cagirmali; kiraci henuz yoktur (ADR 0003).
 */
export async function kurumuKur(tx: Tx, g: KurumKurGirdisi): Promise<{ kurum: KurumSatiri }> {
  const baglam: OlayBaglami = {
    kurumId: g.kurumId,
    actor: g.actor,
    correlationId: g.correlationId,
  };
  const [kurum] = await tx
    .insert(kurumlar)
    .values({
      id: g.kurumId,
      ad: g.ad,
      tur: g.tur,
      saat_dilimi: g.saatDilimi,
      olusturan_kullanici_id: g.sahipKullaniciId,
    })
    .returning();
  if (!kurum) throw new Error('kurum oluşturulamadı');
  await olayYaz(tx, hesapKurumDegistiV1, baglam, {
    kurum_id: kurum.id,
    ad: kurum.ad,
    tur: g.tur,
    saat_dilimi: kurum.saat_dilimi,
    durum: 'aktif',
  });

  // 14 gunluk deneme (kart istemeden): ayni islemde, boylece kurumun hic abonelik kaydi olmayan an yok.
  await denemeBaslat(tx, {
    kurumId: g.kurumId,
    kurumTuru: g.tur,
    kullaniciId: g.sahipKullaniciId,
    actor: g.actor,
    correlationId: g.correlationId,
  });

  // Tek sube varsayilani
  await tx
    .insert(subeler)
    .values({ id: uuidv7(), kurum_id: g.kurumId, ad: 'Merkez', created_by: g.sahipKullaniciId });

  if (g.tur !== 'bireysel') {
    for (const [ad, seviye] of VARSAYILAN_KADEMELER) {
      const kademeId = uuidv7();
      await tx.insert(kademeler).values({
        id: kademeId,
        kurum_id: g.kurumId,
        ad,
        seviye,
        sira: seviye,
        created_by: g.sahipKullaniciId,
      });
      await olayYaz(tx, hesapKademeDegistiV1, baglam, {
        kademe_id: kademeId,
        ad,
        seviye,
        arsivlendi: false,
      });
    }
  }

  // Kurulumda girilen ad profil bossa profile de yazilir (yoksa "Adini ekle" uyarisi kalir).
  await profilAdiniDoldur(tx, g.sahipKullaniciId, g.gorunenAd);

  for (const rol of kurucuRolleri(g.tur, g.sahipRolu)) {
    const uyelikId = uuidv7();
    await tx.insert(uyelikler).values({
      id: uyelikId,
      kurum_id: g.kurumId,
      kullanici_id: g.sahipKullaniciId,
      rol,
      durum: 'aktif',
      gorunen_ad: g.gorunenAd,
      katildi_at: new Date(),
      created_by: g.sahipKullaniciId,
    });
    await olayYaz(tx, hesapUyelikDegistiV1, baglam, {
      uyelik_id: uyelikId,
      kullanici_id: g.sahipKullaniciId,
      rol,
      durum: 'aktif',
      sube_id: null,
      kademe_id: null,
    });
  }
  return { kurum };
}
