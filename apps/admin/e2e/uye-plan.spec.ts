import { expect, test } from '@playwright/test';

import { DESTEK_TELEFON, girisYap, ikinciAdimKur, menuGit, panelAc, sifirla } from './yardimcilar';

test.beforeEach(async ({ page }) => {
  await sifirla(page);
});

test('kurum detayı: üye listesi süzülür, maskeli telefon gösterilir, listeden taklit başlatılır', async ({
  page,
}) => {
  await panelAc(page);
  await page.getByRole('link', { name: 'Ege Işık Dershanesi' }).click();

  const kart = page.getByRole('region', { name: 'Üye listesi' });
  const tablo = kart.getByRole('region', { name: 'Kurum üyeleri' });
  await expect(tablo.getByRole('row')).not.toHaveCount(1);
  // Telefon maskeli, e-posta yok
  await expect(tablo.getByText(/\*\*\*/).first()).toBeVisible();
  await expect(tablo.getByText('@')).toHaveCount(0);

  // Rol süzgeci
  await kart.getByLabel('Rol', { exact: true }).selectOption('ogretmen');
  await expect(tablo.getByRole('cell', { name: 'Öğretmen' }).first()).toBeVisible();
  await expect(tablo.getByRole('cell', { name: 'Öğrenci', exact: true })).toHaveCount(0);

  // Ad araması (rol süzgeciyle birlikte): ilk öğretmenin adının bir parçasıyla yalnız o kalır
  const ilkAd = (await tablo.getByRole('row').nth(1).getByRole('cell').first().innerText()).trim();
  const arama = kart.getByLabel('Ada göre ara');
  await arama.fill('x');
  await expect(kart.getByText('En az 2 harf yazın.')).toBeVisible();
  await arama.fill(ilkAd.slice(0, 4).toLocaleUpperCase('tr'));
  await expect(tablo.getByRole('cell', { name: ilkAd }).first()).toBeVisible();
  await arama.fill('yokboyleisim');
  await expect(tablo.getByRole('cell', { name: ilkAd })).toHaveCount(0);
  await arama.fill('');

  // Sayfalama: öğrenci listesi 50'den uzun değilse düğme yok, uzunsa "Daha fazla" var
  await kart.getByLabel('Rol', { exact: true }).selectOption('');
  const dahaFazla = kart.getByRole('button', { name: 'Daha fazla göster' });
  if (await dahaFazla.isVisible()) {
    const once = await tablo.getByRole('row').count();
    await dahaFazla.click();
    await expect.poll(() => tablo.getByRole('row').count()).toBeGreaterThan(once);
  }

  // Listeden bir öğretmeni taklit et
  await kart.getByLabel('Rol', { exact: true }).selectOption('ogretmen');
  const ilk = tablo.getByRole('button', { name: /^Taklit et: / }).first();
  const etiket = (await ilk.getAttribute('aria-label')) ?? '';
  const ad = etiket.replace('Taklit et: ', '');
  await ilk.click();
  const pencere = page.getByRole('dialog');
  await expect(pencere.getByText(`Taklit edilecek üye: ${ad} (Öğretmen)`)).toBeVisible();
  await pencere.getByLabel(/Neden/).fill('Üye listesinden seçilen hedef');
  await pencere.getByRole('button', { name: 'Taklidi başlat' }).click();
  await expect(page).toHaveURL(/\/taklit$/);
  await expect(page.getByRole('heading', { name: 'Taklit oturumu başladı' })).toBeVisible();
  await page.getByRole('button', { name: 'Taklidi sonlandır' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Taklidi sonlandır' }).click();
  await expect(page.getByText('Taklit oturumu sonlandırıldı.')).toBeVisible();

  // Denetim: üye listesi ve taklit
  await menuGit(page, 'Denetim kayıtları');
  const denetim = page.getByRole('region', { name: 'Denetim kayıtları' });
  await expect(denetim.getByText('platform.uyelik_listele').first()).toBeVisible();
});

test('plan listesi: ürün kodu yaz, aynı kodu başka plana verme çakışması, sil; denetimde görünür', async ({
  page,
}) => {
  await panelAc(page);
  await menuGit(page, 'Planlar');
  await expect(page.getByRole('heading', { name: 'Planlar', level: 1 })).toBeVisible();
  const tablo = page.getByRole('region', { name: 'Plan listesi' });
  await expect(tablo.getByRole('row', { name: /Ekip.*ekip.*1.*Pasif/ })).toBeVisible();
  await expect(tablo.getByText('Tanımlı değil').first()).toBeVisible();

  const duzenle = async (ad: string, apple: string | null, google: string | null) => {
    await tablo.getByRole('button', { name: `Ürün kodlarını düzenle: ${ad}` }).click();
    const pencere = page.getByRole('dialog');
    if (apple !== null) await pencere.getByLabel('App Store ürün kodu').fill(apple);
    if (google !== null) await pencere.getByLabel('Google Play ürün kodu').fill(google);
    await pencere.getByLabel(/Neden/).fill('Mağaza ürünü tanımlandı');
    return pencere;
  };

  // Kayıt: geçersiz kod engellenir, geçerli kod tüm sürümlere yazılır
  let pencere = await duzenle('Ekip v2', 'boşluklu kod', null);
  await expect(pencere.getByText('Ürün kodu geçersiz.')).toBeVisible();
  await expect(pencere.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
  await pencere.getByLabel('App Store ürün kodu').fill('com.kopru.ekip.aylik');
  await pencere.getByLabel('Google Play ürün kodu').fill('ekip_aylik');
  await pencere.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tablo.getByText('com.kopru.ekip.aylik')).toHaveCount(2); // v2 (aktif) ve v1 (pasif)
  await expect(tablo.getByText('ekip_aylik')).toHaveCount(2);

  // Çakışma: aynı ürün kodu başka plana verilemez
  pencere = await duzenle('Kurum v1', 'com.kopru.ekip.aylik', null);
  await pencere.getByRole('button', { name: 'Kaydet' }).click();
  await expect(pencere.getByRole('alert')).toBeVisible();
  await pencere.getByRole('button', { name: 'Vazgeç' }).click();

  // Silme: boş alan kodu siler
  pencere = await duzenle('Ekip v2', '', null);
  await pencere.getByRole('button', { name: 'Kaydet' }).click();
  await expect(tablo.getByText('com.kopru.ekip.aylik')).toHaveCount(0);
  await expect(tablo.getByText('ekip_aylik')).toHaveCount(2);

  await menuGit(page, 'Denetim kayıtları');
  const denetim = page.getByRole('region', { name: 'Denetim kayıtları' });
  await expect(denetim.getByText('platform.plan_magaza_kodlari').first()).toBeVisible();
  await expect(denetim.getByText('platform.plan_listele').first()).toBeVisible();
});

test('plan listesi: destek rolü okur, düzenleme düğmesi yoktur', async ({ page }) => {
  await girisYap(page, DESTEK_TELEFON);
  await ikinciAdimKur(page);
  await menuGit(page, 'Planlar');
  await expect(page.getByText(/Destek rolü planları yalnızca okuyabilir/)).toBeVisible();
  const tablo = page.getByRole('region', { name: 'Plan listesi' });
  await expect(tablo.getByRole('row').nth(1)).toBeVisible();
  await expect(tablo.getByRole('button')).toHaveCount(0);
});
