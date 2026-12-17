import { describe, expect, it } from 'vitest';

import { yonlendirmeHedefi } from './koruma';
import type { Oturum } from './tipler';

const oturum = (ek: Partial<Oturum> & { ad?: string } = {}): Oturum => ({
  erisimBelirteci: 'x',
  bitisAt: new Date(Date.now() + 60_000).toISOString(),
  kullanici: { id: 'k', ad: ek.ad ?? 'Ayşe Kaya', telefon: '+905550000000' },
  uyelikler: [],
  aktifUyelikId: null,
  rizaGerekli: false,
  kurumAcmaAcik: false,
  ...ek,
});
const hazir = (o: Oturum) => ({ tur: 'hazir', oturum: o }) as const;

describe('yonlendirmeHedefi', () => {
  it('adi olan kullanici uygulamada kalir, giris/kvkk/ad ekranlarindan kurum secimine gider', () => {
    expect(yonlendirmeHedefi('uygulama', hazir(oturum()))).toBeNull();
    expect(yonlendirmeHedefi('giris', hazir(oturum()))).toBe('kurum-sec');
    expect(yonlendirmeHedefi('ad', hazir(oturum()))).toBe('kurum-sec');
  });

  it('adi olmayan kullanici KVKK sonrasi ad adimina gider; ad adiminda kalir', () => {
    const adsiz = hazir(oturum({ ad: '  ' }));
    expect(yonlendirmeHedefi('uygulama', adsiz)).toBe('ad');
    expect(yonlendirmeHedefi('giris', adsiz)).toBe('ad');
    expect(yonlendirmeHedefi('kvkk', adsiz)).toBe('ad');
    expect(yonlendirmeHedefi('ad', adsiz)).toBeNull();
  });

  it('taklitte adi olmayan kullanici ad adimina zorlanmaz (salt okunur)', () => {
    const taklit = hazir(oturum({ ad: '', taklit: { taklitId: 't1', kullaniciAd: '' } }));
    expect(yonlendirmeHedefi('uygulama', taklit)).toBeNull();
    expect(yonlendirmeHedefi('ad', taklit)).toBe('kurum-sec');
  });

  it('KVKK ad adimindan once gelir', () => {
    const o = hazir(oturum({ ad: '', rizaGerekli: true }));
    expect(yonlendirmeHedefi('ad', o)).toBe('kvkk');
    expect(yonlendirmeHedefi('uygulama', o)).toBe('kvkk');
    expect(yonlendirmeHedefi('kvkk', o)).toBeNull();
  });

  it('oturum yoksa girise gonderir', () => {
    expect(yonlendirmeHedefi('ad', { tur: 'girissiz' })).toBe('giris');
    expect(yonlendirmeHedefi('uygulama', { tur: 'yukleniyor' })).toBeNull();
  });
});
