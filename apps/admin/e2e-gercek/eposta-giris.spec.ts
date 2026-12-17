import { writeFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { ekran, ikinciAdimKur, ortam } from './yardimcilar';

/**
 * E-posta kodu girisi (ADR 0004, 2026-12-17), platform tarafi: yonetici telefon OTP + TOTP ile girer, kurumu
 * e-postayla atanan yoneticiyle acar ve kuruma e-postayla ek bir uye ekler. Onkosul: `scripts/eposta-giris-akis.sh`.
 * Ortam: `GERCEK_YONETICI`, `GERCEK_DEMO_KOD`, `GERCEK_RUN`, `GERCEK_DURUM_DOSYASI`.
 */
test.describe.configure({ mode: 'serial' });

async function demoKodlaGir(page: Page, telefon: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numarası').fill(telefon);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  const kodAlani = page.getByLabel('SMS ile gelen 6 haneli kod');
  await expect(kodAlani).toBeVisible();
  await kodAlani.fill(ortam('GERCEK_DEMO_KOD'));
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/dogrulama$/);
}

test('platform yöneticisi: kurumu e-postayla atanan yöneticiyle açar, e-postayla üye ekler', async ({
  page,
}) => {
  const run = ortam('GERCEK_RUN');
  const yonetici = `mudur-${run}@ornek.test`;
  const kurumAdi = `E-posta Giriş Dershanesi ${run.slice(0, 5)}`;

  await demoKodlaGir(page, ortam('GERCEK_YONETICI'));
  await ikinciAdimKur(page);

  // --- Kurum oluştur: e-posta ile ---
  await page.getByRole('button', { name: 'Kurum oluştur' }).click();
  const pencere = page.getByRole('dialog');
  await pencere.getByLabel('Kurum adı').fill(kurumAdi);
  await pencere.getByLabel('Giriş yöntemi').selectOption('eposta');
  await pencere.getByLabel('Atanacak kişinin e-postası').fill(yonetici);
  await pencere.getByLabel('Atanacak kişinin rolü').selectOption('yonetici');
  await pencere.getByLabel('Görünen ad (isteğe bağlı)').fill('Mehmet Müdür');
  await ekran(page, 'kurum-olustur-eposta', { tamSayfa: false });
  await pencere.getByRole('button', { name: 'Kurumu oluştur' }).click();
  await expect(pencere.getByText('Kurum oluşturuldu.')).toBeVisible();
  await expect(pencere.getByText(/yeni bir hesap açıldı/)).toBeVisible();
  await pencere.getByRole('link', { name: 'Kurum sayfasını aç' }).click();
  await expect(page.getByRole('heading', { name: kurumAdi, level: 1 })).toBeVisible();
  const kurumId = /\/kurumlar\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  expect(kurumId).not.toBe('');
  await expect(page.getByRole('row', { name: /Mehmet Müdür/ })).toContainText('@');
  await ekran(page, 'kurum-detay-eposta-uye');

  // --- Kuruma üye ekle: e-posta ile ---
  await page.getByRole('button', { name: 'Üye ekle' }).click();
  const ekle = page.getByRole('dialog');
  await ekle.getByLabel('Giriş yöntemi').selectOption('eposta');
  await ekle.getByLabel('E-posta').fill(`yardimci-${run}@ornek.test`);
  await ekle.getByLabel('Rol').selectOption('ogretmen');
  await ekle.getByLabel('Görünen ad (isteğe bağlı)').fill('Yardımcı Hoca');
  await ekle.getByLabel(/Neden/).fill('E-posta girişi uçtan uca denemesi (otomatik)');
  await ekran(page, 'uye-ekle-eposta', { tamSayfa: false });
  await ekle.getByRole('button', { name: 'Üyeyi ekle' }).click();
  await expect(ekle.getByText('Üye eklendi.')).toBeVisible();
  await ekle.getByRole('button', { name: 'Kapat' }).last().click();
  await expect(page.getByRole('row', { name: /Yardımcı Hoca/ })).toBeVisible();
  await ekran(page, 'uye-eklendi-eposta');

  writeFileSync(
    ortam('GERCEK_DURUM_DOSYASI'),
    JSON.stringify(
      { kurumId, kurumAdi, yonetici, yardimci: `yardimci-${run}@ornek.test` },
      null,
      2,
    ),
  );
});
