import { mockDurumAnahtari } from './mock-durum';

/**
 * Yalniz olcum icin yogun veri senaryosu: `mock_durum` cerezi `yogun` ile baslarsa (ornegin `yogun1`)
 * hesap ve ders mock'lari ayri bir depo kurar: sinif grubunda 30 ogrenci, bir haftada 200 ders. Varsayilan
 * mock verisi degismez; cerezsiz istekler eski depoyu gorur. Bkz. `docs/gelistirme.md` (Performans olcumleri).
 */
export const YOGUN_ONEK = 'yogun';

/** Gecerli istek yogun senaryoda mi? */
export const yogunMu = (): boolean => mockDurumAnahtari().startsWith(YOGUN_ONEK);

/** Yogun senaryoda depo anahtarina eklenen onek (yoksa bos). */
export const yogunDepoOnegi = (): string => (yogunMu() ? `${YOGUN_ONEK}|` : '');

export const YOGUN_OGRENCI_SAYISI = 30;
export const YOGUN_HAFTALIK_DERS = 200;
