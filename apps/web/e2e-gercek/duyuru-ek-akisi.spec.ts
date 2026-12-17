import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { benzersizTelefon, ortamSorunu, otpSiniriniTemizle, sonOtpKodu } from './yardimcilar';
import { api, belirtecAl, rizaKabul } from './yardimcilar-operasyon';

/**
 * Gercek `api` + `bildirim` + `medya` (+ worker'lar, ayri NATS, S3) ile duyuru eksikleri: yonetici web'de kademe
 * hedefi secer, yayin oncesi gercek alici sayisini gorur, PDF ek yukler (presigned PUT -> hazir) ve yayinlar ->
 * kademedeki ogrenci duyuruyu ve ekini gorur, imzali adresten gercekten indirir; kademesiz ogrenci gormez ->
 * yonetici okuyanlari adlariyla gorur (tek toplu istek). `EKRAN_KAYDET=<dizin>` goruntu yazar.
 * Ortam: `API_URL`, `MEDYA_URL`, `BILDIRIM_URL`, `API_ADMIN_DATABASE_URL`, `BILDIRIM_ADMIN_DATABASE_URL`.
 */

const BILDIRIM_URL = process.env.BILDIRIM_URL ?? 'http://localhost:4002';
const MEDYA_URL = process.env.MEDYA_URL ?? 'http://localhost:4003';
const BILDIRIM_ADMIN_DB_URL =
  process.env.BILDIRIM_ADMIN_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5433/bildirim';

let atlamaNedeni: string | null = null;
test.beforeAll(async () => {
  atlamaNedeni = await ortamSorunu();
  for (const [ad, url] of [
    ['bildirim', BILDIRIM_URL],
    ['medya', MEDYA_URL],
  ] as const) {
    if (atlamaNedeni !== null) break;
    try {
      const y = await fetch(`${url}/ready`, { signal: AbortSignal.timeout(3000) });
      if (!y.ok) atlamaNedeni = `${ad} ${url} /ready ${String(y.status)} dondu`;
    } catch {
      atlamaNedeni = `${ad} ${url} adresine ulasilamadi`;
    }
  }
  if (atlamaNedeni === null) await otpSiniriniTemizle();
});

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'trailer<</Root 1 0 R/Size 4>>\n%%EOF\n',
);

async function telefonlaGir(telefon: string) {
  await api('/auth/otp/gonder', { govde: { telefon } });
  const kod = await sonOtpKodu(telefon);
  const { oturum_belirteci: oturum } = await api<{ oturum_belirteci: string }>(
    '/auth/otp/dogrula',
    { govde: { telefon, kod } },
  );
  const ilk = await belirtecAl(oturum);
  await rizaKabul(ilk);
  return { oturum, ilk };
}

async function davetliKatil(telefon: string, davetBelirteci: string, kurumId: string) {
  const { oturum, ilk } = await telefonlaGir(telefon);
  const { uyelik_id: uyelikId } = await api<{ uyelik_id: string }>('/v1/hesap/davetler/kabul', {
    belirtec: ilk,
    govde: { belirtec: davetBelirteci },
  });
  return { uyelikId, belirtec: await belirtecAl(oturum, kurumId) };
}

async function kopyalarHazir(kurumId: string, kademeId: string): Promise<void> {
  const sql = postgres(BILDIRIM_ADMIN_DB_URL, { max: 1 });
  try {
    for (let i = 0; i < 120; i += 1) {
      const [k] = await sql<{ n: number }[]>`
        select count(*)::int as n from bildirim.uyelik_kopyalari
         where kurum_id = ${kurumId} and kademe_id = ${kademeId} and durum = 'aktif'`;
      if (k?.n === 2) return;
      await new Promise((coz) => setTimeout(coz, 500));
    }
    throw new Error('hesap olaylari bildirim kopyalarina ulasmadi');
  } finally {
    await sql.end({ timeout: 1 });
  }
}

