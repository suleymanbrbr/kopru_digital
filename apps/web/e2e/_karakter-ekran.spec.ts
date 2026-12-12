import { expect, type Page } from '@playwright/test';

import { girisYap, durumluTest as test } from './yardimcilar';

const KLASOR = '../../docs/karakter/ekranlar';

async function giydirHepsi(page: Page) {
  for (let i = 0; i < 6; i++) {
    const dugme = page.getByRole('button', { name: /kostümünü giydir/ }).first();
    if ((await dugme.count()) === 0) break;
    await dugme.click();
    await page.waitForTimeout(400);
  }
}

test('karakter ekran goruntuleri', async ({ page }) => {
  test.skip(test.info().project.name !== 'masaustu', 'yalniz masaustu');
  await page.setViewportSize({ width: 1100, height: 900 });
  await girisYap(page, 'Atlas Etüt Merkezi');
  const kart = page.getByRole('region', { name: 'Yol arkadaşın' });
  await kart.getByRole('link', { name: 'Yol arkadaşını seç' }).click();
  await page.getByRole('radio', { name: /Dinamo/ }).check({ force: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${KLASOR}/web-secim-acik.png`, fullPage: false });
  await page.getByLabel('Yol arkadaşının adı').fill('Pamuk');
  await page.getByRole('button', { name: 'Bu arkadaşı seç' }).click();
  await expect(page.getByRole('heading', { name: 'Yuva', level: 1 })).toBeVisible();
  await giydirHepsi(page);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  for (const tema of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${KLASOR}/web-yuva-${tema === 'light' ? 'acik' : 'koyu'}.png`,
      fullPage: false,
    });
    await page
      .getByRole('heading', { name: 'Pamuk', level: 2 })
      .locator('xpath=ancestor::section[1]')
      .screenshot({
        path: `${KLASOR}/web-yuva-karti-${tema === 'light' ? 'acik' : 'koyu'}.png`,
      });
  }
});
