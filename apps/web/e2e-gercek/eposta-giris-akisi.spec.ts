import { mkdirSync, readFileSync } from 'node:fs';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { adAdiminiGec } from './yardimcilar';

/**
 * E-posta kodu girisi (ADR 0004, 2026-12-17), web tarafi. Onkosul: `apps/admin/scripts/eposta-giris-akis.sh`
 * (admin spec'i once kurumu e-postayla atanan yoneticiyle acar). Api: `EPOSTA_SAGLAYICI=smtp` (Mailpit),
 * `KURUM_ACMA=platform`, `GIRIS_IZIN_LISTESI=zorunlu`, `SMS_SAGLAYICI=demo`.
 * Ortam: `GERCEK_DURUM_DOSYASI`, `GERCEK_MAILPIT_URL`, `GERCEK_DEMO_KOD`, `GERCEK_RUN`, `GERCEK_EKRAN_DIZINI`.
 */
test.describe.configure({ mode: 'serial' });

const ortam = (ad: string): string => {
  const v = process.env[ad];
  if (!v) throw new Error(`${ad} tanımlı değil`);
  return v;
};
const EKRAN = process.env.GERCEK_EKRAN_DIZINI ?? 'docs/ekranlar';
mkdirSync(EKRAN, { recursive: true });
let sayac = 0;
async function ekran(page: Page, ad: string) {
  sayac += 1;
  await page.screenshot({
    path: `${EKRAN}/web-${String(sayac).padStart(2, '0')}-${ad}.png`,
    fullPage: true,
  });
}

interface Posta {
  ID: string;
  Created: string;
  Subject: string;
  To: { Address: string }[];
}

