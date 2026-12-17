import { randomInt } from 'node:crypto';

import type { Service } from '@kopru/service-kit';
import postgres from 'postgres';
import { inject } from 'vitest';

import { buildService } from '../app.js';
import { loadServiceEnv } from '../config.js';
import { migrate } from '../db/migrate.js';
import {
  YakalayanEpostaGonderici,
  YakalayanSmsGonderici,
  base32Coz,
  sayacHesapla,
  totpKodu,
} from '../modules/hesap/index.js';
import {
  TEST_APP_PASSWORD,
  TEST_SISTEM_PASSWORD,
  withDatabase,
  type TestDbUrls,
} from './global-setup.js';

export function testDb(): TestDbUrls | null {
  return inject('testDb');
}

export const dbYok = () => {
  const yok = testDb() === null;
  if (yok) console.warn('[api testleri] DATABASE_URL tanımlı değil: DB testleri atlanıyor.');
  return yok;
};

export interface TestServisi {
  service: Service;
  sms: YakalayanSmsGonderici;
}

/** `testServisi` ayrica gonderilen e-postalari yakalar (e-posta kodu girisi testleri). */
export type EpostaYakalayanTestServisi = TestServisi & { eposta: YakalayanEpostaGonderici };

export function testServisi(
  ekEnv: Record<string, string> = {},
  urls: TestDbUrls | null = testDb(),
): EpostaYakalayanTestServisi {
  if (!urls) throw new Error('testDb yok');
  const sms = new YakalayanSmsGonderici();
  const eposta = new YakalayanEpostaGonderici();
  const env = loadServiceEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: urls.appUrl,
    DATABASE_SISTEM_URL: urls.sistemUrl,
    ...ekEnv,
  });
  return { service: buildService(env, { sms, eposta }), sms, eposta };
}

let ipSayaci = randomInt(1, 200);
/** Her giris icin ayri istemci IP'si: OTP IP hiz siniri testler arasi sizmasin. */
export const yeniIp = () =>
  `10.${String(randomInt(0, 255))}.${String(ipSayaci++ % 250)}.${String(randomInt(1, 254))}`;

export const rastgeleTelefon = () => `+9055${String(randomInt(10_000_000, 99_999_999))}`;

/**
 * Telefonlu davet (ADR 0012): davet telefona baglidir, yalniz o numarayla giris yapan kabul eder. Testler davet
 * govdesine rastgele telefon ekler ve `belirtec -> telefon` eslesmesini tutar; kabul eden `davetliGirisi` ile
 * ayni numarayla girer.
 */
const davetTelefonlari = new Map<string, string>();
export const davetGovdesi = (
  g: Record<string, unknown>,
): Record<string, unknown> & { telefon: string } => ({
  ...g,
  telefon: typeof g.telefon === 'string' ? g.telefon : rastgeleTelefon(),
});
/** Davet olusturma yanitindan (tekil) belirtec -> telefon eslesmesini kaydeder. */
export function davetKaydet(
  yanit: { statusCode: number; json: () => unknown },
  govde: { telefon: string },
): void {
  if (yanit.statusCode !== 201) return;
  const { belirtec } = yanit.json() as { belirtec: string };
  davetTelefonlari.set(belirtec, govde.telefon);
}
export const davetTelefonu = (belirtec: string): string | undefined =>
  davetTelefonlari.get(belirtec);
/** Davetin telefonuyla OTP girisi (belirtec bilinmiyorsa rastgele numara). */
export const davetliGirisi = (servis: TestServisi, belirtec: string) =>
  otpIleGiris(servis, davetTelefonlari.get(belirtec));
export async function davetOlusturTest(
  servis: TestServisi,
  url: string,
  token: string,
  govde: Record<string, unknown>,
) {
  const g = davetGovdesi(govde);
  const res = await servis.service.app.inject({
    method: 'POST',
    url,
    headers: bearer(token),
    payload: g,
  });
  davetKaydet(res, g);
  return res;
}

export interface GirisSonucu {
  telefon: string;
  oturum: string;
  kullaniciId: string;
}

/** OTP gonder + dogrula; SMS kodu yakalayicidan okunur. */
export async function otpIleGiris(
  { service, sms }: TestServisi,
  telefon = rastgeleTelefon(),
): Promise<GirisSonucu> {
  const remoteAddress = yeniIp();
  const gonder = await service.app.inject({
    method: 'POST',
    url: '/auth/otp/gonder',
    remoteAddress,
    payload: { telefon },
  });
  if (gonder.statusCode !== 200) throw new Error(`otp gonder: ${gonder.body}`);
  const kod = sms.sonKod(telefon);
  if (!kod) throw new Error('SMS kodu yakalanamadı');
  const dogrula = await service.app.inject({
    method: 'POST',
    url: '/auth/otp/dogrula',
    remoteAddress,
    payload: { telefon, kod },
  });
  if (dogrula.statusCode !== 200) throw new Error(`otp dogrula: ${dogrula.body}`);
  const govde = dogrula.json<{ oturum_belirteci: string; kullanici: { id: string } }>();
  return { telefon, oturum: govde.oturum_belirteci, kullaniciId: govde.kullanici.id };
}

export interface TokenSonucu {
  accessToken: string;
  govde: {
    kurum_id: string | null;
    uyelik_id: string | null;
    rol: string | null;
    roller: string[];
    uyelikler: { uyelik_id: string; kurum_id: string; rol: string }[];
  };
}

export async function tokenAl(
  { service }: TestServisi,
  oturum: string,
  govde: { kurum_id?: string; uyelik_id?: string } = {},
): Promise<TokenSonucu> {
  const res = await service.app.inject({
    method: 'POST',
    url: '/auth/token',
    headers: { authorization: `Bearer ${oturum}` },
    payload: govde,
  });
  if (res.statusCode !== 200) throw new Error(`token: ${res.body}`);
  const j = res.json<TokenSonucu['govde'] & { access_token: string }>();
  return { accessToken: j.access_token, govde: j };
}

