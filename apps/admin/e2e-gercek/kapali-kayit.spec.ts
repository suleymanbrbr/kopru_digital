import { writeFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { ekran, ikinciAdimKur, ortam } from './yardimcilar';

/**
 * Kapali kayit modeli (ADR 0012), platform tarafi: gercek api (`KURUM_ACMA=platform`,
 * `GIRIS_IZIN_LISTESI=zorunlu`, `SMS_SAGLAYICI=demo`). Giris sabit demo koduyla yapilir (`GERCEK_DEMO_KOD`).
 * Ortam: `GERCEK_YONETICI` (platform yoneticisi), `GERCEK_SAHIP`, `GERCEK_UYE` (+90...), `GERCEK_DURUM_DOSYASI`
 * (kurum kimligini web akisina aktarmak icin). Onkosul: `scripts/kapali-kayit-akis.sh`.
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

async function nedenleOnayla(page: Page, dugme: string) {
  const pencere = page.getByRole('dialog');
  await pencere.getByLabel(/Neden/).fill('Kapalı kayıt uçtan uca denemesi (otomatik)');
  await pencere.getByRole('button', { name: dugme, exact: true }).click();
}

test('platform yöneticisi: kurum oluştur, üye yönetimi, son yönetici koruması, taklit', async ({
  page,
}) => {
  const sahip = ortam('GERCEK_SAHIP');
  const uye = ortam('GERCEK_UYE');
  const kurumAdi = `Kapalı Kayıt Dershanesi ${String(Date.now() % 100000)}`;

  await demoKodlaGir(page, ortam('GERCEK_YONETICI'));
  await ikinciAdimKur(page);

  // --- Kurum oluştur ---
  await page.getByRole('button', { name: 'Kurum oluştur' }).click();
  const pencere = page.getByRole('dialog');
  await pencere.getByLabel('Kurum adı').fill(kurumAdi);
  await pencere.getByLabel('Atanacak kişinin telefonu').fill(sahip);
  await pencere.getByLabel('Görünen ad (isteğe bağlı)').fill('Kurum Sahibi');
  await ekran(page, 'kurum-olustur-form', { tamSayfa: false });
  await pencere.getByRole('button', { name: 'Kurumu oluştur' }).click();
  await expect(pencere.getByText('Kurum oluşturuldu.')).toBeVisible();
  await expect(pencere.getByText(/yeni bir hesap açıldı/)).toBeVisible();
  await ekran(page, 'kurum-olusturuldu', { tamSayfa: false });
  await pencere.getByRole('link', { name: 'Kurum sayfasını aç' }).click();
  await expect(page.getByRole('heading', { name: kurumAdi, level: 1 })).toBeVisible();
  const kurumId = /\/kurumlar\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  expect(kurumId).not.toBe('');
  writeFileSync(
    ortam('GERCEK_DURUM_DOSYASI'),
    JSON.stringify({ kurumId, kurumAdi, sahip }, null, 2),
  );
  await ekran(page, 'kurum-detay-yeni');

  // --- Kurum bilgisi düzenle ---
  await page.getByRole('button', { name: 'Düzenle' }).click();
  await page.getByRole('dialog').getByLabel('Kurum adı').fill(`${kurumAdi} (Merkez)`);
  await nedenleOnayla(page, 'Kaydet');
  await expect(page.getByRole('heading', { name: `${kurumAdi} (Merkez)`, level: 1 })).toBeVisible();
  // Web akisi kurum adini basliklarda arar: yeniden adlandirilmis ad durum dosyasina yazilir.
  writeFileSync(
    ortam('GERCEK_DURUM_DOSYASI'),
    JSON.stringify({ kurumId, kurumAdi: `${kurumAdi} (Merkez)`, sahip }, null, 2),
  );

  // --- Üye ekle (kullanıcı yok: oluşturulur) ---
  await page.getByRole('button', { name: 'Üye ekle' }).click();
  const ekle = page.getByRole('dialog');
  await ekle.getByLabel('Telefon').fill(uye);
  await ekle.getByLabel('Rol').selectOption('ogretmen');
  await ekle.getByLabel('Görünen ad (isteğe bağlı)').fill('Ayşe Demir');
  await ekle.getByLabel(/Neden/).fill('Kapalı kayıt uçtan uca denemesi (otomatik)');
  await ekran(page, 'uye-ekle-form', { tamSayfa: false });
  await ekle.getByRole('button', { name: 'Üyeyi ekle' }).click();
  await expect(ekle.getByText('Üye eklendi.')).toBeVisible();
  await ekle.getByRole('button', { name: 'Kapat' }).last().click();
  const satir = page.getByRole('row', { name: /Ayşe Demir/ });
  await expect(satir).toBeVisible();
  await expect(satir.getByText('Öğretmen')).toBeVisible();
  await ekran(page, 'uye-eklendi');

  // --- Rol değiştir: öğretmen -> yönetici ---
  await page.getByRole('button', { name: 'Rolü değiştir: Ayşe Demir' }).click();
  await page.getByRole('dialog').getByLabel('Yeni rol').selectOption('yonetici');
  await nedenleOnayla(page, 'Rolü değiştir');
  await expect(page.getByRole('row', { name: /Ayşe Demir/ }).getByText('Yönetici')).toBeVisible();
  await ekran(page, 'rol-degisti');

  // --- Pasifleştir (askıya al) ---
  await page.getByRole('button', { name: 'Pasifleştir: Ayşe Demir' }).click();
  await ekran(page, 'pasiflestir-onay', { tamSayfa: false });
  await nedenleOnayla(page, 'Pasifleştir');
  await expect(page.getByRole('row', { name: /Ayşe Demir/ }).getByText('Askıda')).toBeVisible();
  await ekran(page, 'pasiflestirildi');

  // --- Son yönetici koruması: tek etkin sahip çıkarılamaz (yönetici askıda) ---
  await page.getByRole('button', { name: 'Çıkar: Kurum Sahibi' }).click();
  await nedenleOnayla(page, 'Çıkar');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/son|en az bir/i);
  await ekran(page, 'son-yonetici-engeli', { tamSayfa: false });
  await page.getByRole('dialog').getByRole('button', { name: 'Vazgeç' }).click();
  // sahip hâlâ aktif
  await expect(page.getByRole('row', { name: /Kurum Sahibi/ }).getByText('Aktif')).toBeVisible();

  // --- Yeniden etkinleştir ve öğretmen rolüne al ---
  await page.getByRole('button', { name: 'Etkinleştir: Ayşe Demir' }).click();
  await nedenleOnayla(page, 'Etkinleştir');
  await expect(page.getByRole('row', { name: /Ayşe Demir/ }).getByText('Aktif')).toBeVisible();
  await page.getByRole('button', { name: 'Rolü değiştir: Ayşe Demir' }).click();
  await page.getByRole('dialog').getByLabel('Yeni rol').selectOption('ogretmen');
  await nedenleOnayla(page, 'Rolü değiştir');
  await expect(page.getByRole('row', { name: /Ayşe Demir/ }).getByText('Öğretmen')).toBeVisible();

  // --- Taklit: yeni kurumda çalışıyor ---
  await page.getByRole('button', { name: 'Taklit başlat' }).click();
  await page.getByRole('dialog').getByLabel(/Neden/).fill('Yeni kurumda taklit denemesi');
  await page.getByRole('dialog').getByRole('button', { name: 'Taklidi başlat' }).click();
  await expect(page).toHaveURL(/\/taklit$/);
  await page.getByRole('button', { name: 'Kimlik (hesap/ben)' }).click();
  await expect(page.getByLabel('Sonuç')).toContainText('kullanici');
  // Sahip henüz giriş yapıp KVKK metnini onaylamadığından kiracı okumaları `riza_gerekli` döner (beklenen).
  await page.getByRole('button', { name: 'Etkin modüller' }).click();
  await expect(page.getByText(/KVKK aydınlatma metnini onaylamanız/)).toBeVisible();
  await ekran(page, 'taklit-yeni-kurum');
  await page.getByRole('button', { name: 'Taklidi sonlandır' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Taklidi sonlandır' }).click();
  await expect(page.getByText('Etkin taklit oturumu yok.')).toBeVisible();

  // --- Denetim kaydı ---
  await page
    .getByRole('navigation', { name: 'Ana gezinme' })
    .getByRole('link', { name: 'Denetim kayıtları' })
    .click();
  await expect(page.getByText('platform.kurum_olustur').first()).toBeVisible();
  await expect(page.getByText('platform.uyelik_ekle').first()).toBeVisible();
  await ekran(page, 'denetim-kapali-kayit');
});
