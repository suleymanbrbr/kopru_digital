import { expect, test } from '@playwright/test';

import { ekran, ikinciAdimKur, ortam, telefonIleGir } from './yardimcilar';

/**
 * Taklit oturumunun web uygulamasinda acilmasi (ADR 0013), gercek yigin: admin -> kurum -> "Taklit başlat"
 * -> web yeni sekmede salt okunur acilir -> sayfalar gezilir -> yazma denemesi engellenir -> "Taklitten çık".
 * Onkosul: `scripts/taklit-web-akisi.sh` (api + admin + web ayakta; `E2E_WEB_PORT`, `GERCEK_API_URL`).
 */
test('taklit web uygulamasında salt okunur açılır, yazma engellenir, çıkışta oturum temizlenir', async ({
  page,
  context,
}) => {
  const webPort = ortam('E2E_WEB_PORT');
  const api = ortam('GERCEK_API_URL');
  const kurumAdi = ortam('GERCEK_KURUM1');
  const kurumId = ortam('GERCEK_KURUM1_ID');

  await telefonIleGir(page, ortam('GERCEK_YONETICI'));
  await ikinciAdimKur(page);

  await page.getByLabel('Kurum ara').fill(kurumAdi);
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await page.getByRole('link', { name: kurumAdi }).click();
  await page.getByRole('button', { name: 'Taklit başlat' }).click();
  await page
    .getByRole('dialog')
    .getByLabel(/Neden/)
    .fill('Web taklit uçtan uca denemesi (otomatik)');
  await page.getByRole('dialog').getByRole('button', { name: 'Taklidi başlat' }).click();
  await expect(page).toHaveURL(/\/taklit$/);
  await ekran(page, 'taklit-admin-web-dugmesi');

  // Web uygulamasi yeni sekmede: tek kullanimlik kod ile (admin kendiliginden de acmayi dener; en son
  // uretilen kod gecerlidir, hangi sekmenin basarili oldugu beklenir).
  await page.getByRole('button', { name: 'Web uygulamasında aç' }).click();
  await expect
    .poll(() => context.pages().some((p) => p !== page && p.url().includes('/panel')), {
      timeout: 30_000,
    })
    .toBe(true);
  const web = context.pages().find((p) => p !== page && p.url().includes('/panel'));
  if (!web) throw new Error('web sekmesi açılmadı');
  await web.waitForLoadState('domcontentloaded');
  await expect(web).toHaveURL(new RegExp(`localhost:${webPort}/${kurumId}/panel`));
  // Kod adreste kalmaz.
  expect(web.url()).not.toContain('kod=');

  const serit = web.locator('[data-taklit-seridi]');
  await expect(serit).toContainText('Taklit modu: salt okunur,');
  await expect(serit.getByRole('button', { name: 'Taklitten çık' })).toBeVisible();
  await ekran(web, 'taklit-web-panel');

  // Sayfalar gezilir (serit her sayfada kalir).
  for (const [yol, baslik] of [
    ['gruplar', 'Gruplar'],
    ['takvim', 'Takvim'],
    ['ogretmenler', 'Öğretmenler'],
  ] as const) {
    await web.goto(`http://localhost:${webPort}/${kurumId}/${yol}`);
    await expect(web.getByRole('heading', { name: baslik, level: 1 }).first()).toBeVisible();
    await expect(web.locator('[data-taklit-seridi]')).toBeVisible();
    await ekran(web, `taklit-web-${yol}`);
  }

  // Yazma denemesi 1: arayuz (form gonderimi yakalanir, uyari cikar).
  await web.goto(`http://localhost:${webPort}/${kurumId}/gruplar`);
  await web.getByRole('button', { name: 'Grup oluştur' }).first().click();
  const pencere = web.getByRole('dialog');
  await pencere.getByRole('textbox').first().fill('Taklitte oluşmamalı');
  await pencere.getByRole('button', { name: 'Grup oluştur', exact: true }).click();
  await expect(
    web.getByText('Taklit modunda değişiklik yapılamaz.', { exact: true }).first(),
  ).toBeVisible();
  await ekran(web, 'taklit-web-yazma-engeli');
  await web.keyboard.press('Escape');

  // Yazma denemesi 2: BFF ve dogrudan api (taklit belirteci) GET disinda 403 taklit_salt_okunur.
  const bff = await web.evaluate(async (k) => {
    const r = await fetch(`/api/ders/kurumlar/${k}/dersler`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    return { durum: r.status, govde: (await r.json()) as { error: { code: string } } };
  }, kurumId);
  expect(bff.durum).toBe(403);
  expect(bff.govde.error.code).toBe('taklit_salt_okunur');

  const cerezler = await context.cookies(`http://localhost:${webPort}`);
  const taklitCerezi = cerezler.find((c) => c.name === 'kopru_taklit');
  expect(taklitCerezi?.httpOnly).toBe(true);
  const belirtec = taklitCerezi?.value ?? '';
  const apiYaz = await fetch(`${api}/v1/hesap/oturumlar/tumunu-kapat`, {
    method: 'POST',
    headers: { authorization: `Bearer ${belirtec}`, 'content-type': 'application/json' },
    body: '{}',
  });
  expect(apiYaz.status).toBe(403);
  expect(((await apiYaz.json()) as { error: { code: string } }).error.code).toBe(
    'taklit_salt_okunur',
  );
  const apiOku = await fetch(`${api}/v1/hesap/uyeliklerim`, {
    headers: { authorization: `Bearer ${belirtec}` },
  });
  expect(apiOku.status).toBe(200);

  // Taklitten cik: cerez silinir, belirtec hemen 401, bilgi sayfasi.
  await web.locator('[data-taklit-seridi]').getByRole('button', { name: 'Taklitten çık' }).click();
  await expect(web).toHaveURL(/\/taklit\?durum=cikildi$/);
  await expect(web.getByRole('heading', { name: 'Taklitten çıkıldı' })).toBeVisible();
  await ekran(web, 'taklit-web-cikildi');
  const sonra = await context.cookies(`http://localhost:${webPort}`);
  expect(sonra.find((c) => c.name === 'kopru_taklit')).toBeUndefined();
  const eski = await fetch(`${api}/v1/hesap/uyeliklerim`, {
    headers: { authorization: `Bearer ${belirtec}` },
  });
  expect(eski.status).toBe(401);
  // Web artik oturumsuz: panel girise yonlenir.
  await web.goto(`http://localhost:${webPort}/${kurumId}/panel`);
  await expect(web).toHaveURL(/\/giris/);
});
