import { KurumOlusturGirdiSema } from '@kopru/contracts';
import { describe, expect, it } from 'vitest';

import { KURUM_TURU_SECENEKLERI, kurumAdiOnerisi } from './kurum-olustur';

describe('kurum olusturma yardimcilari', () => {
  it('bireysel turlerde oneri uretir, kurumda bos doner', () => {
    expect(kurumAdiOnerisi('birebir', ' Ayşe Hoca ')).toBe('Ayşe Hoca – Özel Ders');
    expect(kurumAdiOnerisi('grup', 'Ayşe Hoca')).toBe('Ayşe Hoca – Grup Dersleri');
    expect(kurumAdiOnerisi('kocluk', 'Ayşe Hoca')).toBe('Ayşe Hoca – Koçluk');
    expect(kurumAdiOnerisi('kurum', 'Ayşe Hoca')).toBe('');
    expect(kurumAdiOnerisi('birebir', '  ')).toBe('');
  });

  it('secenekler api sozlesmesindeki kurum turlerine esler', () => {
    for (const s of KURUM_TURU_SECENEKLERI) {
      expect(KurumOlusturGirdiSema.safeParse({ ad: 'X', tur: s.tur }).success).toBe(true);
    }
    expect(KURUM_TURU_SECENEKLERI.map((s) => s.tur)).toEqual([
      'bireysel',
      'bireysel',
      'bireysel',
      'kurum',
    ]);
  });
});
