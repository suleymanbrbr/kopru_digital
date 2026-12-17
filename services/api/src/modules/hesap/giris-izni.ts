import { errorCodes } from '@kopru/contracts';
import { AppError, type Database } from '@kopru/service-kit';
import { eq, sql } from 'drizzle-orm';

import type { Env } from '../../config.js';
import { girisIzinleri, kullanicilar } from '../../db/schema.js';
import { uyelikleriGetir } from './uyelik-deposu.js';

/** Kullaniciya donen sabit mesaj: yalniz "bu numara listede degil" bilgisi, baska ayrinti yok. */
export const GIRIS_IZINLI_DEGIL_MESAJI = 'Bu numara şu an giriş için tanımlı değil.';
export const GIRIS_IZINLI_DEGIL_EPOSTA_MESAJI = 'Bu e-posta adresi şu an giriş için tanımlı değil.';

/**
 * Giris izni (`GIRIS_IZIN_LISTESI`, ADR 0012): `kapali` iken herkes izinli; `zorunlu` iken bir numara su
 * kaynaklardan en az birine sahipse giris yapabilir:
 *  1. platform listesi: `GIRIS_IZINLI_TELEFONLAR` (ortam tohumu) ∪ `hesap.giris_izinleri` (panelden yonetilir);
 *  2. herhangi bir kurumda etkin (`aktif`) uyelik;
 *  3. o telefona verilmis, suresi dolmamis, bekleyen davet.
 * Hepsi `api_app` ile okunur: (1) kiracisiz tablo, (2) kullanici duzeyi RLS kolu (`withUser`), (3) dar kapsamli
 * SECURITY DEFINER fonksiyonu (`hesap.telefona_bekleyen_davet_var_mi`, yalniz boolean). RLS'i atlatan yeni
 * yol yoktur. Telefon hicbir log ya da olaya yazilmaz.
 *
 * E-posta kodu girisi (ADR 0004 notu, 2026-12-17) icin platform listesi uygulanmaz (liste telefondur); izin iki
 * kaynaktan gelir: (a) adres, etkin uyeligi olan bir kullanicida DOGRULANMIS durur ya da platform tarafindan
 * atanmistir (`eposta_atandi_at`, admin "uye ekle"; kod girilince dogrulanir) ve (b) adrese verilmis, bekleyen,
 * suresi dolmamis davet (`hesap.epostaya_bekleyen_davet_var_mi`).
 */
export interface GirisIzni {
  readonly zorunlu: boolean;
  izinliMi(telefonE164: string): Promise<boolean>;
  /** Izinli degilse `403 giris_izinli_degil` firlatir (ayrinti vermez). */
  kontrolEt(telefonE164: string): Promise<void>;
  /** E-posta kodu girisi icin ayni kapi (adres kucuk harfe cevrilmis olmali). */
  epostaIzinliMi(eposta: string): Promise<boolean>;
  epostaKontrolEt(eposta: string): Promise<void>;
}

export function girisIzniOlustur(
  env: Pick<Env, 'GIRIS_IZIN_LISTESI' | 'GIRIS_IZINLI_TELEFONLAR'>,
  db: Database,
): GirisIzni {
  const zorunlu = env.GIRIS_IZIN_LISTESI === 'zorunlu';
  const tohum = new Set(env.GIRIS_IZINLI_TELEFONLAR);

  const listede = async (telefon: string): Promise<boolean> => {
    if (tohum.has(telefon)) return true;
    const [satir] = await db.orm
      .select({ id: girisIzinleri.id })
      .from(girisIzinleri)
      .where(eq(girisIzinleri.telefon_e164, telefon))
      .limit(1);
    return satir !== undefined;
  };

  /** Telefonu olmayan uyelik giris izni vermez (giris yalniz telefon OTP ile): kullanici telefondan bulunur. */
  const etkinUyelikVar = async (telefon: string): Promise<boolean> => {
    const [k] = await db.orm
      .select({ id: kullanicilar.id })
      .from(kullanicilar)
      .where(eq(kullanicilar.telefon_e164, telefon))
      .limit(1);
    if (!k) return false;
    return (await uyelikleriGetir(db, k.id)).length > 0;
  };

  const bekleyenDavetVar = async (telefon: string): Promise<boolean> => {
    const satirlar = await db.orm.execute<{ var: boolean }>(
      sql`select hesap.telefona_bekleyen_davet_var_mi(${telefon}) as var`,
    );
    return satirlar[0]?.var === true;
  };

  /**
   * Adres bir kullanicida dogrulanmis ya da platform tarafindan atanmis (dogrulanmamis ama atanmis) ve kullanicinin
   * etkin uyeligi var. Kullanicinin kendi yazdigi dogrulanmamis adres izin vermez (baskasinin adresini yazan
   * kisi o adrese giris izni uretemez).
   */
  const epostaUyeligiVar = async (eposta: string): Promise<boolean> => {
    const [k] = await db.orm
      .select({
        id: kullanicilar.id,
        dogrulandi: kullanicilar.eposta_dogrulandi_at,
        atandi: kullanicilar.eposta_atandi_at,
      })
      .from(kullanicilar)
      .where(eq(kullanicilar.eposta, eposta))
      .limit(1);
    if (!k || !(k.dogrulandi || k.atandi)) return false;
    return (await uyelikleriGetir(db, k.id)).length > 0;
  };

  const epostaDavetiVar = async (eposta: string): Promise<boolean> => {
    const satirlar = await db.orm.execute<{ var: boolean }>(
      sql`select hesap.epostaya_bekleyen_davet_var_mi(${eposta}::citext) as var`,
    );
    return satirlar[0]?.var === true;
  };

  const epostaIzinliMi = async (eposta: string): Promise<boolean> => {
    if (!zorunlu) return true;
    return (await epostaUyeligiVar(eposta)) || (await epostaDavetiVar(eposta));
  };

  const izinliMi = async (telefon: string): Promise<boolean> => {
    if (!zorunlu) return true;
    return (
      (await listede(telefon)) ||
      (await etkinUyelikVar(telefon)) ||
      (await bekleyenDavetVar(telefon))
    );
  };
  return {
    zorunlu,
    izinliMi,
    epostaIzinliMi,
    async epostaKontrolEt(eposta) {
      if (!(await epostaIzinliMi(eposta))) {
        throw new AppError(403, errorCodes.girisIzinliDegil, GIRIS_IZINLI_DEGIL_EPOSTA_MESAJI);
      }
    },
    async kontrolEt(telefon) {
      if (!(await izinliMi(telefon))) {
        throw new AppError(403, errorCodes.girisIzinliDegil, GIRIS_IZINLI_DEGIL_MESAJI);
      }
    },
  };
}
