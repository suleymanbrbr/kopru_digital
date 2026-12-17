import { mkdirSync } from 'node:fs';

import { expect, type Browser, type Page } from '@playwright/test';

import { adAdiminiGec } from './yardimcilar';

/**
 * Rol yolculugu (kapali kayit + e-posta + demo SMS yigini) icin ortak yardimcilar: ortam, ekran goruntusu,
 * Mailpit, telefon/e-posta girisi, KVKK ve ad adimlari. Onkosul: `apps/admin/scripts/rol-yolculugu-akis.sh`.
 */
export const ortam = (ad: string): string => {
  const v = process.env[ad];
  if (!v) throw new Error(`${ad} tanımlı değil`);
  return v;
};

export const yerelTelefon = (tel: string): string => (tel.startsWith('+90') ? tel.slice(3) : tel);

const EKRAN = process.env.GERCEK_EKRAN_DIZINI ?? 'docs/ekranlar/rol-yolculugu';
mkdirSync(EKRAN, { recursive: true });
let sayac = 0;
/** `<EKRAN>/web-NN-<rol>-<ad>.png` (sira numarasi cagri sirasina gore). */
export async function ekran(page: Page, rol: string, ad: string, tamSayfa = true): Promise<void> {
  sayac += 1;
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${EKRAN}/web-${String(sayac).padStart(2, '0')}-${rol}-${ad}.png`,
    fullPage: tamSayfa,
  });
}

const rastgele = (): number => Math.floor(Math.random() * 250);

export async function yeniSayfa(browser: Browser, genislik = 1280): Promise<Page> {
  const baglam = await browser.newContext({
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    viewport: { width: genislik, height: 900 },
    // Her kisi ayri bir istemci gibi (OTP hiz siniri IP basinadir; web XFF'yi api'ye iletir).
    extraHTTPHeaders: { 'x-forwarded-for': `10.${rastgele()}.${rastgele()}.${rastgele() + 1}` },
  });
  return baglam.newPage();
}

interface Posta {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function postalar(adres: string, konu: string): Promise<Posta[]> {
  const yanit = await fetch(`${ortam('GERCEK_MAILPIT_URL')}/api/v1/messages?limit=200`);
  const { messages } = (await yanit.json()) as { messages: Posta[] };
  return messages.filter(
    (m) =>
      m.To.some((a) => a.Address.toLowerCase() === adres.toLowerCase()) && m.Subject.includes(konu),
  );
}

export async function postaSayisi(adres: string, konu: string): Promise<number> {
  return (await postalar(adres, konu)).length;
}

/** Mailpit'te adrese giden, `konu` iceren en yeni postanin metni (`oncekiSayi`dan fazlasi gelene kadar bekler). */
export async function postaMetni(adres: string, konu: string, oncekiSayi = 0): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    const uygun = await postalar(adres, konu);
    const son = uygun[0];
    if (uygun.length > oncekiSayi && son) {
      const ayrinti = await fetch(`${ortam('GERCEK_MAILPIT_URL')}/api/v1/message/${son.ID}`);
      return ((await ayrinti.json()) as { Text: string }).Text;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Mailpit'te ${adres} icin "${konu}" postasi bulunamadi`);
}

/** KVKK (varsa) ve ad adimini gecer; ardindan davet ya da kurum ekranlarindan birine ulasilir. */
export async function kvkkVeAdAdimi(page: Page, ad?: string): Promise<void> {
  await page.waitForURL(/\/(kvkk|ad|kurum-sec|[0-9a-f-]{36}\/.*|davet\/.+)$/, { timeout: 30_000 });
  if (page.url().endsWith('/kvkk')) {
    await page.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
    await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
  }
  await adAdiminiGec(page, ad);
}

/** Telefon + sabit demo kod (SMS_SAGLAYICI=demo). */
export async function telefonlaGir(page: Page, telefon: string): Promise<void> {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(yerelTelefon(telefon));
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(ortam('GERCEK_DEMO_KOD'));
}

/** E-posta sekmesi: kod Mailpit'ten okunur. */
export async function epostaIleGir(page: Page, adres: string): Promise<void> {
  const once = await postaSayisi(adres, 'giriş kodu');
  await page.goto('/giris');
  await page.getByRole('tab', { name: 'E-posta' }).click();
  await page.getByLabel('E-posta adresin').fill(adres);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await expect(page.getByText(`${adres} adresine 6 haneli bir kod gönderdik`)).toBeVisible();
  const kod = /\b(\d{6})\b/.exec(await postaMetni(adres, 'giriş kodu', once))?.[1];
  expect(kod, 'postada 6 haneli kod olmali').toBeDefined();
  await page.getByLabel('E-postana gelen 6 haneli kodu gir').fill(kod ?? '');
}

/** Giris sonrasi kurum secimi gerekiyorsa kurumu secer; panel (`/<kurum>/bugun`) acilana dek bekler. */
export async function kurumaGir(page: Page, kurumAdi: string): Promise<void> {
  await page.waitForURL(/\/(kurum-sec|[0-9a-f-]{36}\/bugun)$/, { timeout: 30_000 });
  if (page.url().endsWith('/kurum-sec')) {
    await page.getByRole('button', { name: new RegExp(kurumAdi.slice(0, 20)) }).click();
  }
  await expect(page).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
}

export const menu = (page: Page) => page.getByRole('navigation', { name: 'Ana menü' });

export async function menuGit(page: Page, baglanti: string, baslik?: string): Promise<void> {
  await menu(page).getByRole('link', { name: baglanti, exact: true }).click();
  if (baslik) await expect(page.getByRole('heading', { name: baslik, level: 1 })).toBeVisible();
}

/** Tarayicida bir defter sayfasi benzeri JPEG uretir (canvas). */
export async function sahteFotograf(page: Page, yazi: string): Promise<Buffer> {
  const b64 = await page.evaluate((metin) => {
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 1200;
    const x = c.getContext('2d');
    if (!x) return '';
    x.fillStyle = '#fbfaf3';
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#c9d6ee';
    for (let y = 120; y < 1200; y += 80) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(1600, y);
      x.stroke();
    }
    x.fillStyle = '#222';
    x.font = '70px Georgia, serif';
    x.fillText(metin, 100, 220);
    x.fillText('2x + 5 = 17', 100, 420);
    x.fillText('2x = 12  ->  x = 6', 100, 620);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1] ?? '';
  }, yazi);
  return Buffer.from(b64, 'base64');
}

/** Gecerli, kucuk bir PDF (duyuru eki icin). */
export const PDF = Buffer.from(
  '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF\n',
);