/** Mailpit'te adrese giden, `konu` iceren en yeni postanin metni (gelene kadar bekler). */
async function postaMetni(adres: string, konu: string, oncekiSayi = 0): Promise<string> {
  const taban = ortam('GERCEK_MAILPIT_URL');
  for (let i = 0; i < 40; i += 1) {
    const yanit = await fetch(`${taban}/api/v1/messages?limit=200`);
    const { messages } = (await yanit.json()) as { messages: Posta[] };
    const uygun = messages.filter(
      (m) =>
        m.To.some((a) => a.Address.toLowerCase() === adres.toLowerCase()) &&
        m.Subject.includes(konu),
    );
    if (uygun.length > oncekiSayi) {
      const son = uygun[0];
      if (!son) throw new Error('posta yok');
      const ayrinti = await fetch(`${taban}/api/v1/message/${son.ID}`);
      return ((await ayrinti.json()) as { Text: string }).Text;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Mailpit'te ${adres} icin "${konu}" postasi bulunamadi`);
}

async function postaSayisi(adres: string, konu: string): Promise<number> {
  const { messages } = (await (
    await fetch(`${ortam('GERCEK_MAILPIT_URL')}/api/v1/messages?limit=200`)
  ).json()) as { messages: Posta[] };
  return messages.filter(
    (m) =>
      m.To.some((a) => a.Address.toLowerCase() === adres.toLowerCase()) && m.Subject.includes(konu),
  ).length;
}

async function epostaKoduIste(page: Page, adres: string) {
  await page.goto('/giris');
  await page.getByRole('tab', { name: 'E-posta' }).click();
  await page.getByLabel('E-posta adresin').fill(adres);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
}

/** E-posta kodunu ister, Mailpit'ten okur, girer. */
async function epostaIleGir(page: Page, adres: string) {
  const once = await postaSayisi(adres, 'giriş kodu');
  await epostaKoduIste(page, adres);
  await expect(page.getByText(`${adres} adresine 6 haneli bir kod gönderdik`)).toBeVisible();
  const metin = await postaMetni(adres, 'giriş kodu', once);
  const kod = /\b(\d{6})\b/.exec(metin)?.[1];
  expect(kod, 'postada 6 haneli kod olmali').toBeDefined();
  expect(metin).not.toMatch(/\+90|Mehmet|Hoca/);
  await page.getByLabel('E-postana gelen 6 haneli kodu gir').fill(kod ?? '');
}

async function kvkkVarsaOnayla(page: Page, ad?: string) {
  await page.waitForURL(/\/(kvkk|ad|kurum-sec|[0-9a-f-]{36}\/.*|davet\/.+)$/, { timeout: 30_000 });
  if (page.url().endsWith('/kvkk')) {
    await page.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
    await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
  }
  await adAdiminiGec(page, ad);
}

async function telefonlaGir(page: Page, telefon: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(telefon.replace('+90', ''));
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(ortam('GERCEK_DEMO_KOD'));
}

async function yeniSayfa(browser: Browser) {
  const baglam = await browser.newContext({ locale: 'tr-TR' });
  return baglam.newPage();
}

test('e-posta kodu: yönetici girer, öğretmeni e-postayla, öğrenciyi telefonla davet eder; yabancı reddedilir; telefonlu kullanıcı e-posta ekleyip aynı hesaba girer', async ({
  page,
  browser,
}) => {
  const { kurumId, kurumAdi, yonetici } = JSON.parse(
    readFileSync(ortam('GERCEK_DURUM_DOSYASI'), 'utf8'),
  ) as { kurumId: string; kurumAdi: string; yonetici: string };
  const run = ortam('GERCEK_RUN');
  const ogretmen = `ogretmen-${run}@ornek.test`;
  const yabanci = `yabanci-${run}@ornek.test`;
  const ogrenciTel = `+9055${run.padStart(8, '3').slice(-8)}`;

  // Giriş ekranı: Telefon / E-posta seçici (e-posta yalnız sunucu açıkken görünür).
  await page.goto('/giris');
  await expect(page.getByRole('tab', { name: 'E-posta' })).toBeVisible();
  await ekran(page, 'giris-telefon-sekmesi');
  await page.getByRole('tab', { name: 'E-posta' }).click();
  await expect(page.getByLabel('E-posta adresin')).toBeVisible();
  await ekran(page, 'giris-eposta-sekmesi');

  // 2) Yönetici (admin e-postayla atadı) kodu Mailpit'ten alıp girer.
  await epostaIleGir(page, yonetici);
  await ekran(page, 'kod-ekrani');
  await kvkkVarsaOnayla(page, 'Mehmet Müdür');
  await page.goto('/kurum-sec');
  await expect(page.getByRole('button', { name: new RegExp(kurumAdi.slice(0, 20)) })).toBeVisible();

  // 3) Öğretmeni e-postayla davet eder (bağlantı postayla gider).
  await page.goto(`/${kurumId}/ogretmenler`);
  await page.getByRole('button', { name: 'Davet oluştur' }).click();
  const pencere = page.getByRole('dialog');
  await pencere.getByRole('button', { name: 'Daveti oluştur' }).click();
  await expect(
    pencere.getByText('Telefon ya da e-postadan en az birini yaz.').first(),
  ).toBeVisible();
  await pencere.getByRole('radio', { name: 'E-posta' }).check();
  await pencere.getByLabel('E-posta (isteğe bağlı)').fill(ogretmen);
  await pencere.getByLabel('Ad (isteğe bağlı)').fill('Ayşe Öğretmen');
  await ekran(page, 'davet-formu-eposta');
  await pencere.getByRole('button', { name: 'Daveti oluştur' }).click();
  await expect(page.locator('#davet-baglantisi')).toBeVisible();
  await page.getByRole('button', { name: 'Tamam' }).click();

  // Öğrenciyi telefonla davet eder.
  await page.goto(`/${kurumId}/ogrenciler`);
  await page.getByRole('button', { name: 'Davet oluştur' }).click();
  const p2 = page.getByRole('dialog');
  await p2.getByLabel('Telefon').fill(ogrenciTel.replace('+90', ''));
  await p2.getByRole('button', { name: 'Daveti oluştur' }).click();
  const ogrenciBaglantisi = await page.locator('#davet-baglantisi').inputValue();
  await page.getByRole('button', { name: 'Tamam' }).click();

  // 4) Öğretmen: davet postasındaki bağlantıyı açar, e-posta koduyla girer, kabul eder.
  const o = await yeniSayfa(browser);
  const davetPostasi = await postaMetni(ogretmen, 'davet');
  const baglanti = /(http:\/\/localhost:\d+\/davet\/\S+)/.exec(davetPostasi)?.[1];
  expect(baglanti, 'davet postasinda baglanti olmali').toBeDefined();
  await o.goto(baglanti ?? '');
  await expect(o).toHaveURL(/\/giris/);
  await o.getByRole('tab', { name: 'E-posta' }).click();
  await epostaIleGir(o, ogretmen);
  // Girişten sonra KVKK/ad adımları, ardından davet sayfasına dönülür.
  await kvkkVarsaOnayla(o, 'Ayşe Öğretmen');
  if (!o.url().includes('/davet/')) await o.goto(baglanti ?? '');
  await expect(
    o.getByRole('heading', { name: `${kurumAdi} kurumuna davet edildin` }),
  ).toBeVisible();
  await ekran(o, 'ogretmen-davet-sayfasi');
  await o.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(o).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  await ekran(o, 'ogretmen-kabul-etti');

  // 5) Davetsiz, üyeliksiz başka bir adres giriş yapamaz.
  const y = await yeniSayfa(browser);
  await epostaKoduIste(y, yabanci);
  await expect(y.getByText('Bu e-posta adresi şu an giriş için tanımlı değil.')).toBeVisible();
  await ekran(y, 'yabanci-eposta-reddedildi');

  // 6) Telefonla davetli öğrenci girer, kabul eder, Hesabım'da e-posta ekleyip doğrular, e-postayla aynı hesaba girer.
  const s = await yeniSayfa(browser);
  await telefonlaGir(s, ogrenciTel);
  await kvkkVarsaOnayla(s, 'Deniz Öğrenci');
  await s.goto(ogrenciBaglantisi);
  await s.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(s).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  const ogrenciEposta = `ogrenci-${run}@ornek.test`;
  await s.goto(`/${kurumId}/ayarlar/hesabim`);
  await s.getByLabel('E-posta adresin').fill(ogrenciEposta);
  await s.getByRole('button', { name: 'Doğrulama bağlantısı gönder' }).click();
  await expect(s.getByTestId('eposta-durum')).toBeVisible();
  const dogrulamaPostasi = await postaMetni(ogrenciEposta, '');
  const dogrulamaBaglantisi = /(https?:\/\/\S+eposta-dogrula\S*)/.exec(dogrulamaPostasi)?.[1];
  expect(dogrulamaBaglantisi, 'dogrulama postasinda baglanti olmali').toBeDefined();
  await s.goto(dogrulamaBaglantisi ?? '');
  await expect(s.getByText('E-posta adresin doğrulandı')).toBeVisible();
  await ekran(s, 'ogrenci-eposta-dogrulandi');
  const benTel = (await (
    await s.request.get('/api/hesap/ben')
  )
    .json()
    .catch(() => null)) as unknown;
  void benTel;

  // Çıkış yapıp e-postayla girer: aynı hesap (aynı kurum üyeliği, Deniz Öğrenci).
  const e = await yeniSayfa(browser);
  await epostaIleGir(e, ogrenciEposta);
  await kvkkVarsaOnayla(e);
  await e.goto('/kurum-sec');
  await expect(e.getByRole('button', { name: new RegExp(kurumAdi.slice(0, 20)) })).toBeVisible();
  await e.goto(`/${kurumId}/ayarlar/hesabim`);
  await expect(
    e.locator('input[value="Deniz Öğrenci"]').or(e.getByText('Deniz Öğrenci').first()).first(),
  ).toBeVisible();
  await ekran(e, 'ayni-hesap-eposta-ile');
});
