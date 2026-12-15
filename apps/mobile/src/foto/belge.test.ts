const yerel = {
  algilamaDestekli: true,
  kameraTarayiciDestekli: false,
  belgeAlgila: jest.fn<Promise<unknown>, [string]>(),
  perspektifDuzelt: jest.fn<Promise<unknown>, [string, number[][]]>(),
  kameradanTara: jest.fn<Promise<unknown>, []>(),
};
let mockModul: typeof yerel | null = yerel;

jest.mock('./belgeModulu', () => ({
  get belgeYerelModulu() {
    return mockModul;
  },
}));
const mockFotoHazirla = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('./hazirla', () => ({ fotoHazirla: (...a: unknown[]) => mockFotoHazirla(...a) }));

import {
  belgeAlgila,
  belgeAlgilamaVar,
  belgeHazirla,
  belgeKamerasindanTara,
  belgeKamerasiVar,
} from './belge';
import type { Dortgen } from './dortgen';

const sayfa: Dortgen = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.12 },
  { x: 0.88, y: 0.9 },
  { x: 0.12, y: 0.85 },
];
const kaynak = { genislik: 3000, yukseklik: 4000 };
const hazir = {
  uri: 'file:///hazir.jpg',
  genislik: 1500,
  yukseklik: 2000,
  bayt: 300000,
  kalite: 0.7,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockModul = yerel;
  yerel.algilamaDestekli = true;
  yerel.kameraTarayiciDestekli = false;
  mockFotoHazirla.mockResolvedValue(hazir);
});

describe('destek bayraklari', () => {
  it('mockModul yoksa hicbiri yok (jest, web, eski dev build)', () => {
    mockModul = null;
    expect(belgeAlgilamaVar()).toBe(false);
    expect(belgeKamerasiVar()).toBe(false);
  });

  it('sabitleri okur', () => {
    expect(belgeAlgilamaVar()).toBe(true);
    expect(belgeKamerasiVar()).toBe(false);
    yerel.kameraTarayiciDestekli = true;
    expect(belgeKamerasiVar()).toBe(true);
  });
});

describe('belgeAlgila', () => {
  it('gecerli sonucu dortgen olarak dondurur', async () => {
    yerel.belgeAlgila.mockResolvedValue({ koseler: sayfa.map((p) => [p.x, p.y]), guven: 0.9 });
    expect(await belgeAlgila('file:///a.jpg')).toEqual(sayfa);
  });

  it('algilanamadi (null), gecersiz sonuc ve yerel hata icin null; firlatmaz', async () => {
    yerel.belgeAlgila.mockResolvedValue(null);
    expect(await belgeAlgila('file:///a.jpg')).toBeNull();
    yerel.belgeAlgila.mockResolvedValue({ koseler: [[0, 0]] });
    expect(await belgeAlgila('file:///a.jpg')).toBeNull();
    yerel.belgeAlgila.mockRejectedValue(new Error('vision'));
    expect(await belgeAlgila('file:///a.jpg')).toBeNull();
  });

  it('algilama desteklenmiyorsa yerel modulu hic cagirmaz', async () => {
    yerel.algilamaDestekli = false;
    expect(await belgeAlgila('file:///a.jpg')).toBeNull();
    expect(yerel.belgeAlgila).not.toHaveBeenCalled();
  });
});

describe('Android profili (ML Kit: yalniz tarayici, kose onerisi yok)', () => {
  beforeEach(() => {
    yerel.algilamaDestekli = false;
    yerel.kameraTarayiciDestekli = true;
  });

  it('yetenek bayraklari: algilama yok, tarayici var', () => {
    expect(belgeAlgilamaVar()).toBe(false);
    expect(belgeKamerasiVar()).toBe(true);
  });

  it('galeri fotografinda kose onerisi istemez (null, yerel modul cagrilmaz)', async () => {
    expect(await belgeAlgila('file:///galeri.jpg')).toBeNull();
    expect(yerel.belgeAlgila).not.toHaveBeenCalled();
  });

  it('perspektif duzeltmeyi atlayip dogrudan elle kirpmaya duser', async () => {
    await belgeHazirla('file:///galeri.jpg', kaynak, sayfa, 0);
    expect(yerel.perspektifDuzelt).not.toHaveBeenCalled();
    expect(mockFotoHazirla).toHaveBeenCalledWith('file:///galeri.jpg', kaynak, {
      dondur: 0,
      kirp: expect.anything() as unknown,
    });
  });

  it('tarayici sonucunu aynen dondurur; iptalde null', async () => {
    const sonuc = { uri: 'file:///tarama.jpg', genislik: 1800, yukseklik: 2400 };
    yerel.kameradanTara.mockResolvedValueOnce(sonuc);
    expect(await belgeKamerasindanTara()).toEqual(sonuc);
    yerel.kameradanTara.mockResolvedValueOnce(null);
    expect(await belgeKamerasindanTara()).toBeNull();
  });

  it('tarayici desteklenmiyorsa (Play Hizmetleri yok) firlatir', async () => {
    yerel.kameraTarayiciDestekli = false;
    await expect(belgeKamerasindanTara()).rejects.toThrow('belge_kamerasi_yok');
    expect(yerel.kameradanTara).not.toHaveBeenCalled();
  });
});

