import { createHash, createHmac } from 'node:crypto';

import type { Database } from '@kopru/service-kit';
import { and, eq, sql } from 'drizzle-orm';

import { oturumlar } from '../../db/schema.js';

/**
 * Oturum (yenileme) belirteci donusumu ve yeniden kullanim tespiti (S1-11, OAuth refresh token rotation).
 *
 * Opak oturum belirteci `POST /auth/token` her cagrildiginda (tolerans disinda) yenisiyle degisir. Donusmus
 * bir belirtec tekrar sunulursa belirtec ailesi (oturum) iptal edilir: calinti belirtecle yarisan iki taraftan
 * biri eskiyi sundugu anda ikisi de dusurulur.
 *
 * Bicim (nesil >= 1): `<oturum_id>~<nesil>~<hmac>`. HMAC sunucu sirriyla uretilir; boylece ESKI belirtecler
 * saklanmadan dogrulanir (tablo buyumez) ve oturum kimligini bilen biri sahte "eski belirtec" ile baskasinin
 * oturumunu iptal ettiremez. Nesil 0 Better Auth'un rastgele belirtecidir; donusurken yalniz SHA-256'si
 * saklanir. Ayirac `~`: Better Auth bearer eklentisi `.` iceren degeri "imzali" sayar, `~` icermez.
 *
 * Tolerans (`OTURUM_YENILEME_TOLERANS_SN`, varsayilan 30 sn): bir donusumden sonra bu sure icinde (a) yeni
 * belirtec yeniden donusturulmez, (b) bir onceki belirtec tekrar sunulursa iptal yerine GUNCEL belirtec doner.
 * Gerekce: ayni anda iki sekme ya da yaniti kaybolan istegin yeniden denenmesi mesru olarak eski belirteci
 * tekrar sunar; gunluk akisi bozmamak icin bu durum "calinti" sayilmaz. Bedeli: eski belirtece sahip biri bu
 * sure icinde guncel belirteci alabilir (ikisi ayni belirteci tutar, tespit edilmez); pencere kisa tutulur.
 * Donusum en sik tolerans araliginda bir yapildigi icin "bir onceki" disindaki her nesil kesin eskidir.
 */
const AYIRAC = '~';

const imza = (sir: string, sid: string, nesil: number): string =>
  createHmac('sha256', sir)
    .update(`kopru-oturum-belirteci-v1|${sid}|${String(nesil)}`)
    .digest('base64url');

export function belirtecUret(sir: string, sid: string, nesil: number): string {
  return `${sid}${AYIRAC}${String(nesil)}${AYIRAC}${imza(sir, sid, nesil)}`;
}

/** `sid~nesil~hmac` bicimini ve HMAC'i dogrular; bicim ya da imza hataliysa null. */
export function belirtecCoz(sir: string, ham: string): { sid: string; nesil: number } | null {
  const parca = ham.split(AYIRAC);
  if (parca.length !== 3) return null;
  const [sid, nesilMetni, mac] = parca as [string, string, string];
  if (!/^[0-9a-f-]{36}$/.test(sid) || !/^[1-9][0-9]{0,8}$/.test(nesilMetni)) return null;
  const nesil = Number(nesilMetni);
  const beklenen = Buffer.from(imza(sir, sid, nesil));
  const gelen = Buffer.from(mac);
  if (beklenen.length !== gelen.length) return null;
  let fark = 0;
  for (let i = 0; i < beklenen.length; i++) fark |= (beklenen[i] ?? 0) ^ (gelen[i] ?? 0);
  return fark === 0 ? { sid, nesil } : null;
}

const sha256 = (deger: string): Buffer => createHash('sha256').update(deger).digest();

/**
 * `Authorization: Bearer` basligindaki ham oturum belirteci (URL kodlamasi ve `.imza` eki atilmis).
 * Cerezle gelen istek icin null: donusum yalniz Bearer kullanan istemcilerde (mobil, web/admin BFF) olur.
 */
export function bearerBelirteci(baslik: string | undefined): string | null {
  if (!baslik || baslik.slice(0, 7).toLowerCase() !== 'bearer ') return null;
  let deger = baslik.slice(7).trim();
  try {
    deger = decodeURIComponent(deger);
  } catch {
    /* kodlanmamis deger */
  }
  const ham = deger.split('.')[0] ?? '';
  return ham.length > 0 && ham.length <= 256 ? ham : null;
}

export interface OturumKimligi {
  sid: string;
  kullaniciId: string;
}

export type YenilemeSonucu =
  /** `belirtec`: istemcinin bundan sonra kullanacagi oturum belirteci; null: cerez (donusum yok). */
  | { tur: 'gecerli'; kimlik: OturumKimligi; belirtec: string | null }
  /** Donusmus eski belirtec tekrar sunuldu; oturum iptal edilmeli. */
  | { tur: 'yeniden_kullanim'; kimlik: OturumKimligi }
  | { tur: 'yok' };

