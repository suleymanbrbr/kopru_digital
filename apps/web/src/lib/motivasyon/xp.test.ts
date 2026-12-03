import { describe, expect, it } from 'vitest';

import {
  seviyeIlerlemesi,
  xpFarki,
  xpFarklari,
  xpKuyrugunuSinirla,
  xpOlasiMi,
  yuzde,
  type XpFarki,
} from './xp';

const an = (toplam_xp: number, seviye: number, asama?: number) => ({
  toplam_xp,
  seviye,
  ...(asama === undefined ? {} : { karakter: { asama } }),
});

describe('xpFarki', () => {
  it('onceki durum yoksa ya da fark yoksa null doner', () => {
    expect(xpFarki(undefined, an(100, 3))).toBeNull();
    expect(xpFarki(an(100, 3), an(100, 3))).toBeNull();
  });

  it('kazanilan XP farkini verir', () => {
    expect(xpFarki(an(100, 3), an(115, 3))).toEqual({
      xp: 15,
      seviyeAtladi: false,
      yeniSeviye: 3,
      evrim: false,
      yeniAsama: null,
    });
  });

  it('seviye atlamayi ve evrimi (asama artisi) bildirir', () => {
    const f = xpFarki(an(375, 4, 1), an(385, 5, 2));
    expect(f).toMatchObject({
      xp: 10,
      seviyeAtladi: true,
      yeniSeviye: 5,
      evrim: true,
      yeniAsama: 2,
    });
  });

  it('ters kayit (XP azalmasi) kutlama uretmez', () => {
    expect(xpFarki(an(120, 3), an(100, 3))).toBeNull();
  });

  it('XP ayni kalsa da seviye artmissa farki doner (xp 0)', () => {
    expect(xpFarki(an(100, 3), an(100, 4))).toMatchObject({ xp: 0, seviyeAtladi: true });
  });
});

describe('xpFarklari (art arda kazanimlar ayri ayri)', () => {
  const h = (id: string, xp: number) => ({ id, xp });
  const anH = (
    toplam_xp: number,
    seviye: number,
    son_hareketler: { id: string; xp: number }[],
  ) => ({
    toplam_xp,
    seviye,
    son_hareketler,
  });

  it('iki eylemin XP\'si tek yanitta gelse de iki ayri "+N" olur (eskiden yeniye)', () => {
    const once = anH(100, 3, [h('a', 5)]);
    // Liste yeniden eskiye: c (odev 15) en yeni, b (plan 10) ondan once.
    const sonra = anH(125, 3, [h('c', 15), h('b', 10), h('a', 5)]);
    expect(xpFarklari(once, sonra).map((f) => f.xp)).toEqual([10, 15]);
  });

  it('seviye atlama ve evrim son kazanima baglanir', () => {
    const once = { ...anH(95, 3, [h('a', 5)]), karakter: { asama: 1 } };
    const sonra = { ...anH(120, 4, [h('c', 15), h('b', 10), h('a', 5)]), karakter: { asama: 2 } };
    const f = xpFarklari(once, sonra);
    expect(f).toHaveLength(2);
    expect(f[0]).toMatchObject({ xp: 10, seviyeAtladi: false, evrim: false });
    expect(f[1]).toMatchObject({ xp: 15, seviyeAtladi: true, yeniSeviye: 4, evrim: true });
  });

  it('tek hareket ya da hareket bilgisi yoksa tek fark; toplam tutmuyorsa bolunmez', () => {
    expect(xpFarklari(an(100, 3), an(115, 3))).toHaveLength(1);
    expect(xpFarklari(anH(100, 3, []), anH(115, 3, [h('x', 15)]))).toHaveLength(1);
    // Hareketlerin toplami (10 + 5) farka (30) esit degil: tek fark.
    const f = xpFarklari(anH(100, 3, []), anH(130, 3, [h('b', 5), h('a', 10)]));
    expect(f).toHaveLength(1);
    expect(f[0]?.xp).toBe(30);
  });

  it('ters kayit ya da fark yoksa bos', () => {
    expect(xpFarklari(undefined, an(100, 3))).toEqual([]);
    expect(xpFarklari(anH(100, 3, [h('a', 5)]), anH(100, 3, [h('a', 5)]))).toEqual([]);
    expect(xpFarklari(an(120, 3), an(100, 3))).toEqual([]);
  });
});

