import { describe, expect, it } from 'vitest';

import { ozelTurKodu } from './ozel-tur-yonetimi';

describe('ozelTurKodu', () => {
  it('Turkce adi ozel_ ile baslayan ASCII koda cevirir', () => {
    expect(ozelTurKodu('Okul Genel Deneme 1')).toBe('ozel_okul_genel_deneme_1');
    expect(ozelTurKodu('ÇAĞRI Şükrü Ödül')).toBe('ozel_cagri_sukru_odul');
    expect(ozelTurKodu('???')).toBe('ozel_tur');
    expect(ozelTurKodu('a'.repeat(100)).length).toBeLessThanOrEqual(54);
  });
});
