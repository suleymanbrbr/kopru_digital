import {
  EK_EN_FAZLA_DOSYA,
  MEDYA_GORSEL_MIME,
  MEDYA_PDF_MIME,
  MEDYA_TUR_KURALLARI,
  TESLIM_EN_FAZLA_FOTOGRAF,
} from '@kopru/contracts';

/** Ek olarak yuklenebilen MIME turleri (PDF + JPEG/PNG/WebP). HEIC/SVG medyada kabul edilmez. */
export const EK_IZINLI_MIME: readonly string[] = [...MEDYA_PDF_MIME, ...MEDYA_GORSEL_MIME];
export const EK_ACCEPT = EK_IZINLI_MIME.join(',');
export { EK_EN_FAZLA_DOSYA };

/** `odev_eki` ve `plan_eki` ayni sinirlari tasir (contracts tek kaynak). */
export const EK_EN_FAZLA_BAYT = MEDYA_TUR_KURALLARI.odev_eki.azami_boyut_bayt;

export type EkHatasi = 'tur' | 'turGorsel' | 'buyuk' | 'bos';

/** Bir ek turunun istemci on kontrol kurali (medya sozlesmesiyle ayni degerler). */
export interface EkKurali {
  izinliMime: readonly string[];
  azamiBayt: number;
  /** Hata metni: yalniz fotograf kabul edilen turlerde "yalnizca fotograf" denir. */
  yalnizGorsel: boolean;
}

/** Odev, plan ve duyuru ekleri: PDF + fotograf, 20 MB. */
export const EK_KURALI: EkKurali = {
  izinliMime: EK_IZINLI_MIME,
  azamiBayt: EK_EN_FAZLA_BAYT,
  yalnizGorsel: false,
};

/** Ogrencinin odev teslimine ekledigi fotograflar: yalniz fotograf, 10 MB, en cok 5 (contracts tek kaynak). */
export const TESLIM_FOTO_KURALI: EkKurali = {
  izinliMime: MEDYA_TUR_KURALLARI.odev_teslim_fotografi.izinli_mime,
  azamiBayt: MEDYA_TUR_KURALLARI.odev_teslim_fotografi.azami_boyut_bayt,
  yalnizGorsel: true,
};
export { TESLIM_EN_FAZLA_FOTOGRAF };

/** Yuklemeden once istemci on kontrolu; `null` = uygun. */
export function ekDosyasiniDenetle(
  dosya: Pick<File, 'type' | 'size'>,
  kural: EkKurali = EK_KURALI,
): EkHatasi | null {
  if (!kural.izinliMime.includes(dosya.type)) return kural.yalnizGorsel ? 'turGorsel' : 'tur';
  if (dosya.size <= 0) return 'bos';
  if (dosya.size > kural.azamiBayt) return 'buyuk';
  return null;
}

/** "1,2 MB" / "340 KB" (Turkce ondalik). */
export function dosyaBoyutuMetni(bayt: number): string {
  if (bayt >= 1024 * 1024) {
    return `${(bayt / (1024 * 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
  }
  return `${Math.max(1, Math.round(bayt / 1024)).toLocaleString('tr-TR')} KB`;
}

export const ekPdfMi = (mime: string) => mime === 'application/pdf';
