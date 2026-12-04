import { EK_EN_FAZLA_BAYT, EK_EN_FAZLA_DOSYA, ekDenetle } from './denetim';

describe('ekDenetle (web ekDosyasiniDenetle ile ayni kurallar)', () => {
  it('PDF ve JPEG/PNG/WebP uygundur', () => {
    for (const mimeTipi of ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) {
      expect(ekDenetle({ mimeTipi, boyutBayt: 1000 })).toBeNull();
    }
  });

  it('HEIC, SVG ve belge turleri reddedilir', () => {
    for (const mimeTipi of ['image/heic', 'image/svg+xml', 'application/msword', '']) {
      expect(ekDenetle({ mimeTipi, boyutBayt: 1000 })).toBe('tur');
    }
  });

  it('bos ve 20 MB ustu dosya reddedilir; sinirdaki kabul edilir', () => {
    expect(ekDenetle({ mimeTipi: 'application/pdf', boyutBayt: 0 })).toBe('bos');
    expect(ekDenetle({ mimeTipi: 'application/pdf', boyutBayt: EK_EN_FAZLA_BAYT + 1 })).toBe(
      'buyuk',
    );
    expect(ekDenetle({ mimeTipi: 'application/pdf', boyutBayt: EK_EN_FAZLA_BAYT })).toBeNull();
    expect(EK_EN_FAZLA_BAYT).toBe(20 * 1024 * 1024);
    expect(EK_EN_FAZLA_DOSYA).toBe(10);
  });
});
