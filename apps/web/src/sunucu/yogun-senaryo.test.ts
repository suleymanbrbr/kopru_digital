import { afterEach, describe, expect, it } from 'vitest';

import { dersMock, dersMockSifirla } from './ders-mock';
import { hesapMockSifirla, mockKurumVerisi } from './hesap-mock';
import { mockDurumAnahtariAyarla } from './mock-durum';
import { mockSimdi } from './mock-zaman';
import { YOGUN_HAFTALIK_DERS, YOGUN_OGRENCI_SAYISI } from './yogun-senaryo';

const KURUM = 'kurum-mavi';
const GUN_MS = 86_400_000;
const UTC3_MS = 3 * 3_600_000;

afterEach(() => {
  mockDurumAnahtariAyarla(undefined);
  dersMockSifirla();
  hesapMockSifirla();
});

/** Istanbul haftasi (Pazartesi 00:00 - sonraki Pazartesi 00:00) icin UTC sorgu araligi; `kayma` hafta. */
function hafta(kayma: number) {
  const yerel = new Date(mockSimdi() + UTC3_MS);
  const gun = (yerel.getUTCDay() + 6) % 7;
  const pazartesi = Date.UTC(yerel.getUTCFullYear(), yerel.getUTCMonth(), yerel.getUTCDate() - gun);
  const bas = pazartesi - UTC3_MS + kayma * 7 * GUN_MS;
  return {
    baslangic: new Date(bas).toISOString(),
    bitis: new Date(bas + 7 * GUN_MS).toISOString(),
  };
}

function haftaDersleri(kayma: number): number {
  const { baslangic, bitis } = hafta(kayma);
  const yanit = dersMock({
    yontem: 'GET',
    yol: `kurumlar/${KURUM}/dersler`,
    sorgu: new URLSearchParams({ baslangic, bitis, limit: '500' }),
    govde: undefined,
    basliklar: {},
  });
  return (yanit.govde as { dersler: unknown[] }).dersler.length;
}

describe('yogun olcum senaryosu', () => {
  it('varsayilan veri degismez: sinifta 6 ogrenci, haftada az ders', () => {
    const sinif = mockKurumVerisi(KURUM).gruplar.find((g) => g.tur === 'sinif');
    expect(mockKurumVerisi(KURUM).grupUyeleri[sinif?.id ?? '']).toHaveLength(6);
    expect(haftaDersleri(0)).toBeLessThan(20);
  });

  it('mock_durum=yogun1: sinif 30 ogrenci, onceki/bu/sonraki hafta 200 ders', () => {
    mockDurumAnahtariAyarla('yogun1');
    const v = mockKurumVerisi(KURUM);
    const sinif = v.gruplar.find((g) => g.tur === 'sinif');
    expect(v.grupUyeleri[sinif?.id ?? '']).toHaveLength(YOGUN_OGRENCI_SAYISI);
    for (const kayma of [-1, 0, 1]) expect(haftaDersleri(kayma)).toBe(YOGUN_HAFTALIK_DERS);
    expect(haftaDersleri(2)).toBe(0);
  });

  it('yogun ve varsayilan depolar birbirini etkilemez', () => {
    mockDurumAnahtariAyarla('yogun1');
    expect(haftaDersleri(0)).toBe(YOGUN_HAFTALIK_DERS);
    mockDurumAnahtariAyarla(undefined);
    expect(haftaDersleri(0)).toBeLessThan(20);
  });
});
