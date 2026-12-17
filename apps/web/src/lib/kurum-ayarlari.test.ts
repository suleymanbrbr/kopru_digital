import { KurumGuncelleGirdiSema } from '@kopru/contracts';
import { describe, expect, it } from 'vitest';

import { degisenAlanlar, formHatalari, SAAT_DILIMLERI, type KurumFormu } from './kurum-ayarlari';

const ilk: KurumFormu = { ad: 'Mavi Kule', saatDilimi: 'Europe/Istanbul', vurguRengi: '' };

describe('kurum ayarlari yardimcilari', () => {
  it('degisiklik yoksa govde bostur', () => {
    expect(degisenAlanlar(ilk, { ...ilk })).toEqual({});
    // Kenar bosluklari ve renkteki harf boyutu degisiklik sayilmaz.
    expect(
      degisenAlanlar(
        { ...ilk, vurguRengi: '#0e9f8e' },
        { ...ilk, ad: ' Mavi Kule ', vurguRengi: '#0E9F8E' },
      ),
    ).toEqual({});
  });

  it('yalniz degisen alanlari gonderir', () => {
    expect(degisenAlanlar(ilk, { ...ilk, ad: '  Yeni Ad ' })).toEqual({ ad: 'Yeni Ad' });
    expect(degisenAlanlar(ilk, { ...ilk, saatDilimi: 'Europe/Berlin' })).toEqual({
      saat_dilimi: 'Europe/Berlin',
    });
    expect(degisenAlanlar(ilk, { ...ilk, vurguRengi: '#0e9f8e' })).toEqual({
      vurgu_rengi: '#0E9F8E',
    });
  });

  it('rengi bosaltmak null gonderir, zaten bossa gondermez', () => {
    expect(degisenAlanlar({ ...ilk, vurguRengi: '#0E9F8E' }, { ...ilk, vurguRengi: '' })).toEqual({
      vurgu_rengi: null,
    });
    expect(degisenAlanlar(ilk, { ...ilk, vurguRengi: '  ' })).toEqual({});
  });

  it('uretilen govde api sozlesmesini saglar', () => {
    const govde = degisenAlanlar(ilk, { ad: 'X', saatDilimi: 'Asia/Baku', vurguRengi: '#7C5CE0' });
    expect(KurumGuncelleGirdiSema.safeParse(govde).success).toBe(true);
    expect(KurumGuncelleGirdiSema.safeParse(degisenAlanlar(ilk, ilk)).success).toBe(false);
  });

  it('dogrulama: bos ad, cok uzun ad, gecersiz renk', () => {
    expect(formHatalari(ilk)).toEqual({});
    expect(formHatalari({ ...ilk, ad: '   ' }).ad).toBe('Kurum adı boş olamaz.');
    expect(formHatalari({ ...ilk, ad: 'a'.repeat(201) }).ad).toMatch(/en fazla 200/);
    expect(formHatalari({ ...ilk, vurguRengi: 'kirmizi' }).vurguRengi).toMatch(/#RRGGBB/);
    expect(formHatalari({ ...ilk, vurguRengi: '#12' }).vurguRengi).toBeDefined();
    expect(formHatalari({ ...ilk, saatDilimi: '' }).saatDilimi).toBeDefined();
  });

  it('varsayilan saat dilimi Turkiye ve listenin basindadir', () => {
    expect(SAAT_DILIMLERI[0]).toBe('Europe/Istanbul');
  });
});
