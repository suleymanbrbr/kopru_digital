import { test } from '@playwright/test';

import { yogunGiris } from './yardimcilar';

/** Tanilama (varsayilan atlanir): `PERF_GECIS=1`. Menu gecislerinin h1 gorunme suresini karsilastirir. */
test.skip(process.env.PERF_GECIS !== '1', 'PERF_GECIS=1 gerekir');

test('gecis suresi karsilastirma', async ({ page }) => {
  const kurum = await yogunGiris(page);
  await page.goto(`/${kurum}/bugun`);
  await page.waitForLoadState('networkidle');
  let t0 = 0;
  page.on('requestfinished', (r) => {
    console.log('AG', (Date.now() - t0).toString(), r.method(), r.url().slice(0, 100));
  });
  for (const ad of ['Yoklama', 'Gruplar', 'Takvim', 'Yoklama', 'Takvim', 'Gruplar']) {
    t0 = Date.now();
    const r = await page.evaluate(
      (ad) =>
        new Promise<{ url: number; h1: number }>((coz) => {
          const t0 = performance.now();
          const o = { url: -1, h1: -1 };
          const eski = location.pathname;
          const g = new MutationObserver(() => {
            if (o.url < 0 && location.pathname !== eski) o.url = performance.now() - t0;
            if (o.h1 < 0 && document.querySelector('h1')?.textContent === ad) {
              o.h1 = performance.now() - t0;
              g.disconnect();
              requestAnimationFrame(() => setTimeout(() => coz(o), 0));
            }
          });
          g.observe(document.body, { subtree: true, childList: true, characterData: true });
          (
            [...document.querySelectorAll('nav[aria-label="Ana menü"] a')].find(
              (x) => x.textContent.trim() === ad,
            ) as HTMLElement
          ).click();
        }),
      ad,
    );
    console.log('GECIS', ad, JSON.stringify(r));
    await page.waitForTimeout(500);
  }
});
