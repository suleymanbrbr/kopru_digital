import {
  EK_EN_FAZLA_DOSYA,
  MEDYA_GORSEL_MIME,
  MEDYA_PDF_MIME,
  MEDYA_TUR_KURALLARI,
} from '@kopru/contracts';

/** Ek olarak yuklenebilen MIME turleri (PDF + JPEG/PNG/WebP): web ile ayni, contracts tek kaynak. */
export const EK_IZINLI_MIME: readonly string[] = [...MEDYA_PDF_MIME, ...MEDYA_GORSEL_MIME];
/** `odev_eki`, `plan_eki` ve `duyuru_eki` ayni boyut sinirini tasir. */
export const EK_EN_FAZLA_BAYT = MEDYA_TUR_KURALLARI.odev_eki.azami_boyut_bayt;
export { EK_EN_FAZLA_DOSYA };

export const MB = 1024 * 1024;

export type EkHatasi = 'tur' | 'buyuk' | 'bos';

export interface SecilenDosya {
  /** Kullaniciya gorunen ad (duyuruda ekle birlikte gonderilir). */
  ad: string;
  uri: string;
  mimeTipi: string;
  boyutBayt: number;
}

/** Yuklemeden once istemci on kontrolu (web `ekDosyasiniDenetle` ile ayni kurallar); `null` = uygun. */
export function ekDenetle(d: Pick<SecilenDosya, 'mimeTipi' | 'boyutBayt'>): EkHatasi | null {
  if (!EK_IZINLI_MIME.includes(d.mimeTipi)) return 'tur';
  if (d.boyutBayt <= 0) return 'bos';
  if (d.boyutBayt > EK_EN_FAZLA_BAYT) return 'buyuk';
  return null;
}
