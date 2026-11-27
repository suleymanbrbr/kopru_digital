/**
 * Mock modunda duyuru ekleri: `bildirim` mock'u (taslaga baglanan ekler) ve `hesap` mock'u (okuma adresleri)
 * ayni bellek deposunu paylasir (ayri dosya: iki mock birbirini ice aktarmasin). Gercekte ek listesi bildirim
 * servisinde, okuma adresi `api` vekilindedir.
 */
export interface MockDuyuruEki {
  medya_dosya_id: string;
  sira: number;
  ad: string;
  mime_tipi: string;
  boyut_bayt: number;
}

const genel = globalThis as { __kopruDuyuruEkMock?: Map<string, MockDuyuruEki[]> };
export const duyuruEkDeposu = (genel.__kopruDuyuruEkMock ??= new Map<string, MockDuyuruEki[]>());

/** Istek govdesindeki `ekler` ([{medya_dosya_id, ad}]) dizisini mock ek listesine cevirir. */
export function ekleriCoz(ham: unknown): MockDuyuruEki[] | null {
  if (!Array.isArray(ham)) return null;
  const sonuc: MockDuyuruEki[] = [];
  for (const [sira, e] of ham.entries()) {
    if (typeof e !== 'object' || e === null) return null;
    const { medya_dosya_id: id, ad } = e as Record<string, unknown>;
    if (typeof id !== 'string' || typeof ad !== 'string' || ad.trim() === '') return null;
    sonuc.push({
      medya_dosya_id: id,
      sira,
      ad: ad.trim(),
      mime_tipi: 'application/pdf',
      boyut_bayt: 245_760,
    });
  }
  return sonuc;
}
