import { describe, expect, it } from 'vitest';

import { ilkBrans } from './ilk-brans';

describe('ilkBrans', () => {
  it('kullanici sorgu bitmeden ders sectiyse secimi korur', () => {
    expect(ilkBrans({ secili: 'matematik' })).toBe('matematik');
    expect(ilkBrans({ secili: 'fizik', yerel: 'kimya', sunucu: 'biyoloji' })).toBe('fizik');
  });

  it('secim yoksa gorev > yerel tercih > sunucu sirasini izler', () => {
    expect(ilkBrans({ secili: '', baslangic: 'fizik', yerel: 'kimya', sunucu: 'biyoloji' })).toBe(
      'fizik',
    );
    expect(ilkBrans({ secili: '', yerel: 'kimya', sunucu: 'biyoloji' })).toBe('kimya');
    expect(ilkBrans({ secili: '', sunucu: 'biyoloji' })).toBe('biyoloji');
  });

  it('hicbir kaynak yoksa bos doner', () => {
    expect(ilkBrans({ secili: '' })).toBe('');
  });
});
