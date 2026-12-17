import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';

import { girisYap, test } from './yardimcilar';

/**
 * Yonetici "Siniflar" sayfasi (mock modda). Mock veri sunucu surecinde ortaktir; test kendi
 * olusturdugu benzersiz adli sinifla calisir ve yalniz masaustu projesinde kosar.
 */
test.skip(({ isMobile }) => isMobile, 'Durumlu mock veri: yalniz masaustu projesi');

test('sahip: sinif olusturur, kademeye gore listede gorur ve detaya gecer', async ({ page }) => {
  await girisYap(page, 'Kuzey Yıldızı Akademi');
  await page
    .getByRole('navigation', { name: 'Ana menü' })
    .getByRole('link', { name: 'Sınıflar' })
    .click();
  await expect(page.getByRole('heading', { name: 'Sınıflar', level: 1 })).toBeVisible();

  // Mock sinif: 9. kademede, atanmis ogretmeniyle; sinif olmayan gruplar listelenmez.
  const dokuz = page.getByRole('region', { name: /9\. Sınıf/ });
  await expect(dokuz.getByRole('link', { name: /9-A Sınıfı/ })).toBeVisible();
  await expect(dokuz.getByText('Matematik · Burcu Tekin')).toBeVisible();
  await expect(page.getByText('Matematik Etüdü')).toHaveCount(0);
  await expect(page.getByText('LGS Hazırlık Grubu')).toHaveCount(0);
  // Arsivdekiler varsayilan olarak gizli, anahtarla gorunur.
  await expect(page.getByText('Eski Yaz Kampı')).toHaveCount(0);

  const sonuc = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(sonuc.violations.map((v) => v.id)).toEqual([]);

  const ad = `6-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  await page.getByRole('button', { name: 'Sınıf oluştur' }).first().click();
  const pencere = page.getByRole('dialog');
  await pencere.getByLabel('Sınıf adı').fill(ad);
  await pencere.getByLabel('Kademe (isteğe bağlı)').selectOption({ label: '6. Sınıf' });
  await pencere.getByRole('button', { name: 'Sınıf oluştur' }).click();
  await expect(page.getByText(`"${ad}" sınıfı oluşturuldu.`)).toBeVisible();

  const alti = page.getByRole('region', { name: /6\. Sınıf/ });
  await alti.getByRole('link', { name: new RegExp(ad) }).click();
  await expect(page).toHaveURL(/\/kurum-[a-z]+\/gruplar\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: ad, level: 1 })).toBeVisible();
});