export interface HazirPlatformKullanicisi extends GirisSonucu {
  rol: 'destek' | 'yonetici';
  /** Kurulumdan ve oturumda 2FA dogrulamasindan SONRA alinmis belirtec (`plat_2fa_exp` claim'li). */
  token: string;
  sir: string;
}

/**
 * Platform kullanicisi hazirlar: OTP girisi, `platform_rolu`, 2FA kurulumu + onayi ve yeni erisim belirteci.
 * `ikinciAdim=false` ise 2FA yapilmaz (belirtec yalniz `plat` claim'i tasir).
 */
export async function hazirPlatformKullanicisi(
  servis: TestServisi,
  sistem: postgres.Sql,
  rol: 'destek' | 'yonetici',
  ikinciAdim = true,
  remoteAddress?: string,
): Promise<HazirPlatformKullanicisi> {
  const giris = await otpIleGiris(servis);
  await sistem`update hesap.kullanicilar set platform_rolu = ${rol} where id = ${giris.kullaniciId}`;
  let { accessToken } = await tokenAl(servis, giris.oturum);
  let sir = '';
  if (ikinciAdim) {
    const cagri = (url: string, payload: object) =>
      servis.service.app.inject({
        method: 'POST',
        url,
        headers: bearer(accessToken),
        payload,
        ...(remoteAddress ? { remoteAddress } : {}),
      });
    const kur = await cagri('/platform/ikinci-adim/kur', {});
    if (kur.statusCode !== 200) throw new Error(`2fa kur: ${kur.body}`);
    sir = kur.json<{ sir: string }>().sir;
    const kod = totpKodu(base32Coz(sir), sayacHesapla(new Date()));
    const onay = await cagri('/platform/ikinci-adim/onayla', { kod });
    if (onay.statusCode !== 200) throw new Error(`2fa onayla: ${onay.body}`);
    accessToken = (await tokenAl(servis, giris.oturum)).accessToken;
  }
  return { ...giris, rol, token: accessToken, sir };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Guncel KVKK metnini kabul eder. */
export async function rizaKabulEt({ service }: TestServisi, accessToken: string): Promise<void> {
  const guncel = await service.app.inject({
    url: '/v1/hesap/rizalar/guncel',
    headers: bearer(accessToken),
  });
  const metinler = guncel.json<{ metinler: { id: string; kabul_edildi: boolean }[] }>().metinler;
  for (const m of metinler.filter((x) => !x.kabul_edildi)) {
    const res = await service.app.inject({
      method: 'POST',
      url: '/v1/hesap/rizalar',
      headers: bearer(accessToken),
      payload: { riza_metni_id: m.id },
    });
    if (res.statusCode !== 200) throw new Error(`riza: ${res.body}`);
  }
}

export interface KurumluKullanici extends GirisSonucu {
  kurumId: string;
  token: string;
  uyelikId: string;
}

/** Giris + rıza + kurum olusturma + kurum bagli token. */
export async function kurumluKullanici(
  t: TestServisi,
  tur: 'bireysel' | 'ekip' | 'kurum' = 'kurum',
  ad = 'Test Kurumu',
): Promise<KurumluKullanici> {
  const giris = await otpIleGiris(t);
  const ilk = await tokenAl(t, giris.oturum);
  await rizaKabulEt(t, ilk.accessToken);
  const res = await t.service.app.inject({
    method: 'POST',
    url: '/v1/hesap/kurumlar',
    headers: bearer(ilk.accessToken),
    payload: { ad, tur },
  });
  if (res.statusCode !== 201) throw new Error(`kurum: ${res.body}`);
  const kurumId = res.json<{ kurum: { id: string } }>().kurum.id;
  const sonuc = await tokenAl(t, giris.oturum, { kurum_id: kurumId });
  return { ...giris, kurumId, token: sonuc.accessToken, uyelikId: sonuc.govde.uyelik_id ?? '' };
}

/** Reddedilen sorgunun (Drizzle sarmalayicisi dahil) tum hata zincirinin metni. */
export async function hataMetni(islem: Promise<unknown>): Promise<string> {
  try {
    await islem;
  } catch (err) {
    const parcalar: string[] = [];
    for (let e: unknown = err; e instanceof Error; e = e.cause) parcalar.push(e.message);
    return parcalar.join(' | ');
  }
  throw new Error('İşlem reddedilmeliydi');
}

/** Paylasilan veritabanini etkilememesi gereken testler icin ayri, sifirdan migrate edilmis veritabani. */
export async function izoleVeritabani(): Promise<{
  urls: TestDbUrls;
  temizle: () => Promise<void>;
}> {
  const kok = testDb();
  if (!kok) throw new Error('testDb yok');
  const name = `kopru_api_iz_${String(process.pid)}_${Date.now().toString(36)}`;
  const admin = postgres(kok.adminUrl, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`create database ${name}`);
  const ownerUrl = withDatabase(kok.adminUrl, name);
  await migrate({
    url: ownerUrl,
    appPassword: TEST_APP_PASSWORD,
    sistemPassword: TEST_SISTEM_PASSWORD,
  });
  return {
    urls: {
      adminUrl: kok.adminUrl,
      ownerUrl,
      appUrl: withDatabase(kok.adminUrl, name, 'api_app', TEST_APP_PASSWORD),
      sistemUrl: withDatabase(kok.adminUrl, name, 'api_sistem', TEST_SISTEM_PASSWORD),
      name,
    },
    temizle: async () => {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}
