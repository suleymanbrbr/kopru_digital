import {
  ALGILAMA_EN_AZ_ALAN,
  algilamaSonucunuIsle,
  dortgenAlani,
  dortgenDondur,
  dortgenGecerli,
  dortgenKoseTasi,
  dortgenSinirKutusu,
  konveksMi,
  koseleriSirala,
  noktayiSinirla,
  type Dortgen,
} from './dortgen';

const sayfa: Dortgen = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.12 },
  { x: 0.88, y: 0.9 },
  { x: 0.12, y: 0.85 },
];

describe('koseleriSirala', () => {
  it('karisik sirayi sol ust, sag ust, sag alt, sol alt yapar', () => {
    const [a, b, c, d] = sayfa;
    expect(koseleriSirala([c, a, d, b])).toEqual(sayfa);
    expect(koseleriSirala([d, c, b, a])).toEqual(sayfa);
  });

  it('dort nokta degilse ya da sonsuz deger varsa null', () => {
    expect(koseleriSirala(sayfa.slice(0, 3))).toBeNull();
    expect(koseleriSirala([...sayfa.slice(0, 3), { x: Infinity, y: 0 }])).toBeNull();
  });

  it('cakisan noktalarda (ayni nokta birden cok kosede) null', () => {
    const p = { x: 0.5, y: 0.5 };
    expect(koseleriSirala([p, p, p, p])).toBeNull();
  });
});

describe('noktayiSinirla', () => {
  it('0..1 disini sinira ceker', () => {
    expect(noktayiSinirla({ x: -0.2, y: 1.4 })).toEqual({ x: 0, y: 1 });
    expect(noktayiSinirla({ x: 0.3, y: 0.7 })).toEqual({ x: 0.3, y: 0.7 });
  });
});

describe('dortgenAlani ve konveksMi', () => {
  it('birim kare 1, yarim kare 0,5', () => {
    expect(
      dortgenAlani([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ]),
    ).toBeCloseTo(1);
    expect(
      dortgenAlani([sayfa[0], { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.6 }, sayfa[3]]),
    ).toBeGreaterThan(0);
  });

  it('kelebek (kendini kesen) ve bukey dortgen konveks degil', () => {
    expect(konveksMi(sayfa)).toBe(true);
    const kelebek: Dortgen = [sayfa[0], sayfa[2], sayfa[1], sayfa[3]];
    expect(konveksMi(kelebek)).toBe(false);
    const bukey: Dortgen = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.5, y: 0.4 },
      { x: 0.1, y: 0.9 },
    ];
    expect(konveksMi(bukey)).toBe(false);
  });
});

describe('dortgenGecerli', () => {
  it('gecerli sayfa, cok kucuk ve sinir disi dortgenleri ayirir', () => {
    expect(dortgenGecerli(sayfa)).toBe(true);
    const kucuk: Dortgen = [
      { x: 0.4, y: 0.4 },
      { x: 0.5, y: 0.4 },
      { x: 0.5, y: 0.5 },
      { x: 0.4, y: 0.5 },
    ];
    expect(dortgenGecerli(kucuk)).toBe(false);
    const disarida: Dortgen = [sayfa[0], { x: 1.2, y: 0.1 }, sayfa[2], sayfa[3]];
    expect(dortgenGecerli(disarida)).toBe(false);
  });
});

describe('dortgenKoseTasi', () => {
  it('kosesi sinirlara kenetlenir', () => {
    const d = dortgenKoseTasi(sayfa, 0, { x: -3, y: -3 });
    expect(d[0]).toEqual({ x: 0, y: 0 });
    expect(d.slice(1)).toEqual(sayfa.slice(1));
  });

  it('digerinin uzerinden asan ya da dortgeni cok kucultan hareketi reddeder', () => {
    // Sol ust kosesini sag altin otesine surukle: konvekslik bozulur.
    expect(dortgenKoseTasi(sayfa, 0, { x: 0.95, y: 0.95 })).toBe(sayfa);
    // Dortgeni neredeyse bir noktaya indirir.
    expect(dortgenKoseTasi(sayfa, 2, { x: 0.12, y: 0.13 })).toBe(sayfa);
  });

  it('gecersiz indekste degismez', () => {
    expect(dortgenKoseTasi(sayfa, 7, { x: 0.5, y: 0.5 })).toBe(sayfa);
  });

  it('gecerli hareketi uygular', () => {
    const d = dortgenKoseTasi(sayfa, 1, { x: 0.8, y: 0.2 });
    expect(d[1]).toEqual({ x: 0.8, y: 0.2 });
  });
});

