import { requireOptionalNativeModule } from 'expo';

/**
 * Yerel belge tarayici modulu (`modules/kopru-belge-tarayici`; iOS: Vision + Core Image + VisionKit;
 * Android: ML Kit Document Scanner, yalniz `kameradanTara`, `algilamaDestekli` false).
 * Modul yoksa (jest, web, eski dev build) `null`: tum ust katmanlar elle kirpmaya duser.
 * Koordinatlar 0..1, sol ust orijinli; kose sirasi sol ust, sag ust, sag alt, sol alt.
 */
export interface BelgeYerelModulu {
  readonly algilamaDestekli: boolean;
  readonly kameraTarayiciDestekli: boolean;
  belgeAlgila(uri: string): Promise<{ koseler: number[][]; guven?: number } | null>;
  perspektifDuzelt(
    uri: string,
    koseler: number[][],
  ): Promise<{ uri: string; genislik: number; yukseklik: number } | null>;
  kameradanTara(): Promise<{ uri: string; genislik: number; yukseklik: number } | null>;
}

export const belgeYerelModulu: BelgeYerelModulu | null =
  requireOptionalNativeModule<BelgeYerelModulu>('KopruBelgeTarayici');
