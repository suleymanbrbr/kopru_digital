import { describe, expect, it } from 'vitest';

import { betiklereNonceEkle, cspOlustur, ekKaynaklariOku, nonceUret, sabitBasliklar } from './csp';

const NONCE = 'TESTNONCE==';

describe('cspOlustur', () => {
  it('uretimde eval yok, cerceveleme/object/base kapali', () => {
    const csp = cspOlustur({ uretim: true, nonce: NONCE });
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("default-src 'self'");
  });

  it('gelistirmede eval izinli', () => {
    expect(cspOlustur({ uretim: false, nonce: NONCE })).toContain("'unsafe-eval'");
  });

  it('ek kaynaklar img/media/connect icine girer, script icine girmez', () => {
    const csp = cspOlustur({
      uretim: true,
      nonce: NONCE,
      ekKaynaklar: ['https://depo.example.com'],
    });
    const yonerge = (ad: string) => csp.split('; ').find((y) => y.startsWith(`${ad} `)) ?? '';
    expect(yonerge('img-src')).toContain('https://depo.example.com');
    expect(yonerge('connect-src')).toContain('https://depo.example.com');
    expect(yonerge('script-src')).not.toContain('depo.example.com');
  });
});

describe('nonce tabanli script-src (S1-12)', () => {
  const yonerge = (csp: string, ad: string) =>
    csp.split('; ').find((y) => y.startsWith(`${ad} `)) ?? '';

  it('nonce + strict-dynamic var, unsafe-inline script-src icinde yok; style-src icin kalir', () => {
    const csp = cspOlustur({ uretim: true, nonce: NONCE });
    expect(yonerge(csp, 'script-src')).toContain(`'nonce-${NONCE}'`);
    expect(yonerge(csp, 'script-src')).toContain("'strict-dynamic'");
    expect(yonerge(csp, 'script-src')).not.toContain("'unsafe-inline'");
    expect(yonerge(csp, 'style-src')).toContain("'unsafe-inline'");
  });

  it('WEB_CSP_EK_KAYNAKLAR davranisi korunur: ek origin img/media/connect icinde, script icinde degil', () => {
    const csp = cspOlustur({
      uretim: true,
      nonce: NONCE,
      ekKaynaklar: ekKaynaklariOku('https://depo.example.com', true),
    });
    expect(yonerge(csp, 'img-src')).toContain('https://depo.example.com');
    expect(yonerge(csp, 'media-src')).toContain('https://depo.example.com');
    expect(yonerge(csp, 'connect-src')).toContain('https://depo.example.com');
    expect(yonerge(csp, 'script-src')).not.toContain('depo.example.com');
  });

  it('nonce her cagrida farkli ve 128 bit', () => {
    expect(nonceUret()).not.toBe(nonceUret());
    expect(Buffer.from(nonceUret(), 'base64')).toHaveLength(16);
  });

  it('odeme formu HTML betiklerine nonce eklenir; zaten nonce olan ve sahte nonce reddedilir', () => {
    const html = '<script>a()</script><script src="https://x/y.js"></script><SCRIPT nonce="z">';
    const sonuc = betiklereNonceEkle(html, NONCE);
    expect(sonuc).toBe(
      `<script nonce="${NONCE}">a()</script><script nonce="${NONCE}" src="https://x/y.js"></script><SCRIPT nonce="z">`,
    );
    expect(betiklereNonceEkle(html, '"><x')).toBe(html);
  });
});

describe('ekKaynaklariOku', () => {
  it('yalniz http(s) origin kabul eder; enjeksiyon denemeleri atilir', () => {
    expect(
      ekKaynaklariOku(
        'https://a.example.com, *, data:, https://b.example.com/yol; script-src *',
        true,
      ),
    ).toEqual(['https://a.example.com']);
  });

  it('gelistirmede varsayilan yerel depolama', () => {
    expect(ekKaynaklariOku(undefined, false)).toEqual(['http://localhost:9000']);
    expect(ekKaynaklariOku(undefined, true)).toEqual([]);
  });
});

describe('sabitBasliklar', () => {
  it('HSTS yalniz uretimde; diger basliklar her zaman', () => {
    const anahtarlar = (u: boolean) => sabitBasliklar(u).map((b) => b.key);
    expect(anahtarlar(true)).toContain('Strict-Transport-Security');
    expect(anahtarlar(false)).not.toContain('Strict-Transport-Security');
    for (const k of [
      'X-Frame-Options',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]) {
      expect(anahtarlar(false)).toContain(k);
    }
  });
});
