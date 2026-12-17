import type { NextRequest, NextResponse } from 'next/server';

import { hesapMock } from './hesap-mock';
import { raporMock } from './rapor-mock';
import { servisVekili, yolIzinliMi as ortakYolIzinliMi, type VekilTanimi } from './vekil';

/**
 * `/api/hesap/<yol>` -> `api` servisinin `/v1/hesap/<yol>` ucu (kiraci uc noktalari icin ince gecit).
 * Kurum temel bilgileri (`GET`/`PATCH /kurumlar/{id}`) de bu gecitten gecer; yazma yetkisi api'de
 * `kurum.ayar.yaz` iznidir (yalniz sahip/yonetici).
 */
export const HESAP_IZINLI_YOLLAR: readonly RegExp[] = [
  // Kurum olusturma (onboarding): `POST /kurumlar`
  /^kurumlar$/,
  // Kurum temel bilgileri: okuma ve yonetim sayfasindan guncelleme
  /^kurumlar\/[^/]+$/,
  /^kurumlar\/[^/]+\/(gruplar|kademeler|davetler|uyelikler|atamalar)(\/|$)/,
  // Ogrenci profili ve yasam dongusu: profil, arsivle, arsivden-cikar
  /^kurumlar\/[^/]+\/ogrenciler\/[^/]+\/(profil|arsivle|arsivden-cikar)$/,
  // Duyuru ek dosyalarinin okuma adresleri (yetki bildirim servisinden sorulur)
  /^kurumlar\/[^/]+\/duyurular\/[^/]+\/ek-adresleri$/,
  /^davetler\/(kabul|onizle)$/,
  // Yonetici paneli (rapor) ve modul ayarlari
  /^kurumlar\/[^/]+\/(rapor\/(ozet|ogrenciler)|modul-ayarlari)$/,
  /^bransler$/,
  /^oturumlar(\/|$)/,
  // KVKK: hesap silme talebi (+ OTP kodu) ve kisisel veri disa aktarma
  // Profil: kendi gorunen adini girme/degistirme
  /^ben$/,
  /^ben\/(silme-talebi(\/kod-gonder)?|verilerim|eposta)$/,
  /^sinif-kodu\/(katil|istekler)(\/|$)/,
];
export function yolIzinliMi(parcalar: readonly string[], yontem = 'GET'): boolean {
  return ortakYolIzinliMi(parcalar, HESAP_IZINLI_YOLLAR, yontem);
}

const tanim: VekilTanimi = {
  servis: 'hesap',
  izinli: HESAP_IZINLI_YOLLAR,
  mock: (istek) => raporMock('hesap', istek) ?? hesapMock(istek),
};

export function hesapVekili(
  request: NextRequest,
  parcalar: readonly string[],
): Promise<NextResponse> {
  return servisVekili(tanim, request, parcalar);
}
