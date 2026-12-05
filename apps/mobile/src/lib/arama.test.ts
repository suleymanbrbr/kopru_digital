import { adaGoreSuz } from './arama';

const L = [{ ad: 'Mert Aydın' }, { ad: 'İlayda Işık' }, { ad: 'Zeynep Demir' }, { ad: '' }];

describe('adaGoreSuz', () => {
  it('bos arama listeyi aynen dondurur', () => {
    expect(adaGoreSuz(L, '')).toEqual(L);
    expect(adaGoreSuz(L, '   ')).toEqual(L);
  });

  it('Turkce buyuk/kucuk harf duyarsiz: "I" -> "ı", "İ" -> "i"', () => {
    expect(adaGoreSuz(L, 'AYDIN').map((o) => o.ad)).toEqual(['Mert Aydın']);
    expect(adaGoreSuz(L, 'ilayda').map((o) => o.ad)).toEqual(['İlayda Işık']);
    expect(adaGoreSuz(L, 'IŞIK').map((o) => o.ad)).toEqual(['İlayda Işık']);
    // ASCII "i" ile "ı" eslesmez.
    expect(adaGoreSuz(L, 'aydin')).toEqual([]);
  });

  it('ad icinde herhangi bir yerde eslesir ve kenar bosluklari yok sayilir', () => {
    expect(adaGoreSuz(L, ' demir ').map((o) => o.ad)).toEqual(['Zeynep Demir']);
    expect(adaGoreSuz(L, 'ey').map((o) => o.ad)).toEqual(['Zeynep Demir']);
  });

  it('herZaman dogru donen oge (secili) suzmede de kalir', () => {
    const s = adaGoreSuz(L, 'zeynep', (o) => o.ad === 'Mert Aydın');
    expect(s.map((o) => o.ad)).toEqual(['Mert Aydın', 'Zeynep Demir']);
  });
});