describe('belgeHazirla', () => {
  it('perspektifi duzeltir ve sonucu hazirlama hattina verir (dondurme dahil)', async () => {
    yerel.perspektifDuzelt.mockResolvedValue({
      uri: 'file:///duz.jpg',
      genislik: 2200,
      yukseklik: 3000,
    });
    const s = await belgeHazirla('file:///a.jpg', kaynak, sayfa, 0);
    expect(yerel.perspektifDuzelt).toHaveBeenCalledWith(
      'file:///a.jpg',
      sayfa.map((p) => [p.x, p.y]),
    );
    expect(mockFotoHazirla).toHaveBeenCalledWith(
      'file:///duz.jpg',
      { genislik: 2200, yukseklik: 3000 },
      { dondur: 0 },
    );
    expect(s).toBe(hazir);
  });

  it('dondurulmus gorunumdeki dortgeni ham goruntuye geri cevirir', async () => {
    yerel.perspektifDuzelt.mockResolvedValue({
      uri: 'file:///duz.jpg',
      genislik: 10,
      yukseklik: 20,
    });
    await belgeHazirla('file:///a.jpg', kaynak, sayfa, 90);
    const koseler = yerel.perspektifDuzelt.mock.calls[0]?.[1] ?? [];
    // 90 derece gorunumdeki (x,y) -> ham (y, 1-x). Gorunum sol ust (0.1,0.1) ham (0.1, 0.9) olur;
    // siralamadan sonra ham sol ust ilk kosedir.
    const hamlar = new Set(koseler.map((k) => `${k[0]?.toFixed(2)},${k[1]?.toFixed(2)}`));
    expect(hamlar.has('0.10,0.90')).toBe(true);
    expect(hamlar.has('0.12,0.10')).toBe(true);
    expect(mockFotoHazirla).toHaveBeenCalledWith('file:///duz.jpg', expect.anything(), {
      dondur: 90,
    });
  });

  it('duzeltme hata verirse sinir kutusuyla elle kirpmaya duser', async () => {
    yerel.perspektifDuzelt.mockRejectedValue(new Error('ci'));
    const s = await belgeHazirla('file:///a.jpg', kaynak, sayfa, 0);
    expect(mockFotoHazirla).toHaveBeenCalledTimes(1);
    const [uri, boyut, secenek] = mockFotoHazirla.mock.calls[0] as [
      string,
      unknown,
      { dondur: number; kirp: { x: number; g: number } },
    ];
    expect(uri).toBe('file:///a.jpg');
    expect(boyut).toBe(kaynak);
    expect(secenek.dondur).toBe(0);
    expect(secenek.kirp.x).toBeCloseTo(0.1);
    expect(secenek.kirp.g).toBeCloseTo(0.8);
    expect(s).toBe(hazir);
  });

  it('mockModul yoksa ya da bos sonuc donerse de elle kirpmaya duser', async () => {
    yerel.perspektifDuzelt.mockResolvedValue(null);
    await belgeHazirla('file:///a.jpg', kaynak, sayfa, 180);
    expect(mockFotoHazirla).toHaveBeenCalledWith('file:///a.jpg', kaynak, {
      dondur: 180,
      kirp: expect.objectContaining({ g: expect.any(Number) as number }) as unknown,
    });
    mockFotoHazirla.mockClear();
    mockModul = null;
    await belgeHazirla('file:///a.jpg', kaynak, sayfa, 0);
    expect(mockFotoHazirla).toHaveBeenCalledWith('file:///a.jpg', kaynak, {
      dondur: 0,
      kirp: expect.anything() as unknown,
    });
  });
});