async function girisYap(page: Page, telefon: string, kurumAdi: string) {
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(telefon);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(await sonOtpKodu(telefon));
  await page.waitForURL(/\/(kurum-sec|[0-9a-f-]{36}\/bugun)$/);
  await page.waitForURL(/\/[0-9a-f-]{36}\/bugun$/, { timeout: 20_000 }).catch(async () => {
    // Yuk altinda yonlendirme gecikebilir; yalniz hala kurum secim sayfasindaysa kurum adina tikla.
    if (page.url().endsWith('/kurum-sec')) {
      await page.getByRole('button', { name: new RegExp(kurumAdi) }).click();
    }
  });
  await expect(page).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/, { timeout: 30_000 });
}

test('gercek api + bildirim + medya: kademe hedefi, alici sayisi, PDF ek, okuyan adlari', async ({
  browser,
}) => {
  test.skip(atlamaNedeni !== null, atlamaNedeni ?? '');
  test.setTimeout(900_000);
  const dizin = process.env.EKRAN_KAYDET;
  const goruntu = async (p: Page, ad: string, tam = false) => {
    if (!dizin) return;
    await p.mouse.move(0, 0);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${dizin}/${ad}.png`, fullPage: tam });
  };

  const sahipTel = benzersizTelefon();
  const ogr1Tel = benzersizTelefon();
  const ogr2Tel = benzersizTelefon();
  const ogr3Tel = benzersizTelefon();
  const ek = sahipTel.slice(-6);
  const kurumAdi = `Duyuru Ek Kurumu ${ek}`;
  const sahip0 = await telefonlaGir(sahipTel);
  const { kurum } = await api<{ kurum: { id: string } }>('/v1/hesap/kurumlar', {
    belirtec: sahip0.ilk,
    govde: { ad: kurumAdi, tur: 'kurum' },
  });
  const kurumId = kurum.id;
  const sahip = await belirtecAl(sahip0.oturum, kurumId);
  const h = `/v1/hesap/kurumlar/${kurumId}`;
  const kademeler = await api<{ kademeler: { id: string; ad: string }[] }>(`${h}/kademeler`, {
    belirtec: sahip,
    yontem: 'GET',
  });
  const k1 = kademeler.kademeler[0];
  if (!k1) throw new Error('kademe yok');
  const davet = (hedefAd: string, telefon: string, kademeId?: string) =>
    api<{ belirtec: string }>(`${h}/davetler`, {
      belirtec: sahip,
      govde: {
        kanal: 'baglanti',
        rol: 'ogrenci',
        hedef_ad: hedefAd,
        telefon: `+90${telefon}`,
        ...(kademeId ? { kademe_id: kademeId } : {}),
      },
    });
  const ogr1Adi = `Deniz Yılmaz ${ek}`;
  const ogr2Adi = `Mert Kaya ${ek}`;
  await davetliKatil(ogr1Tel, (await davet(ogr1Adi, ogr1Tel, k1.id)).belirtec, kurumId);
  await davetliKatil(ogr2Tel, (await davet(ogr2Adi, ogr2Tel, k1.id)).belirtec, kurumId);
  await davetliKatil(ogr3Tel, (await davet(`Kademesiz ${ek}`, ogr3Tel)).belirtec, kurumId);
  await kopyalarHazir(kurumId, k1.id);

  const baslik = `Deneme programı ${ek}`;
  const goz = {
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    viewport: { width: 1280, height: 900 },
  };

  // --- Yonetici: kademe hedefi + alici sayisi + PDF ek + yayin ---------------------------------------
  const sahipCtx = await browser.newContext(goz);
  const sahipSayfa = await sahipCtx.newPage();
  await girisYap(sahipSayfa, sahipTel, kurumAdi);
  await sahipSayfa
    .getByRole('navigation', { name: 'Ana menü' })
    .getByRole('link', { name: 'Duyurular' })
    .click();
  await sahipSayfa.getByRole('button', { name: 'Yeni duyuru' }).first().click();
  const form = sahipSayfa.getByRole('dialog', { name: 'Yeni duyuru' });
  await form.getByLabel('Başlık').fill(baslik);
  await form.getByLabel('Metin').fill('Aralık deneme programı ekte. Başarılar!');
  await form.getByLabel('Kime gidecek?').selectOption('kademe');
  await form.getByLabel('Kademe', { exact: true }).selectOption({ label: k1.ad });
  await expect(form.getByTestId('duyuru-alici-sayisi')).toHaveText('Bu duyuru 2 kişiye gidecek.');
  await form.getByTestId('ek-girdisi').setInputFiles({
    name: 'deneme-programi.pdf',
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await expect(form.getByText('Yüklendi', { exact: true })).toBeVisible({ timeout: 60_000 });
  await goruntu(sahipSayfa, 'duyuru-formu-kademe-ek');
  await form.getByRole('button', { name: 'Yayınla' }).click();
  const onay = sahipSayfa.getByRole('alertdialog', { name: 'Duyuru yayınlansın mı?' });
  await expect(onay).toContainText('Alıcı sayısı: 2.');
  await goruntu(sahipSayfa, 'duyuru-yayin-onayi');
  await onay.getByRole('button', { name: 'Yayınla' }).click();
  await expect(
    sahipSayfa.getByRole('status').filter({ hasText: /Duyuru yayınlandı/ }),
  ).toBeVisible();

  // --- Ogrenci 1: duyuruyu ve ekini gorur, gercek indirir -------------------------------------------
  const ogrCtx = await browser.newContext(goz);
  const ogr = await ogrCtx.newPage();
  await girisYap(ogr, ogr1Tel, kurumAdi);
  await ogr
    .getByRole('navigation', { name: 'Ana menü' })
    .getByRole('link', { name: 'Duyurular' })
    .click();
  await ogr.getByRole('link', { name: new RegExp(baslik) }).click();
  await expect(ogr).toHaveURL(/\/duyurular\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const duyuruUrl = ogr.url();
  const ekBolumu = ogr.getByTestId('duyuru-ekleri');
  await expect(ekBolumu).toContainText('deneme-programi.pdf');
  const baglanti = ekBolumu.getByRole('link', { name: /dosyasını aç/ });
  await expect(baglanti).toHaveCount(1, { timeout: 45_000 });
  const href = (await baglanti.getAttribute('href')) ?? '';
  const indirme = await ogr.request.get(href);
  expect(indirme.status()).toBe(200);
  expect((await indirme.body()).subarray(0, 4).toString()).toBe('%PDF');
  await goruntu(ogr, 'duyuru-detay-ek-ogrenci', true);

  // --- Kademesiz ogrenci duyuruyu gormez ------------------------------------------------------------
  const ogr3Ctx = await browser.newContext(goz);
  const o3 = await ogr3Ctx.newPage();
  await girisYap(o3, ogr3Tel, kurumAdi);
  await o3
    .getByRole('navigation', { name: 'Ana menü' })
    .getByRole('link', { name: 'Duyurular' })
    .click();
  await expect(o3.getByRole('link', { name: new RegExp(baslik) })).toHaveCount(0);

  // --- Yonetici: okuyanlar adlariyla (tek toplu istek) -----------------------------------------------
  const adIstekleri: string[] = [];
  sahipSayfa.on('request', (r) => {
    if (r.url().includes('/uyelikler/adlar')) adIstekleri.push(r.url());
  });
  await sahipSayfa.goto(duyuruUrl);
  await sahipSayfa.getByRole('button', { name: 'Okuyanları göster' }).click();
  await expect(sahipSayfa.getByTestId('duyuru-okuyanlar')).toContainText(ogr1Adi);
  expect(adIstekleri.length).toBe(1);
  await goruntu(sahipSayfa, 'duyuru-okuyanlar-adlar', true);
});
