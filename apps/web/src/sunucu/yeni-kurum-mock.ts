/**
 * Mock modunda kurum olusturma (onboarding) ile kimlik mock'u arasindaki kucuk devir: `hesap-mock`
 * olusturulan kurumu burada kaydeder, `kimlik/mock.ts` oturum yenilenirken uyeligi belirtece alir.
 * Mock kurum kimlikleri sabit (`kurum-*`) oldugu icin yeni kurum `kurum-kuzey` deneme verisini kullanir.
 * Route'lar ayri paketlenebildiginden durum `globalThis` uzerindedir.
 */
export const YENI_KURUM_KIMLIGI = 'kurum-kuzey';

export interface YeniKurumKaydi {
  uyelikId: string;
  kurumAd: string;
  kurumTur: 'bireysel' | 'ekip' | 'kurum';
}

const kutu = globalThis as unknown as { __kopruYeniKurumlar?: Map<string, YeniKurumKaydi> };

export function mockYeniKurumKaydet(kayit: YeniKurumKaydi): void {
  kutu.__kopruYeniKurumlar ??= new Map();
  kutu.__kopruYeniKurumlar.set(kayit.uyelikId, kayit);
}

export function mockYeniKurumBul(uyelikId: string): YeniKurumKaydi | undefined {
  return kutu.__kopruYeniKurumlar?.get(uyelikId);
}
