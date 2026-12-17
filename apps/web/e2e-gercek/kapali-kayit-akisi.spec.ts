import { mkdirSync, readFileSync } from 'node:fs';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { adAdiminiGec } from './yardimcilar';

/**
 * Kapali kayit (ADR 0012), web tarafi. Onkosul: `apps/admin/scripts/kapali-kayit-akis.sh` (admin akisi once kurumu
 * olusturur; `GERCEK_DURUM_DOSYASI`). Api: `KURUM_ACMA=platform`, `GIRIS_IZIN_LISTESI=zorunlu`, `SMS_SAGLAYICI=demo`.
 * Ortam: `GERCEK_DEMO_KOD`, `GERCEK_OGRETMEN`, `GERCEK_OGRENCI`, `GERCEK_YANLIS` (+90... 10 hane), `GERCEK_YABANCI`
 * (davetsiz, uyeliksiz), `GERCEK_EKRAN_DIZINI`.
 */
test.describe.configure({ mode: 'serial' });

const ortam = (ad: string): string => {
  const v = process.env[ad];
  if (!v) throw new Error(`${ad} tanımlı değil`);
  return v;
};
const yerel = (tel: string) => (tel.startsWith('+90') ? tel.slice(3) : tel);
const EKRAN = process.env.GERCEK_EKRAN_DIZINI ?? 'docs/ekranlar';
mkdirSync(EKRAN, { recursive: true });
let sayac = 0;
async function ekran(page: Page, ad: string) {
  sayac += 1;
  await page.screenshot({
    path: `${EKRAN}/${String(sayac).padStart(2, '0')}-${ad}.png`,
    fullPage: true,
  });
}

async function girisDene(page: Page, telefon: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(yerel(telefon));
  await page.getByRole('button', { name: 'Kod gönder' }).click();
}

async function demoKodlaGir(page: Page, telefon: string) {
  await girisDene(page, telefon);
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(ortam('GERCEK_DEMO_KOD'));
}

async function kvkkVarsaOnayla(page: Page) {
  await page.waitForURL(/\/(kvkk|kurum-sec|[0-9a-f-]{36}\/.*|davet\/.+)$/, { timeout: 30_000 });
  if (page.url().endsWith('/kvkk')) {
    await page.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
    await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
    await adAdiminiGec(page);
  }
}

async function davetEt(page: Page, kurumId: string, sayfa: string, telefon: string) {
  await page.goto(`/${kurumId}/${sayfa}`);
  await page.getByRole('button', { name: 'Davet oluştur' }).click();
  const pencere = page.getByRole('dialog');
  // Telefonsuz ve e-postasiz gonderilemez (baglanti kanali dahil).
  await pencere.getByRole('button', { name: 'Daveti oluştur' }).click();
  await expect(
    pencere.getByText(/Telefon ya da e-postadan en az birini yaz/).first(),
  ).toBeVisible();
  await pencere.getByLabel('Telefon').fill(yerel(telefon));
  await ekran(page, `davet-formu-${sayfa}`);
  await pencere.getByRole('button', { name: 'Daveti oluştur' }).click();
  const kutu = page.locator('#davet-baglantisi');
  await expect(kutu).toBeVisible();
  const baglanti = await kutu.inputValue();
  expect(baglanti).toMatch(/\/davet\/.{20,}$/);
  await page.getByRole('button', { name: 'Tamam' }).click();
  return baglanti;
}

async function yeniSayfa(browser: Browser) {
  const baglam = await browser.newContext({ locale: 'tr-TR' });
  return baglam.newPage();
}