describe('dortgenDondur', () => {
  it('90 derece saat yonunde: sol ust sag uste gecer', () => {
    const kare: Dortgen = [
      { x: 0.2, y: 0.1 },
      { x: 0.8, y: 0.1 },
      { x: 0.8, y: 0.5 },
      { x: 0.2, y: 0.5 },
    ];
    const d = dortgenDondur(kare, 90);
    // (x,y) -> (1-y, x): eski sol ust (0.2,0.1) -> (0.9,0.2) yeni sag ust olur.
    expect(d[1].x).toBeCloseTo(0.9);
    expect(d[1].y).toBeCloseTo(0.2);
    expect(d[0].x).toBeCloseTo(0.5);
    expect(d[0].y).toBeCloseTo(0.2);
  });

  it('dort donus kimlik; geri dondurme (360 - derece) eskiyi verir', () => {
    const d4 = dortgenDondur(sayfa, 360);
    d4.forEach((p, i) => {
      expect(p.x).toBeCloseTo((sayfa[i] as { x: number }).x);
      expect(p.y).toBeCloseTo((sayfa[i] as { y: number }).y);
    });
    const git = dortgenDondur(dortgenDondur(sayfa, 90), 270);
    git.forEach((p, i) => {
      expect(p.x).toBeCloseTo((sayfa[i] as { x: number }).x);
      expect(p.y).toBeCloseTo((sayfa[i] as { y: number }).y);
    });
  });
});

describe('dortgenSinirKutusu', () => {
  it('dortgeni kapsayan dikdortgeni verir', () => {
    const k = dortgenSinirKutusu(sayfa);
    expect(k.x).toBeCloseTo(0.1);
    expect(k.y).toBeCloseTo(0.1);
    expect(k.g).toBeCloseTo(0.8);
    expect(k.y2).toBeCloseTo(0.8);
  });
});

describe('algilamaSonucunuIsle', () => {
  const ham = (koseler: unknown) => ({ koseler, guven: 0.9 });

  it('gecerli sonucu siralar ve dondurur', () => {
    const karisik = [
      [0.88, 0.9],
      [0.1, 0.1],
      [0.12, 0.85],
      [0.9, 0.12],
    ];
    expect(algilamaSonucunuIsle(ham(karisik))).toEqual(sayfa);
  });

  it('sinir disini kenetler', () => {
    const d = algilamaSonucunuIsle(
      ham([
        [-0.05, 0.1],
        [0.95, 0.12],
        [0.93, 0.9],
        [-0.03, 0.92],
      ]),
    );
    expect(d).not.toBeNull();
    expect(d?.[0]).toEqual({ x: 0, y: 0.1 });
    expect(d?.[3]).toEqual({ x: 0, y: 0.92 });
  });

  it('bicim hatasi, eksik kose, sayi olmayan deger ve null icin null', () => {
    expect(algilamaSonucunuIsle(null)).toBeNull();
    expect(algilamaSonucunuIsle(undefined)).toBeNull();
    expect(algilamaSonucunuIsle({})).toBeNull();
    expect(algilamaSonucunuIsle(ham([[0, 0]]))).toBeNull();
    expect(
      algilamaSonucunuIsle(
        ham([
          [0, 0],
          [1, 0],
          [1, 1],
          ['a', 1],
        ]),
      ),
    ).toBeNull();
    expect(
      algilamaSonucunuIsle(
        ham([
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1, 5],
        ]),
      ),
    ).toBeNull();
  });

  it('cok kucuk (sayfa sayilmayacak) dortgeni reddeder', () => {
    const k = 0.2; // alan 0.04 < ALGILAMA_EN_AZ_ALAN
    expect(k * k).toBeLessThan(ALGILAMA_EN_AZ_ALAN);
    expect(
      algilamaSonucunuIsle(
        ham([
          [0.4, 0.4],
          [0.4 + k, 0.4],
          [0.4 + k, 0.4 + k],
          [0.4, 0.4 + k],
        ]),
      ),
    ).toBeNull();
  });

  it('tum kareyi kaplayan dortgeni (belgesiz sahne) reddeder', () => {
    expect(
      algilamaSonucunuIsle(
        ham([
          [0.007, 0.004],
          [1, 0.004],
          [1, 0.996],
          [0.007, 0.996],
        ]),
      ),
    ).toBeNull();
  });

  it('konveks olmayan sonucu reddeder', () => {
    expect(
      algilamaSonucunuIsle(
        ham([
          [0.1, 0.1],
          [0.9, 0.1],
          [0.5, 0.4],
          [0.1, 0.9],
        ]),
      ),
    ).toBeNull();
  });
});
