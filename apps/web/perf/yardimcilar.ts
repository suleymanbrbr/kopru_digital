import type { BrowserContext, Page } from '@playwright/test';

import { girisYap } from '../e2e/yardimcilar';

/** Yogun veri senaryosu cerezi (bkz. `src/sunucu/yogun-senaryo.ts`). */
export async function yogunCerez(context: BrowserContext): Promise<void> {
  await context.addCookies([
    {
      name: 'mock_durum',
      value: 'yogun1',
      url: `http://localhost:${process.env.E2E_MOCK_PORT ?? '3000'}`,
    },
  ]);
}

/** Takvim/yoklama icin yonetici (tum dersleri gorur); deneme modulu `Ege` kurumunda acik. */
export const KURUM = 'Mavi Kule Kurs Merkezi';
export const DENEME_KURUMU = 'Ege Işık Dershanesi';

/** Yogun senaryo cerezi ile giris yapar; kurum kimligini (ornegin `kurum-mavi`) dondurur. */
export async function yogunGiris(page: Page, kurumAdi: string = KURUM): Promise<string> {
  await yogunCerez(page.context());
  await girisYap(page, kurumAdi);
  return new URL(page.url()).pathname.split('/')[1] ?? '';
}

/** CPU yavaslatma (1 = yok, 4 = dort kat yavas). */
export async function cpuYavasla(page: Page, oran: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: oran });
}

export const ORANLAR = (process.env.PERF_CPU ?? '1,4').split(',').map(Number);

/**
 * Tus -> bir sonraki cizim gecikmesi: `keydown` yakalama asamasinda baslar; React'in guncellemesi ve
 * bir sonraki `requestAnimationFrame` + `setTimeout(0)` ("boyama sonrasi" yaklasigi) ile biter.
 * `window.__perf.tuslar` icine `{ tus, ms }` yazar; uzun gorevler (>50 ms) `window.__perf.uzun` icinde.
 */
export const GECIKME_KURUCU = `
  (() => {
    const p = (window.__perf = { tuslar: [], uzun: [] });
    window.addEventListener('keydown', (e) => {
      const t0 = performance.now();
      const tus = e.key.length === 1 && /[0-9]/.test(e.key) ? 'rakam' : e.key;
      requestAnimationFrame(() => setTimeout(() => p.tuslar.push({ tus, ms: performance.now() - t0 }), 0));
    }, true);
    try {
      new PerformanceObserver((l) => { for (const g of l.getEntries()) p.uzun.push(g.duration); })
        .observe({ type: 'longtask', buffered: true });
    } catch {}
  })();
`;

export interface Ozet {
  n: number;
  p50: number;
  p95: number;
  maks: number;
}

export function ozetle(degerler: number[]): Ozet {
  const s = [...degerler].sort((a, b) => a - b);
  const al = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
  const yuvarla = (x: number) => Math.round(x * 10) / 10;
  return {
    n: s.length,
    p50: yuvarla(al(0.5)),
    p95: yuvarla(al(0.95)),
    maks: yuvarla(s.at(-1) ?? 0),
  };
}

interface PerfKutusu {
  __perf: { tuslar: { tus: string; ms: number }[]; uzun: number[] };
}

export async function gecikmeleriAl(page: Page, tus: string): Promise<number[]> {
  // Son rAF/setTimeout geri cagrilarinin bitmesi icin kisa bekleme.
  await page.waitForTimeout(100);
  return page.evaluate(
    (t) =>
      (window as unknown as PerfKutusu).__perf.tuslar.filter((x) => x.tus === t).map((x) => x.ms),
    tus,
  );
}

export async function uzunGorevler(page: Page): Promise<number[]> {
  return page.evaluate(() => (window as unknown as PerfKutusu).__perf.uzun);
}

/** Tek satirlik sonuc (`PERF` onekiyle grep'lenebilir). */
export function raporla(baslik: string, o: unknown): void {
  console.log(`PERF ${baslik} ${JSON.stringify(o)}`);
}
