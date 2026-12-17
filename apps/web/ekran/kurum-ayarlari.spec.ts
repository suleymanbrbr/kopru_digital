import { expect, test, type Page } from '@playwright/test';

/**
 * Yonetici "Kurum" sayfasi (mock modu): acik/koyu tema. `pnpm ekran` ile uretilir
 * (calisan mock `pnpm start` gerekir; `E2E_MOCK_PORT` ile port degisir).
 */
const klasor = 'docs/ekranlar/kurum';

async function giris(page: Page, kurum: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill('532 123 45 67');
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill('123456');
  await expect(page).toHaveURL(/\/kvkk$/);
  await page.getByRole('checkbox').click();
  await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
  await page.getByRole('button', { name: new RegExp(kurum) }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

for (const tema of ['light', 'dark'] as const) {
  test(`kurum ayarlari ${tema}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: tema,
      locale: 'tr-TR',
    });
    const page = await context.newPage();
    await giris(page, 'Mavi Kule');
    await page.goto('/kurum-mavi/kurum');
    await expect(page.getByLabel('Kurum adı')).toHaveValue(/^Mavi Kule/);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${klasor}/kurum-ayarlari-${tema}.png`, fullPage: true });

    // Gecersiz renk: alana bagli hata.
    await page.getByLabel('Vurgu rengi').fill('mor');
    await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
    await expect(page.getByText(/#RRGGBB biçiminde olmalı \(örneğin/)).toBeVisible();
    await page.screenshot({ path: `${klasor}/kurum-ayarlari-hata-${tema}.png`, fullPage: true });

    // Kaydetme akisi birim testlerindedir: BFF su an kurum PATCH'ini gecirmiyor (hesap-vekil.ts).
    await context.close();
  });
}
