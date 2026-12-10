import { describe, expect, it } from 'vitest';

import { ruhHaliSec } from './ruh-hali';

const durum = (gun: string, xp: number, son: string | null) => ({
  bugun: { gun, xp, tavanlar: [] },
  seri: {
    mevcut_seri: 0,
    en_uzun_seri: 0,
    son_aktif_gun: son,
    dondurma_stogu: 0,
    onarim_hakki: 0,
    bozulan_seri: null,
    bozulan_gun: null,
    onarim_bitis_at: null,
  },
});

describe('ruhHaliSec', () => {
  it('kutlama her seyin onundedir', () => {
    expect(ruhHaliSec(durum('2026-11-10', 0, null), true)).toBe('kutlama');
  });
  it('bugun aktif ya da XP varsa mutlu', () => {
    expect(ruhHaliSec(durum('2026-11-10', 0, '2026-11-10'))).toBe('mutlu');
    expect(ruhHaliSec(durum('2026-11-10', 15, '2026-11-09'))).toBe('mutlu');
  });
  it('2+ gun aktivite yoksa uykulu, 1 gun ise normal', () => {
    expect(ruhHaliSec(durum('2026-11-10', 0, '2026-11-08'))).toBe('uykulu');
    expect(ruhHaliSec(durum('2026-11-10', 0, '2026-11-09'))).toBe('normal');
  });
  it('hic aktivitesi olmayan yeni ogrenci uykulu degil normal', () => {
    expect(ruhHaliSec(durum('2026-11-10', 0, null))).toBe('normal');
  });
});
