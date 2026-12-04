import * as DocumentPicker from 'expo-document-picker';

import { galeridenAl } from '../foto/al';
import { fotoHazirla } from '../foto/hazirla';
import type { SecilenDosya } from './denetim';

export type EkSecimSonucu =
  | { durum: 'tamam'; dosyalar: SecilenDosya[] }
  | { durum: 'iptal' }
  /** Secici acilamadi ya da bir dosya hazirlanamadi. */
  | { durum: 'hata'; ad?: string };

/**
 * Sistem dosya seciciyle PDF secer (`copyToCacheDirectory`: yukleme kuyrugu dosyayi okuyabilsin).
 * Adet siniri secicide uygulanamaz; fazlasi `useEkSecimi` icinde web ile ayni metinle reddedilir.
 */
export async function pdfSec(sinir: number): Promise<EkSecimSonucu> {
  try {
    const s = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      multiple: sinir > 1,
      copyToCacheDirectory: true,
    });
    if (s.canceled) return { durum: 'iptal' };
    return {
      durum: 'tamam',
      dosyalar: s.assets.map((a) => ({
        ad: a.name,
        uri: a.uri,
        // Secici bazen tur bildirmez; filtre PDF oldugundan varsayilan PDF'tir.
        mimeTipi: a.mimeType ?? 'application/pdf',
        boyutBayt: a.size ?? 0,
      })),
    };
  } catch {
    return { durum: 'hata' };
  }
}

/**
 * Galeriden fotograf secer. HEIC/HEIF medyada kabul edilmez: her fotograf `fotoHazirla` ile uzun
 * kenari 2000 px'e kucultulup JPEG'e cevrilir (soru fotografiyla ayni hat).
 */
export async function fotografSec(sinir: number, adOn: string): Promise<EkSecimSonucu> {
  const s = await galeridenAl(sinir);
  if (s.durum === 'iptal') return { durum: 'iptal' };
  if (s.durum !== 'tamam') return { durum: 'hata' };
  const dosyalar: SecilenDosya[] = [];
  for (const [i, f] of s.fotograflar.entries()) {
    const ad = `${adOn} ${String(i + 1)}.jpg`;
    try {
      const h = await fotoHazirla(f.uri, { genislik: f.genislik, yukseklik: f.yukseklik });
      dosyalar.push({ ad, uri: h.uri, mimeTipi: 'image/jpeg', boyutBayt: h.bayt });
    } catch {
      return { durum: 'hata', ad };
    }
  }
  return { durum: 'tamam', dosyalar };
}
