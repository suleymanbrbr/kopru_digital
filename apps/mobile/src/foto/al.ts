import * as ImagePicker from 'expo-image-picker';

import { belgeKamerasindanTara } from './belge';

export interface AlinanFoto {
  uri: string;
  genislik: number;
  yukseklik: number;
  /** Belge kamerasi (VisionKit) sayfayi zaten kesip duzeltti: otomatik algilama denenmez. */
  taranmis?: boolean;
}

export type AlmaSonucu =
  | { durum: 'tamam'; fotograflar: AlinanFoto[] }
  | { durum: 'iptal' }
  /** Kamera izni reddedildi (galeri secicisi izin istemez). */
  | { durum: 'izin' }
  /** Cihazda kamera yok (simulator) ya da acilamadi. */
  | { durum: 'yok' };

const cevir = (a: ImagePicker.ImagePickerAsset): AlinanFoto => ({
  uri: a.uri,
  genislik: a.width,
  yukseklik: a.height,
});

/** Sistem kamerasiyla tek fotograf ceker (tam cozunurluk; kirpma/kuculme `fotoHazirla`da). */
export async function kameradanAl(): Promise<AlmaSonucu> {
  try {
    const izin = await ImagePicker.requestCameraPermissionsAsync();
    if (!izin.granted) return { durum: 'izin' };
    const s = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    return s.canceled ? { durum: 'iptal' } : { durum: 'tamam', fotograflar: s.assets.map(cevir) };
  } catch {
    return { durum: 'yok' };
  }
}

/** Galeriden en cok `sinir` fotograf secer (iOS PHPicker: izin penceresi gerekmez). */
export async function galeridenAl(sinir: number): Promise<AlmaSonucu> {
  try {
    const s = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: sinir > 1,
      selectionLimit: Math.max(1, sinir),
      quality: 1,
      exif: false,
    });
    return s.canceled ? { durum: 'iptal' } : { durum: 'tamam', fotograflar: s.assets.map(cevir) };
  } catch {
    return { durum: 'yok' };
  }
}

/**
 * Belge tarayicisiyla (iOS: VisionKit gercek cihaz; Android: ML Kit) sayfayi tarar: kenarlar ve perspektif
 * kamerada duzeltilir. Desteklenmiyorsa ya da acilamazsa `yok` (arayuz sistem kamerasina yonlendirir).
 */
export async function belgeKamerasindanAl(): Promise<AlmaSonucu> {
  try {
    const s = await belgeKamerasindanTara();
    return s
      ? {
          durum: 'tamam',
          fotograflar: [
            { uri: s.uri, genislik: s.genislik, yukseklik: s.yukseklik, taranmis: true },
          ],
        }
      : { durum: 'iptal' };
  } catch {
    return { durum: 'yok' };
  }
}
