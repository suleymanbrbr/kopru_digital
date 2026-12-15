import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * `infra/docker/next-baslat.mjs` web/admin imajlarinin baslaticisidir: uretimde eksik/sahte yapilandirmayla
 * acilmayi reddeder. Gercek surec olarak calistirilir (cikis kodu + hata metni); gecerli yapilandirmada
 * "sunucu" olarak zararsiz bir betik yuklenir.
 */
// vitest paket dizininde (apps/web) calisir
const baslatici = join(process.cwd(), '../../infra/docker/next-baslat.mjs');
const dizin = mkdtempSync(join(tmpdir(), 'next-baslat-'));
const webSunucu = join(dizin, 'web-sunucu.mjs');
const adminSunucu = join(dizin, 'admin-sunucu.mjs');
writeFileSync(webSunucu, 'console.log("sunucu-yuklendi");\n');
writeFileSync(adminSunucu, 'console.log("sunucu-yuklendi");\n');

const calistir = (sunucu: string, env: Record<string, string>) => {
  const sonuc = spawnSync(process.execPath, [baslatici, sunucu], {
    env: { PATH: process.env.PATH ?? '', NODE_ENV: 'production', ...env },
    encoding: 'utf8',
  });
  return { kod: sonuc.status, cikti: sonuc.stdout, hata: sonuc.stderr };
};

const webGecerli = {
  NODE_ENV: 'production',
  API_URL: 'http://api:4000',
  MEDYA_URL: 'http://medya:4003',
  BILDIRIM_URL: 'http://bildirim:4002',
  MOTIVASYON_URL: 'http://motivasyon:4001',
  WEB_GUVENILEN_PROXY_SAYISI: '2',
  WEB_CSP_EK_KAYNAKLAR: 'https://s3.staging.ornek.com.tr',
};
const adminGecerli = {
  NODE_ENV: 'production',
  API_URL: 'http://api:4000',
  MOTIVASYON_URL: 'http://motivasyon:4001',
  ADMIN_GUVENILEN_PROXY_SAYISI: '2',
  WEB_CSP_EK_KAYNAKLAR: 'https://s3.staging.ornek.com.tr',
};

describe('next-baslat.mjs üretim denetimi', () => {
  it('geçerli web yapılandırmasında sunucuyu yükler', () => {
    const s = calistir(webSunucu, webGecerli);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain('sunucu-yuklendi');
  });

  it('geçerli admin yapılandırmasında sunucuyu yükler', () => {
    const s = calistir(adminSunucu, adminGecerli);
    expect(s.kod).toBe(0);
  });

  it('web: eksiklerin hepsini tek seferde listeler', () => {
    const s = calistir(webSunucu, { NODE_ENV: 'production', NEXT_PUBLIC_API_MOCK: '1' });
    expect(s.kod).toBe(1);
    for (const ad of [
      'NEXT_PUBLIC_API_MOCK',
      'API_URL',
      'MEDYA_URL',
      'BILDIRIM_URL',
      'MOTIVASYON_URL',
      'WEB_GUVENILEN_PROXY_SAYISI',
      'WEB_CSP_EK_KAYNAKLAR',
    ]) {
      expect(s.hata, ad).toContain(ad);
    }
  });

  it('admin: ADMIN_GUVENILEN_PROXY_SAYISI ister, MEDYA_URL istemez', () => {
    const s = calistir(adminSunucu, { ...adminGecerli, ADMIN_GUVENILEN_PROXY_SAYISI: '0' });
    expect(s.kod).toBe(1);
    expect(s.hata).toContain('ADMIN_GUVENILEN_PROXY_SAYISI');
    expect(s.hata).not.toContain('MEDYA_URL');
  });

  it('yerel adresleri reddeder', () => {
    const s = calistir(webSunucu, { ...webGecerli, API_URL: 'http://localhost:4000' });
    expect(s.kod).toBe(1);
    expect(s.hata).toMatch(/API_URL: yerel adres/);
  });
});
