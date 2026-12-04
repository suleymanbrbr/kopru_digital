import { expect, test } from '@playwright/test';

import {
  GECIKME_KURUCU,
  cpuYavasla,
  DENEME_KURUMU,
  gecikmeleriAl,
  ORANLAR,
  ozetle,
  raporla,
  uzunGorevler,
  yogunGiris,
} from './yardimcilar';

/**
 * 30 ogrenciyle klavye ile toplu giris. Iki tablo:
 *  - yoklama (her ogrenci icin durum radyo grubu: Sag ok = "Gelmedi", Tab ile sonraki ogrenci)
 *  - deneme tablo girisi (her satirda tum Dogru/Yanlis hucreleri rakamla doldurulur, Tab ile ilerlenir)
 * Olculenler: tus basina gecikme (keydown -> bir sonraki boyama, p50/p95/maks), tum tabloyu doldurma suresi
 * (Playwright tus gonderme turu dahil: gercek kullanicidan hizli, ama gecikmeler uc uca toplanir) ve uzun
 * gorev (>50 ms) sayisi. Sartname: "30 ogrencinin tek denemesi tablo gorunumunde 10 dakikayi gecmez".
 */
test.skip(({ isMobile }) => isMobile, 'Masaustu olcumu');

const OGRENCI = 30;

for (const oran of ORANLAR) {
  test(`yoklama 30 ogrenci klavye girisi, CPU ${String(oran)}x`, async ({ page }) => {
    const kurum = await yogunGiris(page);
    await page.addInitScript(GECIKME_KURUCU);
    await page.goto(`/${kurum}/yoklama`);
    await cpuYavasla(page, oran);
    const satir = page.getByRole('listitem').filter({ hasText: '9-A Sınıfı' }).first();
    await satir.getByRole('button', { name: 'Yoklama al' }).click();
    const form = page.getByRole('dialog');
    await expect(form.getByRole('radiogroup')).toHaveCount(OGRENCI);

    const t0 = Date.now();
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('[role=radiogroup] input:checked')?.focus();
    });
    for (let i = 0; i < OGRENCI; i++) {
      await page.keyboard.press('ArrowRight'); // Geldi -> Gelmedi
      if (i < OGRENCI - 1) {
        // Sonraki ogrencinin radyo grubuna: "Not ekle" dugmesi + grup (Tab, Tab).
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
      }
    }
    const toplam = Date.now() - t0;
    await expect(form.getByRole('radio', { name: 'Gelmedi', checked: true })).toHaveCount(OGRENCI);

    const ok = ozetle(await gecikmeleriAl(page, 'ArrowRight'));
    const uzun = await uzunGorevler(page);
    raporla(`yoklama cpu=${String(oran)}x ogrenci=${String(OGRENCI)}`, {
      okGecikmesi: ok,
      tumTabloMs: toplam,
      uzunGorev: { adet: uzun.length, topMs: Math.round(uzun.reduce((a, b) => a + b, 0)) },
    });
    if (oran === 1) expect(ok.p95).toBeLessThan(100);
  });

  test(`deneme tablo girisi 30 ogrenci, CPU ${String(oran)}x`, async ({ page }) => {
    const kurum = await yogunGiris(page, DENEME_KURUMU);
    await page.addInitScript(GECIKME_KURUCU);
    await page.goto(`/${kurum}/denemeler`);
    await cpuYavasla(page, oran);
    await page.getByRole('tab', { name: 'Tablo girişi' }).click();
    await page.getByLabel('Grup', { exact: true }).selectOption({ label: '9-A Sınıfı' });
    const hucreler = page.locator('input[data-satir]');
    await expect(hucreler.first()).toBeVisible();
    const sutun = await page.locator('input[data-satir="0"]').count();
    await expect(page.locator(`input[data-sutun="0"]`)).toHaveCount(OGRENCI);

    await hucreler.first().focus();
    const t0 = Date.now();
    for (let satir = 0; satir < OGRENCI; satir++) {
      for (let s = 0; s < sutun; s++) {
        await page.keyboard.press(s % 2 === 0 ? '7' : '2'); // dogru 7, yanlis 2
        if (!(satir === OGRENCI - 1 && s === sutun - 1)) await page.keyboard.press('Tab');
      }
    }
    const toplam = Date.now() - t0;
    await expect(page.getByText(`${String(OGRENCI)} / ${String(OGRENCI)} öğrenci`)).toBeVisible();

    const rakam = ozetle(await gecikmeleriAl(page, 'rakam'));
    const uzun = await uzunGorevler(page);
    raporla(`deneme-tablo cpu=${String(oran)}x ogrenci=${String(OGRENCI)} hucre=${String(sutun)}`, {
      rakamGecikmesi: rakam,
      tumTabloMs: toplam,
      tusSayisi: OGRENCI * sutun * 2 - 1,
      uzunGorev: { adet: uzun.length, topMs: Math.round(uzun.reduce((a, b) => a + b, 0)) },
    });
    if (oran === 1) expect(rakam.p95).toBeLessThan(100);
  });
}
