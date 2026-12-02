import { describe, expect, it } from 'vitest';

import { cspOlustur, nonceUret, sabitBasliklar } from './csp';

describe('yonetim paneli basliklari', () => {
  it('CSP dis kaynak ve cerceveye izin vermez', () => {
    const csp = cspOlustur(true, 'TESTNONCE==');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toMatch(/https?:\/\//);
  });

  it('script-src nonce + strict-dynamic kullanir, unsafe-inline icermez (S1-12); style-src icin kalir', () => {
    const yonerge = (ad: string) =>
      cspOlustur(true, 'TESTNONCE==')
        .split('; ')
        .find((y) => y.startsWith(`${ad} `)) ?? '';
    expect(yonerge('script-src')).toContain("'nonce-TESTNONCE=='");
    expect(yonerge('script-src')).toContain("'strict-dynamic'");
    expect(yonerge('script-src')).not.toContain("'unsafe-inline'");
    expect(yonerge('style-src')).toContain("'unsafe-inline'");
  });

  it('nonce her cagrida farkli ve 128 bit', () => {
    const a = nonceUret();
    expect(a).not.toBe(nonceUret());
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
  });

  it('HSTS uretimde, no-store ve noindex her zaman', () => {
    const k = (u: boolean) => sabitBasliklar(u).map((b) => b.key);
    expect(k(true)).toContain('Strict-Transport-Security');
    expect(k(false)).not.toContain('Strict-Transport-Security');
    expect(k(false)).toEqual(expect.arrayContaining(['Cache-Control', 'X-Robots-Tag']));
  });
});
