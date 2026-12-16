import { expect } from '@playwright/test';

import { girisYap, test } from './yardimcilar';

/**
 * S1-12: nonce tabanli CSP gercek tarayicida ihlal uretmemeli ve sayfalar calismali. Ihlaller hem
 * `securitypolicyviolation` olayindan hem konsol hatalarindan toplanir.
 */
test('nonce tabanli CSP: giris ve ana sayfalarda ihlal yok, yanit basligi nonce tasir', async ({
  page,
}) => {
  const ihlaller: string[] = [];
  await page.addInitScript(() => {
    const w = window as unknown as { __csp?: string[] };
    document.addEventListener('securitypolicyviolation', (e) => {
      (w.__csp ??= []).push(
        `${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${String(e.lineNumber)} ${location.pathname}`,
      );
    });
  });
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) ihlaller.push(m.text());
  });

  const yanit = await page.goto('/giris');
  const csp = yanit?.headers()['content-security-policy'] ?? '';
  const betik = csp.split('; ').find((y) => y.startsWith('script-src ')) ?? '';
  expect(betik).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
  expect(betik).toContain("'strict-dynamic'");
  expect(betik).not.toContain("'unsafe-inline'");

  await girisYap(page, 'Atlas Etüt Merkezi');
  await page.waitForLoadState('networkidle');
  for (const yol of ['/kurum-sec', '/sinif-kodu', '/kurum-olustur', '/abonelik']) {
    await page.goto(yol);
    await page.waitForLoadState('networkidle');
  }
  const sayfaIhlalleri = await page.evaluate(
    () => (window as unknown as { __csp?: string[] }).__csp ?? [],
  );
  expect([...ihlaller, ...sayfaIhlalleri]).toEqual([]);
});
