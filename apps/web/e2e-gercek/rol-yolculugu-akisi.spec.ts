import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import {
  PDF,
  ekran,
  epostaIleGir,
  kurumaGir,
  kvkkVeAdAdimi,
  menu,
  menuGit,
  ortam,
  postaMetni,
  sahteFotograf,
  telefonlaGir,
  yeniSayfa,
  yerelTelefon,
} from './yardimcilar-rol';

/**
 * Rol yolculugu, GERCEK yigin (api + motivasyon + bildirim + medya + worker'lar, NATS, S3, Mailpit; kapali kayit,
 * izin listesi zorunlu, SMS demo): kurum yoneticisi (sahip) -> ogretmen -> ogrenci. Admin tarafi once kurumu
 * acar (`GERCEK_DURUM_DOSYASI`). Onkosul: `apps/admin/scripts/rol-yolculugu-akis.sh`.
 *
 * Yonetici: ogretmeni telefonla, ogrenciyi e-postayla, toplu davet; sinif, atama, paket satisi, profil,
 * arsiv, duyuru. Ogretmen: davet kabul (ad adimi), ders, yoklama, odev, odev inceleme, soruya cevap, ekli duyuru.
 * Ogrenci: davet kabul, fotografli odev teslimi, fotografli soru, bildirim kutusu (NATS uzerinden gercek bildirim).
 * Testler sirayla calisir; durum `GERCEK_DURUM_DOSYASI` yaninda `.yolculuk.json`'a yazilir (tek tek yeniden denemek icin).
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);
// Web, onundeki proxy'nin gordugu istemci IP'sini api'ye iletir (WEB_GUVENILEN_PROXY_SAYISI=1); sahip her sayfa icin ayri IP.
test.use({ actionTimeout: 20_000, extraHTTPHeaders: { 'x-forwarded-for': '10.77.0.1' } });

interface Durum {
  kurumId: string;
  kurumAdi: string;
  sahip: string;
  run: string;
  ogretmenTel: string;
  ogrenciAEposta: string;
  ogrenciBTel: string;
  ogrenciCEposta: string;
  grupAdi: string;
  odevBasligi?: string;
  soruNotu?: string;
}

const durumYolu = `${ortam('GERCEK_DURUM_DOSYASI')}.yolculuk.json`;
const D: Durum = (() => {
  if (existsSync(durumYolu)) return JSON.parse(readFileSync(durumYolu, 'utf8')) as Durum;
  const temel = JSON.parse(readFileSync(ortam('GERCEK_DURUM_DOSYASI'), 'utf8')) as {
    kurumId: string;
    kurumAdi: string;
    sahip: string;
  };
  // Her kosuda benzersiz (telefon basina saatte 5 kod siniri tekrar denemeleri engellemesin).
  const run = String(Date.now() % 1_000_000).padStart(6, '0');
  const son = run.slice(-4);
  return {
    ...temel,
    run,
    ogretmenTel: `+90555123${son}`.slice(0, 13),
    ogrenciAEposta: `deniz-${run}@ornek.test`,
    ogrenciBTel: `+90555124${son}`.slice(0, 13),
    ogrenciCEposta: `zeynep-${run}@ornek.test`,
    grupAdi: `8-A Matematik ${run.slice(0, 4)}`,
  };
})();
const kaydet = () => {
  writeFileSync(durumYolu, JSON.stringify(D, null, 2));
};
kaydet();

// Adlar kosuya ozeldir (ayni kuruma birden cok kosu yapilsa da secimler tekil kalir).
const SONEK = D.run.slice(-3);
const OGRETMEN_AD = `Elif Kaya ${SONEK}`;
const OGR_A_AD = `Deniz Yılmaz ${SONEK}`;
const OGR_B_AD = `Mert Aksoy ${SONEK}`;
const OGR_C_AD = `Zeynep Demir ${SONEK}`;
const PAKET = '8 Derslik Paket';

async function sahipGirisi(page: Page) {
  await telefonlaGir(page, D.sahip);
  await kvkkVeAdAdimi(page, 'Kurum Sahibi');
  await kurumaGir(page, D.kurumAdi);
}

async function davetPenceresi(page: Page, sayfa: string) {
  await page.goto(`/${D.kurumId}/${sayfa}`);
  await page.getByRole('button', { name: 'Davet oluştur' }).click();
  return page.getByRole('dialog');
}

/** Davet eden bir sonraki ekrandaki bağlantıyı okur ve kapatır. */
async function baglantiyiOku(page: Page): Promise<string> {
  const kutu = page.locator('#davet-baglantisi');
  await expect(kutu).toBeVisible();
  const baglanti = await kutu.inputValue();
  expect(baglanti).toMatch(/\/davet\/.{20,}$/);
  await page.getByRole('button', { name: 'Tamam' }).click();
  return baglanti;
}

