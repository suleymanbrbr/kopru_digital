import { belgeYerelModulu } from './belgeModulu';
import {
  algilamaSonucunuIsle,
  dortgenDondur,
  dortgenGecerli,
  dortgenSinirKutusu,
  type Dortgen,
} from './dortgen';
import type { Boyut } from './geometri';
import { fotoHazirla, type HazirFoto } from './hazirla';

/** Cihazda otomatik sayfa algilama var mi (iOS: Vision). Yoksa arayuz hic denemez. */
export function belgeAlgilamaVar(): boolean {
  return belgeYerelModulu?.algilamaDestekli === true;
}

/**
 * "Sayfayi tara" belge tarayicisi var mi: iOS'ta VisionKit (yalniz gercek cihaz), Android'de ML Kit
 * Document Scanner (Google Play Hizmetleri varsa). Android'de `belgeAlgilamaVar()` yine false'tur:
 * galeri fotografinda kose onerisi yoktur, dogrudan elle kirpma acilir.
 */
export function belgeKamerasiVar(): boolean {
  return belgeYerelModulu?.kameraTarayiciDestekli === true;
}

/**
 * Fotografta sayfa dortgenini arar. Modul yoksa, hata verirse ya da sonuc gecersizse (cok kucuk,
 * konveks degil) `null`: cagiran elle kirpmaya duser. Asla firlatmaz.
 */
export async function belgeAlgila(uri: string): Promise<Dortgen | null> {
  if (!belgeAlgilamaVar() || !belgeYerelModulu) return null;
  try {
    return algilamaSonucunuIsle(await belgeYerelModulu.belgeAlgila(uri));
  } catch {
    return null;
  }
}

export interface TaranmisFoto {
  uri: string;
  genislik: number;
  yukseklik: number;
}

/** Belge tarayicisi (VisionKit / ML Kit): duzeltilmis ilk sayfa; iptalde `null`. Hata firlatir (cagiran yakalar). */
export async function belgeKamerasindanTara(): Promise<TaranmisFoto | null> {
  if (!belgeKamerasiVar() || !belgeYerelModulu) throw new Error('belge_kamerasi_yok');
  return belgeYerelModulu.kameradanTara();
}

/**
 * Dortgene gore perspektifi duzeltir; sonucu `fotoHazirla` hattina (2000 px, JPEG, 250-400 KB hedefi)
 * verir.
 *
 * `dortgen` kullanicinin gordugu (DONDURULMUS) goruntunun koordinatindadir; yerel modul ham goruntude
 * calistigi icin once `-derece` kadar geri dondurulur, duzeltilen sayfa sonra `derece` kadar dondurulur.
 * Duzeltme herhangi bir nedenle olmazsa (modul yok/hata/gecersiz) dortgenin sinir kutusuyla elle
 * kirpmaya duser: kullanici yine bir fotograf alir.
 */
export async function belgeHazirla(
  uri: string,
  kaynak: Boyut,
  dortgen: Dortgen,
  derece: number,
): Promise<HazirFoto> {
  const modul = belgeYerelModulu;
  if (modul && belgeAlgilamaVar() && dortgenGecerli(dortgen)) {
    try {
      const ham = dortgenDondur(dortgen, 360 - (derece % 360));
      const d = await modul.perspektifDuzelt(
        uri,
        ham.map((p) => [p.x, p.y]),
      );
      if (d && d.genislik > 0 && d.yukseklik > 0) {
        return await fotoHazirla(
          d.uri,
          { genislik: d.genislik, yukseklik: d.yukseklik },
          { dondur: derece },
        );
      }
    } catch {
      // Asagidaki elle kirpma geri dususu.
    }
  }
  return fotoHazirla(uri, kaynak, { dondur: derece, kirp: dortgenSinirKutusu(dortgen) });
}