describe('seviyeIlerlemesi', () => {
  it('yuzde ve kalan XP hesaplar', () => {
    expect(
      seviyeIlerlemesi({
        toplam_xp: 1700,
        seviye_baslangic_xp: 1480,
        sonraki_seviye_xp: 1910,
        sonraki_seviyeye_kalan: 210,
      }),
    ).toEqual({ yuzde: 51, kalan: 210, tamam: false });
  });

  it('son seviyede tamam ve yuzde 100', () => {
    expect(
      seviyeIlerlemesi({
        toplam_xp: 57_300,
        seviye_baslangic_xp: 57_210,
        sonraki_seviye_xp: null,
        sonraki_seviyeye_kalan: null,
      }),
    ).toEqual({ yuzde: 100, kalan: null, tamam: true });
  });

  it('yuzde 0-100 araligina sikistirilir', () => {
    expect(yuzde(5, 0)).toBe(0);
    expect(yuzde(30, 20)).toBe(100);
    expect(yuzde(-3, 20)).toBe(0);
  });
});

describe('xpOlasiMi', () => {
  const k = 'kurumlar/k1';
  it('XP kazandiran ogrenci eylemlerini taniyor', () => {
    expect(xpOlasiMi('ogrenme', 'PUT', `${k}/gorevler/g1/gerceklesen`)).toBe(true);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/ogrenci-odevleri/o1/teslim`)).toBe(true);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/sorular`)).toBe(true);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/gunluk-soru/kayitlar`)).toBe(true);
    // Duzeltme ve silme XP kazandirmaz (silme ters kayit yazar).
    expect(xpOlasiMi('ogrenme', 'DELETE', `${k}/gunluk-soru/kayitlar/x`)).toBe(false);
    expect(xpOlasiMi('ogrenme', 'PATCH', `${k}/gunluk-soru/kayitlar/x`)).toBe(false);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/sorular/s1/anladim`)).toBe(true);
    expect(xpOlasiMi('ders', 'PUT', `${k}/dersler/d1/geri-bildirim`)).toBe(true);
    expect(xpOlasiMi('ders', 'POST', `${k}/kayitlarim/r1/izledim`)).toBe(true);
    expect(xpOlasiMi('motivasyon', 'POST', `${k}/odak-oturumlari/i1/bitir`)).toBe(true);
  });

  it('okuma, baska servis ve ilgisiz yazimlari tanimiyor', () => {
    expect(xpOlasiMi('ogrenme', 'GET', `${k}/sorular`)).toBe(false);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/sorular/s1/takip`)).toBe(false);
    expect(xpOlasiMi('hesap', 'POST', `${k}/sorular`)).toBe(false);
    expect(xpOlasiMi('motivasyon', 'POST', `${k}/odak-oturumlari`)).toBe(false);
    expect(xpOlasiMi('ogrenme', 'POST', `${k}/odevler/o1/yayinla`)).toBe(false);
  });
});

describe('xpKuyrugunuSinirla', () => {
  const f = (xp: number, o: Partial<XpFarki> = {}): XpFarki => ({
    xp,
    seviyeAtladi: false,
    yeniSeviye: 3,
    evrim: false,
    yeniAsama: null,
    ...o,
  });

  it('sinira kadar aynen birakir', () => {
    expect(xpKuyrugunuSinirla([f(5), f(10)])).toEqual([f(5), f(10)]);
  });

  it('fazlasini tek kazanimda birlestirir; seviye ve evrim korunur', () => {
    const sonuc = xpKuyrugunuSinirla([
      f(5),
      f(10),
      f(15, { seviyeAtladi: true, yeniSeviye: 4 }),
      f(20, { yeniSeviye: 4, evrim: true, yeniAsama: 2 }),
    ]);
    expect(sonuc).toEqual([
      f(5),
      f(45, { seviyeAtladi: true, yeniSeviye: 4, evrim: true, yeniAsama: 2 }),
    ]);
  });
});
