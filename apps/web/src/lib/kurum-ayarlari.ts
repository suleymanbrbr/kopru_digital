import { type KurumGuncelleGirdiSema, KurumSema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import type { z } from 'zod';

import { hexNormalle } from '@/lib/vurgu';

/** Sayfanin ihtiyac duydugu kurum alanlari (`GET/PATCH /v1/hesap/kurumlar/{id}` yanitinin alt kumesi). */
export const KurumAyarSema = KurumSema.pick({
  ad: true,
  tur: true,
  saat_dilimi: true,
  durum: true,
  ayarlar: true,
  created_at: true,
});
export type KurumAyar = z.output<typeof KurumAyarSema>;

export type KurumGuncelleGirdi = z.input<typeof KurumGuncelleGirdiSema>;

/** Formun duzenlenebilir alanlari (hepsi metin; bos renk = renk yok). */
export interface KurumFormu {
  ad: string;
  saatDilimi: string;
  vurguRengi: string;
}

export type KurumFormHatalari = Partial<Record<keyof KurumFormu, string>>;

/** Saat dilimi secenekleri; ilki varsayilandir. Etiketler `kurumAyarlari.saatDilimleri` altindadir. */
export const SAAT_DILIMLERI = [
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Amsterdam',
  'Asia/Nicosia',
  'Asia/Baku',
  'Asia/Dubai',
  'America/New_York',
] as const;

const AD_AZAMI = 200;

/** Sunucudaki kurumdan form baslangic degeri. */
export function formuKur(kurum: KurumAyar): KurumFormu {
  return {
    ad: kurum.ad,
    saatDilimi: kurum.saat_dilimi,
    vurguRengi: kurum.ayarlar.vurgu_rengi ?? '',
  };
}

/** Alan dogrulamasi; hata yoksa bos nesne doner. Metinler i18n'dendir. */
export function formHatalari(f: KurumFormu): KurumFormHatalari {
  const hatalar: KurumFormHatalari = {};
  const ad = f.ad.trim();
  if (ad.length === 0) hatalar.ad = t('kurumAyarlari.hata.adBos');
  else if (ad.length > AD_AZAMI) hatalar.ad = t('kurumAyarlari.hata.adUzun');
  if (f.saatDilimi.trim().length === 0) hatalar.saatDilimi = t('kurumAyarlari.hata.saatDilimiBos');
  if (f.vurguRengi.trim() !== '' && hexNormalle(f.vurguRengi) === null) {
    hatalar.vurguRengi = t('kurumAyarlari.hata.renkGecersiz');
  }
  return hatalar;
}

/**
 * Yalniz degisen alanlari PATCH govdesine cevirir. Bos renk, onceden renk varsa `null` (kaldir);
 * onceden de yoksa degisiklik sayilmaz. Bos nesne = degisiklik yok. Girdi once `formHatalari` ile
 * dogrulanmis olmalidir.
 */
export function degisenAlanlar(ilk: KurumFormu, f: KurumFormu): KurumGuncelleGirdi {
  const govde: KurumGuncelleGirdi = {};
  const ad = f.ad.trim();
  if (ad !== ilk.ad.trim()) govde.ad = ad;
  if (f.saatDilimi !== ilk.saatDilimi) govde.saat_dilimi = f.saatDilimi;
  const eski = hexNormalle(ilk.vurguRengi);
  const yeni = hexNormalle(f.vurguRengi);
  if (eski !== yeni) govde.vurgu_rengi = yeni;
  return govde;
}
