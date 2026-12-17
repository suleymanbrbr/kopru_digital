import type { Page } from '@playwright/test';
import postgres from 'postgres';

/** Gercek api ve veritabani adresleri; ortamdan degistirilebilir. */
export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
/** `hesap.dogrulamalar` okumak icin superuser baglantisi (yalnizca yerel test). */
export const API_ADMIN_DB_URL =
  process.env.API_ADMIN_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5433/api';

const uretilenTelefonlar = new Set<string>();

/** Her calistirmada benzersiz, gecerli bir cep telefonu (5XXXXXXXXX); ayni surecte iki kez ayni numara uretilmez. */
export function benzersizTelefon(): string {
  for (;;) {
    const sonek = `${String(Date.now() % 10_000_000)}${String(Math.floor(Math.random() * 100)).padStart(2, '0')}`;
    const telefon = `5${sonek.padStart(9, '0').slice(-9)}`;
    if (!uretilenTelefonlar.has(telefon)) {
      uretilenTelefonlar.add(telefon);
      return telefon;
    }
  }
}

/** Api ve veritabani erisilebilir mi? Degilse atlama nedenini dondurur. */
export async function ortamSorunu(): Promise<string | null> {
  try {
    const yanit = await fetch(`${API_URL}/health`, { signal: AbortSignal.timeout(3000) });
    if (!yanit.ok) return `api ${API_URL} /health ${String(yanit.status)} dondu`;
  } catch {
    return `api ${API_URL} adresine ulasilamadi (gercek api calismiyor)`;
  }
  const sql = postgres(API_ADMIN_DB_URL, { max: 1, connect_timeout: 3 });
  try {
    await sql`select 1`;
  } catch {
    return `veritabani (${API_ADMIN_DB_URL.replace(/:[^:@/]*@/, ':***@')}) erisilemedi`;
  } finally {
    await sql.end({ timeout: 1 });
  }
  return null;
}

/**
 * Telefona gonderilen son OTP kodunu veritabanindan okur (gercek api'de sabit kod yok).
 * `deger` bicimi: `<6 hane>:<deneme sayisi>`.
 */
export async function sonOtpKodu(telefon: string): Promise<string> {
  const sql = postgres(API_ADMIN_DB_URL, { max: 1 });
  try {
    for (let i = 0; i < 20; i += 1) {
      const satirlar = await sql<{ deger: string }[]>`
        select deger from hesap.dogrulamalar
        where tanimlayici like ${`%${telefon}`} and expires_at > now()
        order by created_at desc limit 1`;
      const kod = satirlar[0]?.deger.split(':')[0];
      if (kod && /^\d{6}$/.test(kod)) return kod;
      await new Promise((coz) => setTimeout(coz, 250));
    }
    throw new Error(`OTP kodu bulunamadi (telefon ${telefon})`);
  } finally {
    await sql.end({ timeout: 1 });
  }
}

async function apiIstek<T>(yol: string, govde: unknown, belirtec?: string): Promise<T> {
  const yanit = await fetch(`${API_URL}${yol}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(belirtec ? { authorization: `Bearer ${belirtec}` } : {}),
    },
    body: JSON.stringify(govde),
  });
  if (!yanit.ok) throw new Error(`${yol} ${String(yanit.status)}: ${await yanit.text()}`);
  return (await yanit.json()) as T;
}

/**
 * Kurum olusturma arayuzde henuz yok: ayni kullanici icin ikinci bir OTP girisiyle
 * (KVKK tarayicida onaylanmis olmali) api uzerinden kurum acar. Kurum adini dondurur.
 */
export async function kurumOlustur(telefon: string, ad: string): Promise<string> {
  await apiIstek('/auth/otp/gonder', { telefon });
  const kod = await sonOtpKodu(telefon);
  const { oturum_belirteci: oturum } = await apiIstek<{ oturum_belirteci: string }>(
    '/auth/otp/dogrula',
    { telefon, kod },
  );
  const { access_token: erisim } = await apiIstek<{ access_token: string }>(
    '/auth/token',
    {},
    oturum,
  );
  await apiIstek('/v1/hesap/kurumlar', { ad, tur: 'kurum' }, erisim);
  return ad;
}

/** OTP gonderim sinirina (IP basina saatte 20) takilmamak icin yerel sayaci temizler. */
export async function otpSiniriniTemizle(): Promise<void> {
  const sql = postgres(API_ADMIN_DB_URL, { max: 1 });
  try {
    await sql`delete from hesap.otp_istekleri`;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/**
 * Telefon OTP ile kullanıcı açar (tek giriş yöntemi), adresi profil alanına yazar (yerelde veritabanından;
 * profilden e-posta ekleme uç noktası henüz yok) ve doğrulama bağlantısını Mailpit'ten okur.
 * Döndürdüğü `telefon` ile ilgili kullanıcı tekrar bulunabilir.
 */
export async function epostaliKullaniciVeBaglanti(
  eposta: string,
): Promise<{ baglanti: string; telefon: string }> {
  const telefon = benzersizTelefon();
  await apiIstek('/auth/otp/gonder', { telefon });
  const { kullanici } = await apiIstek<{ kullanici: { id: string } }>('/auth/otp/dogrula', {
    telefon,
    kod: await sonOtpKodu(telefon),
  });
  const sql = postgres(API_ADMIN_DB_URL, { max: 1 });
  try {
    await sql`update hesap.kullanicilar set eposta = ${eposta} where id = ${kullanici.id}`;
  } finally {
    await sql.end({ timeout: 1 });
  }
  await apiIstek('/auth/eposta/dogrulama-gonder', { eposta });
  for (let i = 0; i < 20; i += 1) {
    const arama = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${eposta}`)}`,
    );
    const { messages } = (await arama.json()) as { messages?: { ID: string }[] };
    const id = messages?.[0]?.ID;
    if (id) {
      const ileti = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const baglanti = /https?:\/\/\S*eposta-dogrula\?belirtec=\S+/.exec(ileti.Text)?.[0];
      if (baglanti) return { baglanti, telefon };
    }
    await new Promise((coz) => setTimeout(coz, 250));
  }
  throw new Error(`dogrulama e-postasi bulunamadi (${eposta})`);
}

/** Profildeki e-posta adresinin doğrulanıp doğrulanmadığını veritabanından okur. */
export async function epostaDogrulandiMi(eposta: string): Promise<boolean> {
  const sql = postgres(API_ADMIN_DB_URL, { max: 1 });
  try {
    const satirlar = await sql<{ dogrulandi: boolean }[]>`
      select (eposta_dogrulandi_at is not null) as dogrulandi
      from hesap.kullanicilar where eposta = ${eposta}`;
    return satirlar[0]?.dogrulandi ?? false;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/**
 * KVKK onayindan sonra adi olmayan yeni kullanici `/ad` adimina gider (Ö3): ad doldurulup devam edilir.
 * Alan onceden doluysa (davet ad tasidiysa) oldugu gibi birakilir. Ad adimi cikmazsa (adi olan kullanici) bir sey yapmaz.
 */
export async function adAdiminiGec(page: Page, ad = 'Deneme Kullanıcı'): Promise<void> {
  await page.waitForURL(/\/(ad|kurum-sec|[0-9a-f-]{36}\/.*|davet\/.+)$/, { timeout: 30_000 });
  if (!page.url().endsWith('/ad')) return;
  const alan = page.getByLabel('Adın ve soyadın');
  if ((await alan.inputValue()) === '') await alan.fill(ad);
  await page.getByRole('button', { name: 'Devam et' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/ad'), { timeout: 30_000 });
}
