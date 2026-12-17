import { describe, expect, it } from 'vitest';

import { hataMesaji, UygulamaHatasi } from './api';

describe('hataMesaji: e-posta girisi kodlari', () => {
  it.each([
    ['giris_izinli_degil_eposta', 'Bu e-posta adresi şu an giriş için tanımlı değil.'],
    ['eposta_gecersiz', 'E-posta adresi geçersiz.'],
    ['eposta_girisi_kapali', 'E-posta ile giriş şu an kapalı. Telefon numaranla giriş yap.'],
    ['davet_hedef_uyusmuyor', 'Bu davet başka bir telefon numarası ya da e-posta adresi için'],
  ])('%s Türkçe metne çevrilir (anahtar adı sızmaz)', (kod, beklenen) => {
    const mesaj = hataMesaji(new UygulamaHatasi(403, kod, 'x'));
    expect(mesaj).toContain(beklenen);
    expect(mesaj).not.toContain('hata.');
  });
});