export interface YenilemeGirdisi {
  db: Database;
  sir: string;
  toleransSn: number;
  simdi?: Date;
}

const BELIRTEC_SECIMI = {
  id: oturumlar.id,
  kullanici_id: oturumlar.kullanici_id,
  belirtec: oturumlar.belirtec,
  nesil: oturumlar.belirtec_nesil,
  degisti_at: oturumlar.belirtec_degisti_at,
  expires_at: oturumlar.expires_at,
};

/**
 * Better Auth'un cozdugu GECERLI oturum icin donusum: tolerans disindaysa belirteci yeniler (kosullu
 * guncelleme: iki es zamanli istekten biri kazanir, digeri kazananin belirtecini alir), icindeyse
 * guncel belirteci aynen dondurur.
 */
export async function belirteciDonustur(
  g: YenilemeGirdisi,
  sid: string,
  kullaniciId: string,
): Promise<YenilemeSonucu> {
  const simdi = g.simdi ?? new Date();
  const [satir] = await g.db.orm
    .select(BELIRTEC_SECIMI)
    .from(oturumlar)
    .where(eq(oturumlar.id, sid));
  if (!satir) return { tur: 'yok' };
  const kimlik = { sid, kullaniciId };
  const toleransMs = g.toleransSn * 1000;
  const yasMs = satir.degisti_at ? simdi.getTime() - satir.degisti_at.getTime() : Infinity;
  if (toleransMs > 0 && yasMs < toleransMs) {
    return { tur: 'gecerli', kimlik, belirtec: satir.belirtec };
  }
  const yeni = belirtecUret(g.sir, sid, satir.nesil + 1);
  const guncellenen = await g.db.orm
    .update(oturumlar)
    .set({
      belirtec: yeni,
      belirtec_nesil: satir.nesil + 1,
      belirtec_degisti_at: simdi,
      ...(satir.nesil === 0 ? { ilk_belirtec_sha256: sha256(satir.belirtec) } : {}),
    })
    .where(and(eq(oturumlar.id, sid), eq(oturumlar.belirtec_nesil, satir.nesil)))
    .returning({ id: oturumlar.id });
  if (guncellenen.length > 0) return { tur: 'gecerli', kimlik, belirtec: yeni };
  // Yarisi baska bir istek kazandi: onun belirtecini ver (ayni belirtec iki istemcide de gecerli kalir).
  const [guncel] = await g.db.orm
    .select({ belirtec: oturumlar.belirtec })
    .from(oturumlar)
    .where(eq(oturumlar.id, sid));
  return guncel ? { tur: 'gecerli', kimlik, belirtec: guncel.belirtec } : { tur: 'yok' };
}

/**
 * Better Auth'un TANIMADIGI Bearer belirteci: donusmus eski bir belirtec mi? Oturum satiri `sid` (nesil >= 1)
 * ya da `ilk_belirtec_sha256` (nesil 0) ile bulunur. Hemen onceki belirtec toleransta ise gecerli sayilir ve
 * guncel belirtec doner; aksi halde `yeniden_kullanim`. Taniyamazsak (bilinmeyen/sahte/suresi dolmus) `yok`.
 */
export async function eskiBelirteciDegerlendir(
  g: YenilemeGirdisi,
  ham: string,
): Promise<YenilemeSonucu> {
  const simdi = g.simdi ?? new Date();
  const cozulen = belirtecCoz(g.sir, ham);
  const [satir] = await g.db.orm
    .select(BELIRTEC_SECIMI)
    .from(oturumlar)
    .where(
      cozulen
        ? eq(oturumlar.id, cozulen.sid)
        : sql`${oturumlar.ilk_belirtec_sha256} = ${sha256(ham)}`,
    );
  if (!satir || satir.expires_at.getTime() <= simdi.getTime()) return { tur: 'yok' };
  const eskiNesil = cozulen ? cozulen.nesil : 0;
  // Guncel belirtec (Better Auth zaten reddetti: imza hatasi vb.) ya da gelecek nesil: taniyamayiz.
  if (satir.belirtec === ham || eskiNesil >= satir.nesil) return { tur: 'yok' };
  const kimlik = { sid: satir.id, kullaniciId: satir.kullanici_id };
  const toleransMs = g.toleransSn * 1000;
  const onceki = eskiNesil === satir.nesil - 1;
  const yasMs = satir.degisti_at ? simdi.getTime() - satir.degisti_at.getTime() : Infinity;
  if (onceki && toleransMs > 0 && yasMs < toleransMs) {
    return { tur: 'gecerli', kimlik, belirtec: satir.belirtec };
  }
  return { tur: 'yeniden_kullanim', kimlik };
}
