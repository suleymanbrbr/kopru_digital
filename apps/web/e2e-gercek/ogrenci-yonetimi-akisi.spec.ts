import { expect, test } from '@playwright/test';

import { benzersizTelefon, ortamSorunu, sonOtpKodu } from './yardimcilar';
import { api, belirtecAl, rizaKabul } from './yardimcilar-operasyon';

/**
 * Gercek api'ye karsi ogrenci yonetimi ve finansa giris (solo hoca): finans kaydi olmayan ogrenci finans
 * listesinde gorunur, kartindan paket satilir; ogrenci profili (hedef sinav, 18 yas alti, not, maskeli
 * telefon), arsivleme/geri alma, listede arama, gruptan cikarma, paket sablonu duzenleme (satilmis paket
 * etkilenmez) ve solo kurumda kurum yapisi sayfalarinin kapali olmasi.
 * `EKRAN_KAYDET=<dizin>` verilirse goruntuler yazilir.
 */

let atlamaNedeni: string | null = null;
test.beforeAll(async () => {
  atlamaNedeni = await ortamSorunu();
});

/** Telefon OTP ile giris; oturum ve (kurumsuz) erisim belirtecini dondurur. */
async function telefonlaGir(telefon: string) {
  await api('/auth/otp/gonder', { govde: { telefon } });
  const { oturum_belirteci: oturum } = await api<{ oturum_belirteci: string }>(
    '/auth/otp/dogrula',
    {
      govde: { telefon, kod: await sonOtpKodu(telefon) },
    },
  );
  return { oturum, erisim: await belirtecAl(oturum) };
}

/** Finans profili olmayan ogrenci (baglanti davetiyle, kapali kayit modeli). */
async function ogrenciEkle(kurumId: string, sahip: string, ad: string): Promise<string> {
  const telefon = benzersizTelefon();
  const davet = await api<{ belirtec: string }>(`/v1/hesap/kurumlar/${kurumId}/davetler`, {
    belirtec: sahip,
    govde: { kanal: 'baglanti', rol: 'ogrenci', hedef_ad: ad, telefon },
  });
  const ogr = await telefonlaGir(telefon);
  await rizaKabul(ogr.erisim);
  const { uyelik_id: id } = await api<{ uyelik_id: string }>('/v1/hesap/davetler/kabul', {
    belirtec: ogr.erisim,
    govde: { belirtec: davet.belirtec },
  });
  return id;
}

