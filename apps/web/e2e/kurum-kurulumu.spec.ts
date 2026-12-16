import { expect } from '@playwright/test';

import { test, yeniKullaniciGirisi } from './yardimcilar';

/**
 * Mock modda kurum kurulumu (onboarding): kurumsuz yeni kullanici -> kurum olustur -> kurum paneli.
 * Mock yeni kullanici her seferinde farkli telefonla acilir; durum kullaniciya ozeldir.
 */
test.describe('kurum kurulumu', () => {
  test('yeni hoca: kurum olusturur ve panele ulasir', async ({ page }) => {
    await yeniKullaniciGirisi(page);
    await expect(page.getByText('Henüz hiçbir kurumda üyeliğin yok')).toBeVisible();

    await page.getByRole('link', { name: 'Kendi kurumunu oluştur' }).first().click();
    await expect(page).toHaveURL(/\/kurum-olustur$/);

    // Eksik form: hatalar gorunur, kurum olusmaz.
    await page.getByRole('button', { name: 'Kurumu oluştur' }).click();
    await expect(page.getByText('Nasıl çalıştığını seç.')).toBeVisible();
    await expect(page.getByText('Adını yaz.', { exact: true })).toBeVisible();
    await expect(page.getByText('Kurum adını yaz.', { exact: true })).toBeVisible();

    await page.getByRole('radio', { name: /Birebir ders veriyorum/ }).check();
    await page.getByLabel('Adın').fill('Ayşe Hoca');
    // Kurum adi oneri olarak dolar ve duzenlenebilir.
    await expect(page.getByLabel('Kurum adı')).toHaveValue('Ayşe Hoca – Özel Ders');
    await page.getByRole('radio', { name: /Koçluk yapıyorum/ }).check();
    await expect(page.getByLabel('Kurum adı')).toHaveValue('Ayşe Hoca – Koçluk');
    await page.getByLabel('Kurum adı').fill('Ayşe Hoca Matematik Atölyesi');
    // Elle yazilan ad, tur degisince ezilmez.
    await page.getByRole('radio', { name: /Grup dersleri veriyorum/ }).check();
    await expect(page.getByLabel('Kurum adı')).toHaveValue('Ayşe Hoca Matematik Atölyesi');

    await page.getByRole('button', { name: 'Kurumu oluştur' }).click();
    await expect(page).toHaveURL(/\/kurum-[a-z]+\/bugun$/);
    // Yeni kurumun ana sayfasinda "ilk ogrenciyi ekle" hizli eylemi var.
    await expect(page.getByTestId('bugun-hizli-eylemler')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Öğrenci ekle' })).toBeVisible();
    await expect(page.getByText('Ayşe Hoca Matematik Atölyesi').first()).toBeAttached();
  });

  test('kurum turu secilirse oneri bos ve kurum adi zorunlu', async ({ page }) => {
    await yeniKullaniciGirisi(page);
    await page.goto('/kurum-olustur');
    await page.getByRole('radio', { name: /Kurum ya da dershane yönetiyorum/ }).check();
    await page.getByLabel('Adın').fill('Mehmet Yılmaz');
    await expect(page.getByLabel('Kurum adı')).toHaveValue('');
    await page.getByRole('button', { name: 'Kurumu oluştur' }).click();
    await expect(page.getByText('Kurum adını yaz.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/kurum-olustur$/);
  });
});
