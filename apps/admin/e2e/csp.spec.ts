import { expect, test } from '@playwright/test';

import { panelAc, sifirla } from './yardimcilar';

/** S1-12: nonce tabanli CSP gercek tarayicida ihlal uretmemeli ve panel calismali. */
test('nonce tabanli CSP: giris ve panel sayfalarinda ihlal yok', async ({ page }) => {
  await sifirla(page);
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

  await panelAc(page);
  for (const yol of ['/kurumlar', '/denetim', '/saglik']) {
    await page.goto(yol);
    await page.waitForLoadState('networkidle');
  }
  const sayfaIhlalleri = await page.evaluate(
    () => (window as unknown as { __csp?: string[] }).__csp ?? [],
  );
  expect([...ihlaller, ...sayfaIhlalleri]).toEqual([]);
});
