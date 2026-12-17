import { mkdirSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import {
  benzersizTelefon,
  epostaDogrulandiMi,
  kurumOlustur,
  ortamSorunu,
  otpSiniriniTemizle,
  sonOtpKodu,
} from './yardimcilar';

/**
 * Kimlik ve ilk giris deneyimi (Ö3, K2, K10, Hesabim e-posta) gercek api'ye karsi.
 * E-posta dogrulama baglantisi icin api `EPOSTA_SAGLAYICI=smtp` (Mailpit) ile calismalidir; `log` saglayicisinda
 * baglanti loga yazilmaz. `EKRAN_KAYDET=<dizin>` ekran goruntulerini yazar.
 */
test.describe.configure({ mode: 'serial' });

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
let atlamaNedeni: string | null = null;
test.beforeAll(async () => {
  atlamaNedeni = await ortamSorunu();
});
test.beforeEach(async () => {
  test.skip(atlamaNedeni !== null, atlamaNedeni ?? '');
  await otpSiniriniTemizle();
  await new Promise((coz) => setTimeout(coz, 8000));
});

const dizin = process.env.EKRAN_KAYDET;
if (dizin) mkdirSync(dizin, { recursive: true });
async function goruntu(page: Page, ad: string) {
  if (dizin) await page.screenshot({ path: `${dizin}/${ad}.png`, fullPage: true });
}

async function otpGiris(page: Page, telefon: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(telefon);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(await sonOtpKodu(telefon));
}

async function kvkkOnayla(page: Page) {
  await expect(page).toHaveURL(/\/kvkk$/, { timeout: 30_000 });
  await page.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
  await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
}

test('ad adimi zorunlu, davet onizlemesi kurum ve rolu gosterir, e-posta eklenip dogrulanir, katilim kodu 404 vermez', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const kurumAdi = `Kimlik Kurumu ${String(Date.now()).slice(-5)}`;
  const yanitlar404: string[] = [];
  page.on('response', (y) => {
    if (y.status() === 404) yanitlar404.push(y.url());
  });

  // 1) Sahip: giris -> KVKK -> zorunlu ad adimi (bos gonderilemez) -> kurum secimi.
  const telefon = benzersizTelefon();
  await otpGiris(page, telefon);
  await kvkkOnayla(page);
  await expect(page).toHaveURL(/\/ad$/);
  await expect(page.getByRole('heading', { name: 'Sana nasıl hitap edelim?' })).toBeVisible();
  await goruntu(page, 'ad-adimi');
  await page.getByLabel('Adın ve soyadın').fill('A');
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page.getByText('Ad en az 2 karakter olmalı.')).toBeVisible();
  await page.getByLabel('Adın ve soyadın').fill('Selin Kaya');
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page).toHaveURL(/\/kurum-sec$/, { timeout: 20_000 });
  await kurumOlustur(telefon, kurumAdi);
  await page.reload();
  // Ad bir kez sorulur: yenilemeden sonra ad adimi yeniden cikmaz.
  await expect(page).toHaveURL(/\/kurum-sec$/);
  await page.getByRole('button', { name: new RegExp(kurumAdi) }).click();
  await expect(page).toHaveURL(/\/([0-9a-f-]{36})\/bugun$/, { timeout: 60_000 });

  // 2) K2: kodsuz sinif acilinca katilim kodu ucu 404 donmez.
  await page.getByRole('link', { name: 'Gruplar' }).first().click();
  await page.getByRole('button', { name: 'Grup oluştur' }).first().click();
  const pencere = page.getByRole('dialog');
  await pencere.getByLabel('Grup adı').fill('5-B Sınıfı');
  await pencere.getByLabel('Tür').selectOption({ label: 'Sınıf' });
  await pencere.getByRole('button', { name: 'Grup oluştur' }).click();
  await page.getByRole('link', { name: /5-B Sınıfı/ }).click();
  await expect(page.getByText('Etkin kod yok')).toBeVisible();
  expect(yanitlar404.filter((u) => u.includes('katilim-kodu'))).toEqual([]);
  await goruntu(page, 'grup-kodsuz');

  // 3) K10: davet onizlemesi (kurum + rol) ve ad adimi oturumsuz davetli icin.
  await page.getByRole('link', { name: 'Öğrenciler' }).first().click();
  await page.getByRole('button', { name: 'Davet oluştur' }).click();
  const davetli = benzersizTelefon();
  const davetPenceresi = page.getByRole('dialog');
  await davetPenceresi.getByLabel('Telefon').fill(davetli);
  await davetPenceresi.getByLabel('Ad (isteğe bağlı)').fill('Deniz Yıldız');
  await davetPenceresi.getByRole('button', { name: 'Daveti oluştur' }).click();
  const baglanti = await page.locator('#davet-baglantisi').inputValue();
  await page.getByRole('button', { name: 'Tamam' }).click();

  const baglam = await browser.newContext({ locale: 'tr-TR' });
  const c = await baglam.newPage();
  await c.goto(baglanti);
  await expect(c).toHaveURL(/\/giris$/);
  await otpGiris(c, davetli);
  await kvkkOnayla(c);
  await expect(c).toHaveURL(/\/ad$/);
  // Davet ad tasidigi icin alan onceden dolu gelir (yalniz daveti alan telefonla giren icin).
  await expect(c.getByLabel('Adın ve soyadın')).toHaveValue('Deniz Yıldız');
  await c.getByRole('button', { name: 'Devam et' }).click();
  await expect(c).toHaveURL(/\/davet\/.+$/);
  await expect(
    c.getByRole('heading', { name: `${kurumAdi} kurumuna davet edildin` }),
  ).toBeVisible();
  await expect(c.getByText('Öğrenci olarak katılacaksın')).toBeVisible();
  await goruntu(c, 'davet-onizleme');
  await c.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(c).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/, { timeout: 60_000 });
  await baglam.close();

  // 4) Hesabim: e-posta ekle, Mailpit'ten baglantiyi al, dogrula.
  const eposta = `kimlik${String(Date.now())}@ornek.test`;
  const kurumYolu = /^(.*\/[0-9a-f-]{36})\//.exec(page.url())?.[1] ?? '';
  await page.goto(`${kurumYolu}/ayarlar/hesabim`);
  await expect(page.getByRole('heading', { name: 'E-posta adresim' })).toBeVisible();
  await page.getByLabel('E-posta adresin').fill(eposta);
  await goruntu(page, 'hesabim-eposta-ekle');
  await page.getByRole('button', { name: 'Doğrulama bağlantısı gönder' }).click();
  await expect(page.getByText('Doğrulanmadı')).toBeVisible();
  await goruntu(page, 'hesabim-eposta-bekliyor');
  let dogrulamaBaglantisi = '';
  for (let i = 0; i < 20 && !dogrulamaBaglantisi; i += 1) {
    const arama = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${eposta}`)}`,
    );
    const { messages } = (await arama.json()) as { messages?: { ID: string }[] };
    const id = messages?.[0]?.ID;
    if (id) {
      const ileti = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      dogrulamaBaglantisi =
        /https?:\/\/\S*eposta-dogrula\?belirtec=\S+/.exec(ileti.Text)?.[0] ?? '';
    }
    if (!dogrulamaBaglantisi) await new Promise((coz) => setTimeout(coz, 250));
  }
  expect(dogrulamaBaglantisi).not.toBe('');
  expect(await epostaDogrulandiMi(eposta)).toBe(false);
  await page.goto(dogrulamaBaglantisi);
  await expect.poll(() => epostaDogrulandiMi(eposta)).toBe(true);
});
