import { expect, test, type Page } from '@playwright/test';

import { cpuYavasla, ORANLAR, ozetle, raporla, yogunGiris } from './yardimcilar';

/**
 * Takvim: haftada 200 ders (yogun senaryo). Sartname hedefi: "takvim 200 dersle acilista 300 ms icinde".
 * Olculenler (ms, ilk tiklama/gezinmeden 200. ders dugmesi cizilip boyanana kadar):
 *  - soguk: tam sayfa yukleme (gezinme baslangicindan), JS ve veri onbellegi bos
 *  - gecis: uygulama icinde Bugun -> Takvim (JS yuklu, veri onbellegi bos)
 *  - sonraki: "Sonraki hafta" (ag + cizim; hafta verisi onbellekte yok)
 *  - onceki: "Onceki hafta" (veri onbellekte; yalniz cizim maliyeti)
 * Takvimde yalniz hafta gorunumu vardir (gun/ay gorunumu yok): gorunum degisimi = hafta gezinmesi.
 */
test.skip(({ isMobile }) => isMobile, 'Masaustu olcumu');

const TEKRAR = Number(process.env.PERF_TEKRAR ?? 5);
const DERS = 200;
const BOLGE = 'section[aria-label*="haftasının"]';

interface Olcum {
  ms: number;
  /** `PERF_AYRINTI=1`: eylemden sonraki aglar (ad, baslangic, bitis; ms). */
  aglar?: string[];
  /** Ders listesi isteginin bittigi an (tiklamadan itibaren); fark = salt cizim. */
  agBitis: number;
}

/** Eylemi baslatir ve `adet` ders dugmesi (varsa `isaret` metniyle) cizilip boyanana kadar sureyi olcer. */
async function olc(
  page: Page,
  eylem: { link: string } | { etiket: string },
  isaret: string | null,
): Promise<Olcum> {
  return page.evaluate(
    ({ eylem: e, isaret: i, adet, bolge, ayrinti }) =>
      new Promise<{ ms: number; agBitis: number; aglar?: string[] }>((coz) => {
        const tamam = () => {
          const k = document.querySelector(bolge);
          if (!k) return false;
          return (
            k.querySelectorAll('ol button').length >= adet && (!i || k.textContent.includes(i))
          );
        };
        const t0 = performance.now();
        const bitir = () => {
          requestAnimationFrame(() =>
            setTimeout(() => {
              const ag = performance
                .getEntriesByType('resource')
                .filter((r) => r.name.includes('/dersler') && r.startTime >= t0 - 1)
                .map((r) => (r as PerformanceResourceTiming).responseEnd);
              const aglar = ayrinti
                ? (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
                    .filter((r) => r.startTime >= t0 - 1)
                    .map(
                      (r) =>
                        `${r.name.replace(location.origin, '').slice(0, 70)} ${(r.startTime - t0).toFixed(0)}-${(r.responseEnd - t0).toFixed(0)}`,
                    )
                : undefined;
              coz({
                ms: performance.now() - t0,
                agBitis: (ag.length ? Math.max(...ag) : t0) - t0,
                ...(aglar ? { aglar } : {}),
              });
            }, 0),
          );
        };
        const gozlem = new MutationObserver(() => {
          if (tamam()) {
            gozlem.disconnect();
            bitir();
          }
        });
        gozlem.observe(document.body, { subtree: true, childList: true, characterData: true });
        if ('link' in e) {
          const a = [...document.querySelectorAll('nav[aria-label="Ana menü"] a')].find(
            (x) => x.textContent.trim() === e.link,
          );
          (a as HTMLElement).click();
        } else {
          document.querySelector<HTMLElement>(`[aria-label="${e.etiket}"]`)?.click();
        }
      }),
    { eylem, isaret, adet: DERS, bolge: BOLGE, ayrinti: process.env.PERF_AYRINTI === '1' },
  );
}

for (const oran of ORANLAR) {
  test(`takvim 200 ders, CPU ${String(oran)}x`, async ({ page }) => {
    const kurum = await yogunGiris(page);
    await cpuYavasla(page, oran);
    const sonuc: Record<string, number[]> = { soguk: [], gecis: [], sonraki: [], onceki: [] };
    const ag: Record<string, number[]> = { soguk: [], gecis: [], sonraki: [], onceki: [] };

    for (let i = 0; i < TEKRAR; i++) {
      // gecis: Bugun -> Takvim (JS onbellekte, ders verisi yok).
      await page.goto(`/${kurum}/bugun`);
      await expect(
        page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Takvim' }),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      const g = await olc(page, { link: 'Takvim' }, null);
      sonuc.gecis?.push(g.ms);
      ag.gecis?.push(g.agBitis);
      if (g.aglar) raporla('gecis aglari', g.aglar);

      // sonraki / onceki hafta: ayni sayfada.
      const s = await olc(page, { etiket: 'Sonraki hafta' }, 'Yoğun ders h1-');
      sonuc.sonraki?.push(s.ms);
      ag.sonraki?.push(s.agBitis);
      const o = await olc(page, { etiket: 'Önceki hafta' }, 'Yoğun ders h0-');
      sonuc.onceki?.push(o.ms);
      ag.onceki?.push(o.agBitis);

      // soguk: tam sayfa yukleme (gezinme baslangicindan itibaren). Eski sayfa takvimde kalmasin diye bos sayfadan.
      await page.goto('about:blank');
      await page.goto(`/${kurum}/takvim`, { waitUntil: 'commit' });
      await page.waitForFunction(
        ({ adet, bolge }) => {
          const k = document.querySelector(bolge);
          if (!k || k.querySelectorAll('ol button').length < adet) return false;
          (window as unknown as { __soguk: number }).__soguk = performance.now();
          return true;
        },
        { adet: DERS, bolge: BOLGE },
        { polling: 'raf', timeout: 60_000 },
      );
      sonuc.soguk?.push(
        await page.evaluate(() => (window as unknown as { __soguk: number }).__soguk),
      );
    }

    const rapor = Object.fromEntries(
      Object.entries(sonuc).map(([k, v]) => [k, { ...ozetle(v), agP50: ozetle(ag[k] ?? []).p50 }]),
    );
    raporla(`takvim cpu=${String(oran)}x ders=${String(DERS)}`, rapor);

    // Sartname: 200 dersle acilista 300 ms. CPU yavaslatmasiz hem uygulama ici gecis hem soguk acilis butceyi
    // asmamali; 4x yavaslatma yalniz bilgi icindir (dusuk seviye cihaz tahmini).
    if (oran === 1) {
      expect(rapor.gecis?.p50 ?? Infinity).toBeLessThan(300);
      expect(rapor.soguk?.p50 ?? Infinity).toBeLessThan(300);
    }
  });
}
