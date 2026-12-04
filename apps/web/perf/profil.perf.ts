import { test } from '@playwright/test';

import { yogunGiris } from './yardimcilar';

/**
 * Tanilama (varsayilan olarak atlanir): `PERF_PROFIL=1`. Bugun -> Takvim gecisini CDP CPU profiliyle
 * kaydeder ve en cok oz sure harcayan fonksiyonlari yazar.
 */
test.skip(process.env.PERF_PROFIL !== '1', 'PERF_PROFIL=1 gerekir');

interface Dugum {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  hitCount: number;
  children?: number[];
}

test('takvim gecis cpu profili', async ({ page }) => {
  const kurum = await yogunGiris(page);
  await page.goto(`/${kurum}/bugun`);
  await page.waitForLoadState('networkidle');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  const zaman = await page.evaluate(
    () =>
      new Promise<Record<string, number>>((coz) => {
        const t0 = performance.now();
        const z: Record<string, number> = {};
        const g = new MutationObserver(() => {
          const k = document.querySelector('section[aria-label*="haftasının"]');
          if (k && z.bolge === undefined) z.bolge = performance.now() - t0;
          if (k?.querySelector('[role="status"], .animate-pulse') && z.iskelet === undefined)
            z.iskelet = performance.now() - t0;
          if (k && k.querySelectorAll('ol button').length >= 200 && z.dersler === undefined) {
            z.dersler = performance.now() - t0;
            g.disconnect();
            setTimeout(() => coz(z), 300);
          }
        });
        g.observe(document.body, { subtree: true, childList: true });
        (
          [...document.querySelectorAll('nav[aria-label="Ana menü"] a')].find(
            (x) => x.textContent.trim() === 'Takvim',
          ) as HTMLElement
        ).click();
      }),
  );
  console.log('PROFIL zaman', JSON.stringify(zaman));
  const { profile } = (await cdp.send('Profiler.stop')) as {
    profile: { nodes: Dugum[]; samples: number[]; timeDeltas: number[] };
  };
  const sure = new Map<number, number>();
  profile.samples.forEach((id, i) => {
    sure.set(id, (sure.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  const ad = new Map<string, number>();
  for (const n of profile.nodes) {
    const f = n.callFrame;
    const anahtar = `${f.functionName || '(anonim)'} ${f.url.split('/').slice(-1)[0] ?? ''}:${String(f.lineNumber)}`;
    ad.set(anahtar, (ad.get(anahtar) ?? 0) + (sure.get(n.id) ?? 0) / 1000);
  }
  const ilk = [...ad.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  for (const [k, v] of ilk) console.log(`PROFIL ${v.toFixed(1)}ms ${k}`);
});