test('gercek api: ogrenci karti -> paket sat, profil, arsiv, arama, gruptan cikarma, sablon duzenleme, solo kapisi', async ({
  page,
}) => {
  test.skip(atlamaNedeni !== null, atlamaNedeni ?? '');
  test.setTimeout(300_000);
  const dizin = process.env.EKRAN_KAYDET;
  const goruntu = async (ad: string) => {
    if (!dizin) return;
    await page.mouse.move(640, 5);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${dizin}/${ad}.png` });
  };

  const telefon = benzersizTelefon();
  const ek = telefon.slice(-6);
  await page.goto('/giris');
  await page.getByLabel('Telefon numaran').fill(telefon);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('SMS ile gelen 6 haneli kodu gir').fill(await sonOtpKodu(telefon));
  await expect(page).toHaveURL(/\/kvkk$/);
  await page.getByRole('checkbox', { name: /Aydınlatma metnini okudum/ }).click();
  await page.getByRole('button', { name: 'Kabul et ve devam et' }).click();
  await expect(page).toHaveURL(/\/kurum-sec$/);

  // Sahip tarayicidaki kullanicidir (KVKK onayli); kurum api ile acilir, iki ogrenci ve bir paket sablonu eklenir.
  const sahip0 = await telefonlaGir(telefon);
  const { kurum } = await api<{ kurum: { id: string } }>('/v1/hesap/kurumlar', {
    belirtec: sahip0.erisim,
    govde: { ad: `Solo Hoca ${ek}`, tur: 'bireysel' },
  });
  const sahipBelirteci = await belirtecAl(sahip0.oturum, kurum.id);
  const paketAdi = '8 Derslik Paket';
  await api(`/v1/finans/kurumlar/${kurum.id}/paketler`, {
    belirtec: sahipBelirteci,
    govde: { ad: paketAdi, kredi_adedi: 8, fiyat_kurus: 480_000 },
  });
  const ogrenciAdi = `Deniz Yılmaz ${ek}`;
  const o = {
    kurumId: kurum.id,
    sahipBelirteci,
    paketAdi,
    ogrenciAdi,
    ogrenciUyelikId: await ogrenciEkle(kurum.id, sahipBelirteci, ogrenciAdi),
  };
  const yeniAd = `Zeynep Aksoy ${ek}`;
  const yeniId = await ogrenciEkle(o.kurumId, o.sahipBelirteci, yeniAd);
  await page.reload();
  await expect(page).toHaveURL(/\/[0-9a-f-]{36}\/bugun$/);
  const menu = page.getByRole('navigation', { name: 'Ana menü' });

  // --- B1: finans listesi kaydi olmayan ogrenciyi de gosterir; kartindan paket satilir -------------
  await menu.getByRole('link', { name: 'Finans' }).click();
  const finansListe = page.getByRole('region', { name: 'Öğrenciler' });
  await expect(finansListe.getByRole('link', { name: new RegExp(yeniAd) })).toBeVisible();
  await goruntu('finans-liste-tum-ogrenciler');

  // Ogrenci listesi: arama + Finans baglantisi
  await menu.getByRole('link', { name: 'Öğrenciler' }).click();
  // Liste yuklendiyse sayfa hidrasyonu bitmistir (aksi halde yazilan metin sifirlanir).
  await expect(page.getByRole('link', { name: `${o.ogrenciAdi} profilini aç` })).toBeVisible();
  await page.getByLabel('Ada göre ara').fill('Zeynep');
  await expect(page.getByRole('link', { name: `${yeniAd} profilini aç` })).toBeVisible();
  await expect(page.getByRole('link', { name: `${o.ogrenciAdi} profilini aç` })).toHaveCount(0);
  await goruntu('ogrenci-listesi-arama');
  await page.getByLabel('Ada göre ara').fill('yokboyleogrenci');
  await expect(page.getByText('Aramaya uyan öğrenci yok')).toBeVisible();
  await page.getByLabel('Ada göre ara').fill('');
  await page.getByRole('link', { name: `${yeniAd} için paket sat ve finans kartını aç` }).click();
  await expect(page.getByRole('heading', { name: yeniAd, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Paket sat' }).click();
  const sat = page.getByRole('dialog');
  await sat.getByLabel('Paket', { exact: true }).selectOption({ index: 1 });
  await sat.getByRole('radio', { name: 'Sonra ödenecek' }).check();
  await sat.getByRole('button', { name: 'Paketi sat' }).click();
  await expect(page.getByText('Paket satıldı. Kalan ders: 8.')).toBeVisible();
  await goruntu('ogrenci-karti-paket-satildi');

  // --- Ogrenci detayi: Finans baglantisi ve Profil sekmesi -------------------------------------
  await page.goto(`/${o.kurumId}/ogrenciler/${yeniId}?sekme=profil`);
  await expect(page.getByRole('link', { name: 'Paket sat / Finans kartı' })).toBeVisible();
  const profil = page.getByTestId('ogrenci-profili');
  await expect(profil.getByTestId('telefon-maskeli')).toContainText('*');
  await profil.getByRole('button', { name: 'Düzenle' }).click();
  await profil.getByLabel('Hedef sınav').selectOption({ label: 'LGS' });
  await profil.getByRole('checkbox', { name: /18 yaş altı/ }).click();
  await profil.getByLabel('Öğretmen notları').fill('Geometride destek gerek.');
  await goruntu('ogrenci-profil-duzenle');
  await profil.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Profil kaydedildi.')).toBeVisible();
  await expect(profil.getByText('LGS')).toBeVisible();
  await expect(profil.getByText('Evet, 18 yaş altı')).toBeVisible();
  await expect(profil.getByText('Geometride destek gerek.')).toBeVisible();
  // Ham telefon sayfada hicbir yerde gorunmez.
  expect(await page.locator('body').innerText()).not.toMatch(/\+?90?5\d{9}/);
  await goruntu('ogrenci-profil');

  // --- Arsivleme ve geri alma -----------------------------------------------------------------
  await profil.getByRole('button', { name: 'Öğrenciyi arşivle' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Arşivle', exact: true }).click();
  await expect(page.getByText('Öğrenci arşivlendi.')).toBeVisible();
  await expect(profil.getByRole('button', { name: 'Düzenle' })).toHaveCount(0);
  await goruntu('ogrenci-arsivlendi');
  await page.goto(`/${o.kurumId}/ogrenciler`);
  await expect(page.getByRole('link', { name: `${yeniAd} profilini aç` })).toHaveCount(0);
  await page.getByRole('button', { name: 'Arşiv', exact: true }).click();
  await expect(page.getByRole('link', { name: `${yeniAd} profilini aç` })).toBeVisible();
  await page.getByRole('link', { name: `${yeniAd} profilini aç` }).click();
  await page.getByRole('button', { name: 'Arşivden çıkar' }).click();
  await expect(page.getByText(/Öğrenci arşivden çıkarıldı/)).toBeVisible();
  await expect(
    page.getByTestId('ogrenci-profili').getByRole('button', { name: 'Düzenle' }),
  ).toBeVisible();

  // --- Gruptan cikarma (satir dugmesi) -----------------------------------------------------------
  const grup = await api<{ id: string }>(`/v1/hesap/kurumlar/${o.kurumId}/gruplar`, {
    belirtec: o.sahipBelirteci,
    govde: { tur: 'grup', ad: `Pazartesi ${ek}` },
  });
  await api(`/v1/hesap/kurumlar/${o.kurumId}/gruplar/${grup.id}/uyeler`, {
    belirtec: o.sahipBelirteci,
    govde: { ogrenci_idleri: [yeniId, o.ogrenciUyelikId] },
  });
  await page.goto(`/${o.kurumId}/gruplar/${grup.id}`);
  await page.getByRole('button', { name: `${yeniAd} öğrencisini gruptan çıkar` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Gruptan çıkar' }).click();
  await expect(page.getByText('1 öğrenci gruptan çıkarıldı.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: `${yeniAd} öğrencisini gruptan çıkar` }),
  ).toHaveCount(0);
  await goruntu('grup-uyesi-cikarildi');

  // --- K13: paket sablonu duzenleme; satilmis paket etkilenmez -------------------------------------
  await page.goto(`/${o.kurumId}/finans`);
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByRole('button', { name: `${o.paketAdi} paketini düzenle` }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Paket adı').fill('12 Derslik Paket');
  await form.getByLabel('Ders sayısı').fill('12');
  await form.getByLabel('Fiyat (TL)').fill('6500');
  await goruntu('paket-sablonu-duzenle');
  await form.getByRole('button', { name: 'Paketi kaydet' }).click();
  await expect(page.getByText('Paket güncellendi.')).toBeVisible();
  await expect(page.getByText('12 ders ·')).toBeVisible();
  await page.goto(`/${o.kurumId}/finans/ogrenci/${yeniId}`);
  await expect(page.getByText(o.paketAdi).first()).toBeVisible();
  await expect(page.getByText('12 Derslik Paket')).toHaveCount(0);
  await goruntu('ogrenci-karti-eski-paket-korundu');

  // --- K11: solo kurumda kurum yapisi sayfalari URL ile de kapali ---------------------------------
  for (const yol of ['ogretmenler', 'siniflar', 'kurum']) {
    await page.goto(`/${o.kurumId}/${yol}`);
    await expect(page.getByText(/could not be found|bulunamadı/i).first()).toBeVisible();
    await expect(page.getByLabel('Telefon numarası')).toHaveCount(0);
  }
  await goruntu('solo-ogretmenler-kapali');
});