test('sahip girer, Kurumunu kur yok, telefonlu davetler; davetliler girip kabul eder; yabancı giremez', async ({
  page,
  browser,
}) => {
  const { kurumId, kurumAdi, sahip } = JSON.parse(
    readFileSync(ortam('GERCEK_DURUM_DOSYASI'), 'utf8'),
  ) as { kurumId: string; kurumAdi: string; sahip: string };
  const ogretmen = ortam('GERCEK_OGRETMEN');
  const ogrenci = ortam('GERCEK_OGRENCI');
  const yanlis = ortam('GERCEK_YANLIS');
  const yabanci = ortam('GERCEK_YABANCI');

  // 1) Platformdan atanan sahip kodla girer (etkin uyelik = giris izni kaynagi b).
  await demoKodlaGir(page, sahip);
  await kvkkVarsaOnayla(page);
  await page.goto('/kurum-sec');
  await expect(page.getByRole('button', { name: new RegExp(kurumAdi.slice(0, 20)) })).toBeVisible();
  // 6) Kendi kurumunu kur secenegi gorunmez; dogrudan adres de form gostermez.
  await expect(page.getByRole('link', { name: /kurumunu oluştur/i })).toHaveCount(0);
  await ekran(page, 'kurum-sec-sahip-kurumunu-kur-yok');
  await page.goto('/kurum-olustur');
  await expect(page.getByRole('heading', { name: 'Kurumunu kendin kuramazsın' })).toBeVisible();
  await ekran(page, 'kurum-olustur-kapali');

  // 3) Telefona bagli baglanti davetleri (ogretmen ve ogrenci).
  const ogretmenBaglantisi = await davetEt(page, kurumId, 'ogretmenler', ogretmen);
  const ogrenciBaglantisi = await davetEt(page, kurumId, 'ogrenciler', ogrenci);
  await ekran(page, 'davet-listesi');

  // 4) Davetli ogretmen: bekleyen davet giris izni verir; uyeligi yokken "davet iste" mesaji ve kur butonu yok.
  const o = await yeniSayfa(browser);
  await demoKodlaGir(o, ogretmen);
  await kvkkVarsaOnayla(o);
  await o.goto('/kurum-sec');
  await expect(o.getByText('Henüz bir kuruma eklenmedin')).toBeVisible();
  await expect(o.getByRole('link', { name: /kurumunu oluştur/i })).toHaveCount(0);
  await ekran(o, 'davetli-uyeliksiz-kurum-sec');
  await o.goto(ogretmenBaglantisi);
  await expect(
    o.getByRole('heading', { name: `${kurumAdi} kurumuna davet edildin` }),
  ).toBeVisible();
  await o.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(o).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  await ekran(o, 'ogretmen-kabul-etti');

  // Davetli ogrenci
  const s = await yeniSayfa(browser);
  await demoKodlaGir(s, ogrenci);
  await kvkkVarsaOnayla(s);
  await s.goto(ogrenciBaglantisi);
  await s.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(s).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);

  // Baska telefonla giris yapan (yanlis) ogrenci baglantisini acar: telefon uyusmuyor.
  // `yanlis` icin ayri bir bekleyen davet gerekir (giris izni kaynagi c).
  const ek = await davetEt(page, kurumId, 'ogrenciler', yanlis);
  expect(ek).not.toBe(ogrenciBaglantisi);
  const y = await yeniSayfa(browser);
  await demoKodlaGir(y, yanlis);
  await kvkkVarsaOnayla(y);
  const yeniDavet = await davetEt(page, kurumId, 'ogretmenler', ogretmen.replace(/.$/, '9'));
  await y.goto(yeniDavet);
  await y.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(
    y.getByText(/başka bir telefon numarası ya da e-posta adresi için gönderilmiş/),
  ).toBeVisible();
  await ekran(y, 'davet-telefon-uyusmuyor');

  // 5) Daveti ve uyeligi olmayan numara giris yapamaz.
  const b = await yeniSayfa(browser);
  await girisDene(b, yabanci);
  await expect(b.getByText('Bu numara şu an giriş için tanımlı değil.')).toBeVisible();
  await ekran(b, 'yabanci-giris-reddedildi');
});