async function davetiKabulEt(page: Page, baglanti: string) {
  await page.goto(baglanti);
  await expect(
    page.getByRole('heading', { name: `${D.kurumAdi} kurumuna davet edildin` }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(page).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
}

const baglantilar: { ogretmen?: string; ogrenciB?: string } = {};
const BAGLANTI_YOLU = `${durumYolu}.baglantilar.json`;
if (existsSync(BAGLANTI_YOLU))
  Object.assign(baglantilar, JSON.parse(readFileSync(BAGLANTI_YOLU, 'utf8')));

test('0) mufredat tohumu (ornek) ve ortam', async () => {
  const sql = postgres(ortam('API_ADMIN_DATABASE_URL'), { max: 1 });
  try {
    const dosya = new URL('../../../services/api/scripts/mufredat-tohum.sql', import.meta.url);
    await sql.unsafe(readFileSync(dosya, 'utf8'));
    // Onceki denemelerin OTP sayaclari (telefon basina saatte 5) bu kosuyu engellemesin.
    await sql`delete from hesap.otp_istekleri`;
  } finally {
    await sql.end({ timeout: 1 });
  }
});

test('1) yonetici: ogretmeni telefonla, ogrenciyi e-postayla, toplu davet', async ({ page }) => {
  await sahipGirisi(page);
  await ekran(page, 'yonetici', 'bugun');

  // Ogretmen: telefonla (baglanti kanali, numaraya bagli).
  const o = await davetPenceresi(page, 'ogretmenler');
  await o.getByLabel('Telefon').fill(yerelTelefon(D.ogretmenTel));
  await o.getByLabel('Ad (isteğe bağlı)').fill(OGRETMEN_AD);
  await o.getByRole('button', { name: 'Daveti oluştur' }).click();
  baglantilar.ogretmen = await baglantiyiOku(page);

  // Ogrenci A: e-postayla (bağlantı postayla gider).
  const a = await davetPenceresi(page, 'ogrenciler');
  await a.getByRole('radio', { name: 'E-posta' }).check();
  await a.getByLabel('E-posta (isteğe bağlı)').fill(D.ogrenciAEposta);
  await a.getByLabel('Ad (isteğe bağlı)').fill(OGR_A_AD);
  await ekran(page, 'yonetici', 'davet-formu-eposta', false);
  await a.getByRole('button', { name: 'Daveti oluştur' }).click();
  await expect(page.locator('#davet-baglantisi')).toBeVisible();
  await page.getByRole('button', { name: 'Tamam' }).click();

  // Toplu davet: B telefonla, C e-postayla, bir hatali satir.
  await page.getByRole('button', { name: 'Toplu davet' }).click();
  const toplu = page.getByRole('dialog');
  await toplu
    .getByLabel('Kişiler')
    .fill(
      `${OGR_B_AD}, ${yerelTelefon(D.ogrenciBTel)}\n${OGR_C_AD}, ${D.ogrenciCEposta}\nHatalı Satır, 123`,
    );
  await ekran(page, 'yonetici', 'toplu-davet-formu', false);
  await toplu.getByRole('button', { name: '3 kişiyi davet et' }).click();
  await expect(toplu.getByText('2 başarılı, 1 hatalı')).toBeVisible();
  await expect(toplu.getByText('Telefon numarası geçersiz.')).toBeVisible();
  await ekran(page, 'yonetici', 'toplu-davet-sonuc', false);
  // B'nin baglantisi satirdaki "Baglantiyi kopyala" ile panoya alinir (SMS demo kipinde gonderilmez).
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await toplu.getByRole('button', { name: 'Bağlantıyı kopyala' }).first().click();
  baglantilar.ogrenciB = await page.evaluate(() => navigator.clipboard.readText());
  expect(baglantilar.ogrenciB).toMatch(/\/davet\/.{20,}$/);
  await toplu.getByRole('button', { name: 'Tamam' }).click();
  writeFileSync(BAGLANTI_YOLU, JSON.stringify(baglantilar));

  await page.reload();
  await expect(page.getByRole('button', { name: /davetini iptal et/ }).first()).toBeVisible();
  await ekran(page, 'yonetici', 'davet-listesi');
});

test('2) ogretmen: telefonla girer, ad adimi, daveti kabul eder', async ({ browser }) => {
  const sayfa = await yeniSayfa(browser);
  await telefonlaGir(sayfa, D.ogretmenTel);
  // Yeni kullanici: KVKK ve ardindan ad adimi (davet adi onerir).
  await sayfa.waitForURL(/\/kvkk$/, { timeout: 30_000 });
  await sayfa.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
  await sayfa.getByRole('button', { name: 'Kabul et ve devam et' }).click();
  await sayfa.waitForURL(/\/ad$/, { timeout: 30_000 });
  await ekran(sayfa, 'ogretmen', 'ad-adimi', false);
  await sayfa.getByLabel('Adın ve soyadın').fill(OGRETMEN_AD);
  await sayfa.getByRole('button', { name: 'Devam et' }).click();
  await sayfa.waitForURL((u) => !u.pathname.endsWith('/ad'), { timeout: 30_000 });
  await davetiKabulEt(sayfa, baglantilar.ogretmen ?? '');
  await ekran(sayfa, 'ogretmen', 'bugun-ilk');
  await sayfa.context().close();
});

test('3) ogrenciler: e-posta davetini mailden acar, toplu davetle girenler kabul eder', async ({
  browser,
}) => {
  // A: e-posta kodu ile girer, davet postasindaki baglantidan kabul eder.
  const a = await yeniSayfa(browser);
  const posta = await postaMetni(D.ogrenciAEposta, 'davet');
  const baglanti = /(http:\/\/localhost:\d+\/davet\/\S+)/.exec(posta)?.[1] ?? '';
  expect(baglanti, 'davet postasinda baglanti olmali').not.toBe('');
  await a.goto(baglanti);
  await expect(a).toHaveURL(/\/giris/);
  await epostaIleGir(a, D.ogrenciAEposta);
  await kvkkVeAdAdimi(a, OGR_A_AD);
  if (!a.url().includes('/davet/')) await a.goto(baglanti);
  await ekran(a, 'ogrenci', 'davet-sayfasi', false);
  await a.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(a).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  await ekran(a, 'ogrenci', 'bugun-ilk');
  await a.context().close();

  // B: telefon + toplu davet baglantisi.
  const b = await yeniSayfa(browser);
  await telefonlaGir(b, D.ogrenciBTel);
  await kvkkVeAdAdimi(b, OGR_B_AD);
  await davetiKabulEt(b, baglantilar.ogrenciB ?? '');
  await b.context().close();

  // C: e-posta (toplu davet postasi).
  const c = await yeniSayfa(browser);
  const postaC = await postaMetni(D.ogrenciCEposta, 'davet');
  const baglantiC = /(http:\/\/localhost:\d+\/davet\/\S+)/.exec(postaC)?.[1] ?? '';
  await c.goto(baglantiC);
  await epostaIleGir(c, D.ogrenciCEposta);
  await kvkkVeAdAdimi(c, OGR_C_AD);
  if (!c.url().includes('/davet/')) await c.goto(baglantiC);
  await c.getByRole('button', { name: 'Daveti kabul et' }).click();
  await expect(c).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  await c.context().close();
});

test('4) yonetici: sinif kurar, ogrencileri ve ogretmeni atar, paket satar, profil, arsiv', async ({
  page,
}) => {
  await sahipGirisi(page);
  await page.goto(`/${D.kurumId}/gruplar`);
  await expect(page.getByRole('heading', { name: 'Gruplar', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Grup oluştur' }).first().click();
  const yeni = page.getByRole('dialog');
  await yeni.getByLabel('Grup adı').fill(D.grupAdi);
  await yeni.getByLabel('Tür').selectOption({ label: 'Sınıf' });
  await yeni.getByRole('button', { name: 'Grup oluştur' }).click();
  await expect(page.getByText(`"${D.grupAdi}" grubu oluşturuldu.`)).toBeVisible();
  await page.getByRole('link', { name: new RegExp(D.grupAdi) }).click();

  // Ogrenci A, B (C gruba girmez; arsiv denemesi icin kalir).
  await page.getByRole('button', { name: 'Öğrenci ekle' }).click();
  const ekle = page.getByRole('dialog');
  await ekle.getByRole('checkbox', { name: new RegExp(OGR_A_AD) }).check();
  await ekle.getByRole('checkbox', { name: new RegExp(OGR_B_AD) }).check();
  await ekle.getByRole('button', { name: '2 öğrenciyi ekle' }).click();
  await expect(page.getByText('2 öğrenci eklendi.')).toBeVisible();

  await page.getByRole('button', { name: 'Öğretmen ata' }).first().click();
  const ata = page.getByRole('dialog');
  await ata.getByLabel('Öğretmen', { exact: true }).selectOption({ label: OGRETMEN_AD });
  await ata.getByLabel('Branş').selectOption({ label: 'Matematik' });
  await ata.getByRole('button', { name: 'Öğretmen ata' }).click();
  await expect(page.getByText('Öğretmen atandı.')).toBeVisible();
  await ekran(page, 'yonetici', 'grup-detay');

  // Paket sablonu (Finans > Ayarlar) ve ogrenci A icin satis.
  await page.goto(`/${D.kurumId}/finans`);
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByRole('button', { name: 'Paket ekle' }).first().click();
  const paket = page.getByRole('dialog');
  await paket.getByLabel('Paket adı').fill(PAKET);
  await paket.getByLabel('Ders sayısı').fill('8');
  await paket.getByLabel('Fiyat (TL)').fill('4800');
  await paket.getByRole('button', { name: 'Paketi kaydet' }).click();
  await expect(page.getByText('Paket eklendi.')).toBeVisible();
  await page.goto(`/${D.kurumId}/ogrenciler`);
  await page.getByLabel('Ada göre ara').fill('Deniz');
  await page.getByRole('link', { name: `${OGR_A_AD} için paket sat ve finans kartını aç` }).click();
  await page.getByRole('button', { name: 'Paket sat' }).click();
  const sat = page.getByRole('dialog');
  await sat.getByLabel('Paket', { exact: true }).selectOption({ index: 1 });
  await sat.getByRole('radio', { name: 'Sonra ödenecek' }).check();
  await sat.getByRole('button', { name: 'Paketi sat' }).click();
  await expect(page.getByText('Paket satıldı. Kalan ders: 8.')).toBeVisible();
  await ekran(page, 'yonetici', 'paket-satildi');

  // Ogrenci C: profil duzenleme, arsivleme ve geri alma.
  await page.goto(`/${D.kurumId}/ogrenciler`);
  await page.getByRole('link', { name: `${OGR_C_AD} profilini aç` }).click();
  await page.getByRole('tab', { name: 'Profil' }).click();
  const profil = page.getByTestId('ogrenci-profili');
  await profil.getByRole('button', { name: 'Düzenle' }).click();
  await profil.getByLabel('Hedef sınav').selectOption({ label: 'LGS' });
  await profil.getByLabel('Öğretmen notları').fill('Geometride destek gerek.');
  await profil.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Profil kaydedildi.')).toBeVisible();
  await ekran(page, 'yonetici', 'ogrenci-profili');
  await profil.getByRole('button', { name: 'Öğrenciyi arşivle' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Arşivle', exact: true }).click();
  await expect(page.getByText('Öğrenci arşivlendi.')).toBeVisible();
  await profil.getByRole('button', { name: 'Arşivden çıkar' }).click();
  await expect(page.getByText(/Öğrenci arşivden çıkarıldı/)).toBeVisible();
});

test('5) ogretmen: ders, yoklama, odev, ekli duyuru', async ({ browser }) => {
  const sayfa = await yeniSayfa(browser);
  await telefonlaGir(sayfa, D.ogretmenTel);
  await kvkkVeAdAdimi(sayfa, OGRETMEN_AD);
  await kurumaGir(sayfa, D.kurumAdi);
  await ekran(sayfa, 'ogretmen', 'bugun');

  // Ders (bir saat once basladi) -> yoklama.
  await menuGit(sayfa, 'Takvim');
  await sayfa.getByRole('button', { name: 'Ders ekle' }).first().click();
  const form = sayfa.getByRole('dialog');
  const simdi = new Date(Date.now() - 3_600_000);
  const parca = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', ...o }).format(simdi);
  const [g, a, y] = parca({ day: '2-digit', month: '2-digit', year: 'numeric' }).split('/');
  await form.getByLabel('Grup veya öğrenci').selectOption({ label: D.grupAdi });
  await form.getByLabel('Gün', { exact: true }).fill(`${y ?? ''}-${a ?? ''}-${g ?? ''}`);
  await form
    .getByLabel('Saat', { exact: true })
    .fill(parca({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  await form.getByLabel('Branş').selectOption({ label: 'Matematik' });
  await form.getByLabel('Başlık').fill('Denklemler');
  await form.getByRole('button', { name: 'Dersi ekle' }).click();
  await expect(sayfa.getByText('Ders eklendi.')).toBeVisible();
  await ekran(sayfa, 'ogretmen', 'takvim');

  await menuGit(sayfa, 'Yoklama', 'Yoklama');
  await sayfa.getByRole('button', { name: 'Yoklama al' }).first().click();
  const yoklama = sayfa.getByRole('dialog');
  await expect(yoklama.getByText(OGR_A_AD)).toBeVisible();
  await ekran(sayfa, 'ogretmen', 'yoklama', false);
  // Mert gelmedi (digerleri varsayilan "Geldi").
  await yoklama
    .getByRole('radiogroup', { name: `${OGR_B_AD} için durum` })
    .getByText('Gelmedi', { exact: true })
    .click();
  await yoklama.getByRole('button', { name: 'Yoklamayı kaydet' }).click();
  await expect(sayfa.getByText(/Yoklama kaydedildi\./)).toBeVisible();

  // Odev: gruba, konu secerek.
  await menuGit(sayfa, 'Ödevler', 'Ödevler');
  await sayfa
    .getByRole('button', { name: /İlk ödevini ver|Yeni ödev/ })
    .first()
    .click();
  const odev = sayfa.getByRole('dialog');
  await odev.getByLabel('Grup', { exact: true }).selectOption({ label: D.grupAdi });
  await odev.getByRole('button', { name: /Konu seç/ }).click();
  await odev.getByLabel('Konu ara').fill('negatif');
  await odev.getByRole('button', { name: /Tam sayıların negatif kuvvetleri/ }).click();
  await ekran(sayfa, 'ogretmen', 'odev-formu', false);
  await odev.getByRole('button', { name: 'Yayınla' }).click();
  await expect(sayfa.getByText('Ödev yayınlandı.')).toBeVisible();
  D.odevBasligi = 'Matematik ödevi';
  kaydet();

  // Ekli duyuru (PDF) gruba.
  await menuGit(sayfa, 'Duyurular');
  await sayfa.getByRole('button', { name: 'Yeni duyuru' }).first().click();
  const duyuru = sayfa.getByRole('dialog', { name: 'Yeni duyuru' });
  await duyuru.getByLabel('Başlık').fill(`Deneme programı ${D.run.slice(0, 4)}`);
  await duyuru.getByLabel('Metin').fill('Haftalık deneme programı ekte. Başarılar!');
  await duyuru.getByLabel('Grup', { exact: true }).selectOption({ label: D.grupAdi });
  await duyuru
    .getByTestId('ek-girdisi')
    .setInputFiles({ name: 'deneme-programi.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(duyuru.getByText('Yüklendi', { exact: true })).toBeVisible({ timeout: 60_000 });
  await ekran(sayfa, 'ogretmen', 'duyuru-formu', false);
  await duyuru.getByRole('button', { name: 'Yayınla' }).click();
  await sayfa
    .getByRole('alertdialog', { name: 'Duyuru yayınlansın mı?' })
    .getByRole('button', { name: 'Yayınla' })
    .click();
  await expect(sayfa.getByRole('status').filter({ hasText: /Duyuru yayınlandı/ })).toBeVisible();
  await ekran(sayfa, 'ogretmen', 'duyurular');
  await sayfa.context().close();
});

test('6) ogrenci: fotografli odev teslimi, fotografli soru, bildirim kutusu (NATS)', async ({
  browser,
}) => {
  const ogr = await yeniSayfa(browser);
  await epostaIleGir(ogr, D.ogrenciAEposta);
  await kvkkVeAdAdimi(ogr);
  await kurumaGir(ogr, D.kurumAdi);

  // Bildirimler gercek hat uzerinden gelir: yeni odev + duyuru.
  const rozet = ogr.getByTestId('bildirim-rozeti').filter({ visible: true });
  await expect(rozet).toHaveText(/\d+/, { timeout: 90_000 });
  await ekran(ogr, 'ogrenci', 'bugun-bildirimli');
  await ogr.getByTestId('bildirim-zili').filter({ visible: true }).click();
  const acilir = ogr.getByRole('dialog', { name: 'Son bildirimler' });
  await expect(acilir.getByRole('link').first()).toBeVisible({ timeout: 30_000 });
  await ekran(ogr, 'ogrenci', 'bildirim-zili', false);
  const odevBildirimi = acilir.getByRole('link', { name: /ödev/i }).first();
  await expect(odevBildirimi).toBeVisible();
  await odevBildirimi.click();
  await expect(ogr).toHaveURL(/\/odevlerim/);

  // Odev teslimi (fotografli).
  await expect(ogr.getByText('Tam sayıların negatif kuvvetleri')).toBeVisible();
  await ogr.getByRole('button', { name: /ödevini teslim et/ }).click();
  const teslim = ogr.getByRole('dialog');
  await teslim.getByLabel('Yapılan soru').fill('20');
  await teslim.getByLabel('Doğru').fill('16');
  await teslim.getByLabel('Yanlış').fill('3');
  const foto = await sahteFotograf(ogr, 'Odev cozumu');
  await teslim
    .getByTestId('teslim-fotograf-alani')
    .getByTestId('ek-girdisi')
    .setInputFiles({ name: 'cozum.jpg', mimeType: 'image/jpeg', buffer: foto });
  await expect(teslim.getByText('Yüklendi', { exact: true })).toBeVisible({ timeout: 60_000 });
  await ekran(ogr, 'ogrenci', 'odev-teslim-formu', false);
  await teslim.getByRole('button', { name: 'Teslim et' }).click();
  await expect(ogr.getByText('Ödev teslim edildi.')).toBeVisible();
  await ekran(ogr, 'ogrenci', 'odev-teslim-edildi');

  // Soru sor (fotografli).
  D.soruNotu = `Neden 17 - 5 yapıyoruz? ${D.run.slice(0, 4)}`;
  kaydet();
  await menuGit(ogr, 'Soru sor', 'Soru sor');
  const soruFoto = await sahteFotograf(ogr, 'Soru');
  await ogr
    .getByTestId('foto-girdisi')
    .setInputFiles({ name: 'soru.jpg', mimeType: 'image/jpeg', buffer: soruFoto });
  await expect(ogr.getByText('Yüklendi')).toBeVisible({ timeout: 60_000 });
  await ogr.getByLabel('Ders', { exact: true }).selectOption('matematik');
  await ogr.getByLabel('Burada takıldım').fill(D.soruNotu);
  await ogr.getByRole('button', { name: 'Soruyu gönder' }).click();
  await expect(ogr.getByRole('heading', { name: 'Sorun gönderildi' })).toBeVisible({
    timeout: 60_000,
  });
  await ekran(ogr, 'ogrenci', 'soru-gonderildi');
  await ogr.context().close();
});

test('7) ogretmen: bildirimleri, ozet ve inceleme, soruya cevap', async ({ browser }) => {
  const sayfa = await yeniSayfa(browser);
  await telefonlaGir(sayfa, D.ogretmenTel);
  await kvkkVeAdAdimi(sayfa, OGRETMEN_AD);
  await kurumaGir(sayfa, D.kurumAdi);

  // Ogretmenin bildirim kutusunda yeni soru ve odev teslimi gorunur (NATS -> bildirim).
  const rozet = sayfa.getByTestId('bildirim-rozeti').filter({ visible: true });
  await expect(rozet).toHaveText(/\d+/, { timeout: 90_000 });
  await sayfa.getByTestId('bildirim-zili').filter({ visible: true }).click();
  const acilir = sayfa.getByRole('dialog', { name: 'Son bildirimler' });
  await expect(acilir.getByRole('link').first()).toBeVisible({ timeout: 30_000 });
  await ekran(sayfa, 'ogretmen', 'bildirim-zili', false);
  await sayfa.keyboard.press('Escape');

  // Odev ozeti ve inceleme.
  await menuGit(sayfa, 'Ödevler', 'Ödevler');
  await sayfa
    .getByRole('button', { name: /ödevinin özeti/ })
    .first()
    .click();
  const tablo = sayfa.getByRole('table', { name: /teslim durumu/ });
  const satir = tablo.getByRole('row', { name: new RegExp(OGR_A_AD) });
  await expect(satir).toContainText('Teslim edildi');
  await sayfa.getByRole('button', { name: new RegExp(`${OGR_A_AD} teslimini incele`) }).click();
  const incele = sayfa.getByRole('dialog');
  // Ogrencinin fotografi incelemede gorunur.
  await expect(incele.getByRole('img').first()).toBeVisible({ timeout: 30_000 });
  await ekran(sayfa, 'ogretmen', 'odev-inceleme', false);
  await incele.getByRole('radio', { name: 'Tamam' }).check();
  await incele.getByLabel('Kısa not').fill('Güzel çalışma.');
  await incele.getByRole('button', { name: 'İncelemeyi kaydet' }).click();
  await expect(sayfa.getByText('İnceleme kaydedildi.')).toBeVisible();
  await ekran(sayfa, 'ogretmen', 'odev-ozeti');

  // Soruya cevap (metin).
  await menu(sayfa)
    .getByRole('link', { name: /Sorular/ })
    .click();
  await sayfa
    .getByTestId('soru-satiri')
    .filter({ hasText: D.run.slice(0, 4) })
    .click();
  await expect(sayfa.getByRole('heading', { name: D.soruNotu ?? '', level: 1 })).toBeVisible();
  await ekran(sayfa, 'ogretmen', 'soru-detay');
  await sayfa
    .getByLabel('Cevap metni')
    .fill('Her iki taraftan 5 çıkarıyoruz, çünkü denklem dengede kalmalı.');
  await sayfa.getByRole('button', { name: 'Cevabı gönder' }).click();
  await expect(sayfa.getByText('Cevabın öğrenciye gönderildi.')).toBeVisible({ timeout: 60_000 });
  await ekran(sayfa, 'ogretmen', 'soru-cevaplandi');
  await sayfa.context().close();
});

test('8) ogrenci: inceleme sonucu, soru cevabi ve bildirimler; yonetici duyurusu', async ({
  browser,
  page,
}) => {
  // Yonetici tum kuruma duyuru yayinlar.
  await sahipGirisi(page);
  await menuGit(page, 'Duyurular');
  await page.getByRole('button', { name: 'Yeni duyuru' }).first().click();
  const duyuru = page.getByRole('dialog', { name: 'Yeni duyuru' });
  await duyuru.getByLabel('Başlık').fill(`Kurum duyurusu ${D.run.slice(0, 4)}`);
  await duyuru.getByLabel('Metin').fill('Yarın dersler 09:00’da başlıyor.');
  await duyuru.getByLabel('Kime gidecek?').selectOption('kurum');
  await ekran(page, 'yonetici', 'duyuru-formu', false);
  await duyuru.getByRole('button', { name: 'Yayınla' }).click();
  await page
    .getByRole('alertdialog', { name: 'Duyuru yayınlansın mı?' })
    .getByRole('button', { name: 'Yayınla' })
    .click();
  await expect(page.getByRole('status').filter({ hasText: /Duyuru yayınlandı/ })).toBeVisible();
  await ekran(page, 'yonetici', 'duyurular');

  const ogr = await yeniSayfa(browser);
  await epostaIleGir(ogr, D.ogrenciAEposta);
  await kvkkVeAdAdimi(ogr);
  await kurumaGir(ogr, D.kurumAdi);
  await ogr.getByTestId('bildirim-zili').filter({ visible: true }).click();
  const acilir = ogr.getByRole('dialog', { name: 'Son bildirimler' });
  await expect(acilir.getByRole('link', { name: /Kurum duyurusu/ })).toBeVisible({
    timeout: 90_000,
  });
  await expect(acilir.getByRole('link', { name: /cevaplandı/i }).first()).toBeVisible({
    timeout: 90_000,
  });
  await ekran(ogr, 'ogrenci', 'bildirim-zili-son', false);
  await acilir
    .getByRole('link', { name: /cevaplandı/i })
    .first()
    .click();
  await expect(ogr.getByText('Her iki taraftan 5 çıkarıyoruz')).toBeVisible();
  await ekran(ogr, 'ogrenci', 'soru-cevabi');
  await ogr.getByRole('button', { name: 'Anladım' }).click();
  await expect(ogr.getByText('Süper! Soru çözüldü olarak işaretlendi.')).toBeVisible();

  await menuGit(ogr, 'Ödevlerim', 'Ödevlerim');
  await expect(ogr.getByText('İnceleme sonucu: Tamam')).toBeVisible();
  await expect(ogr.getByText('Güzel çalışma.')).toBeVisible();
  await ekran(ogr, 'ogrenci', 'odev-sonucu');
  await menuGit(ogr, 'Duyurular');
  await expect(ogr.getByTestId('duyuru-satiri').first()).toBeVisible();
  await ekran(ogr, 'ogrenci', 'duyurular');
  await ogr.context().close();
});

test('9) kapali kayit: davetsiz telefon ve e-posta reddedilir', async ({ browser }) => {
  const t = await yeniSayfa(browser);
  await t.goto('/giris');
  await t.getByLabel('Telefon numaran').fill(yerelTelefon(ortam('GERCEK_YABANCI')));
  await t.getByRole('button', { name: 'Kod gönder' }).click();
  await expect(t.getByText('Bu numara şu an giriş için tanımlı değil.')).toBeVisible();
  await ekran(t, 'yabanci', 'telefon-reddedildi', false);
  const e = await yeniSayfa(browser);
  await e.goto('/giris');
  await e.getByRole('tab', { name: 'E-posta' }).click();
  await e.getByLabel('E-posta adresin').fill(`yabanci-${D.run}@ornek.test`);
  await e.getByRole('button', { name: 'Kod gönder' }).click();
  await expect(e.getByText('Bu e-posta adresi şu an giriş için tanımlı değil.')).toBeVisible();
  await ekran(e, 'yabanci', 'eposta-reddedildi', false);
});
