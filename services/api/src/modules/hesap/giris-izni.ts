import { errorCodes } from '@kopru/contracts';
import { AppError, type Database } from '@kopru/service-kit';
import { eq, sql } from 'drizzle-orm';

import type { Env } from '../../config.js';
import { girisIzinleri, kullanicilar } from '../../db/schema.js';
import { uyelikleriGetir } from './uyelik-deposu.js';

/** Kullaniciya donen sabit mesaj: yalniz "bu numara listede degil" bilgisi, baska ayrinti yok. */
export const GIRIS_IZINLI_DEGIL_MESAJI = 'Bu numara şu an giriş için tanımlı değil.';

/**
 * Giris izni (`GIRIS_IZIN_LISTESI`, ADR 0012): `kapali` iken herkes izinli; `zorunlu` iken bir numara su
 * kaynaklardan en az birine sahipse giris yapabilir:
 *  1. platform listesi: `GIRIS_IZINLI_TELEFONLAR` (ortam tohumu) ∪ `hesap.giris_izinleri` (panelden yonetilir);
 *  2. herhangi bir kurumda etkin (`aktif`) uyelik;
 *  3. o telefona verilmis, suresi dolmamis, bekleyen davet.
 * Hepsi `api_app` ile okunur: (1) kiracisiz tablo, (2) kullanici duzeyi RLS kolu (`withUser`), (3) dar kapsamli
 * SECURITY DEFINER fonksiyonu (`hesap.telefona_bekleyen_davet_var_mi`, yalniz boolean). RLS'i atlatan yeni
 * yol yoktur. Telefon hicbir log ya da olaya yazilmaz.
 */
export interface GirisIzni {
  readonly zorunlu: boolean;
  izinliMi(telefonE164: string): Promise<boolean>;
  /** Izinli degilse `403 giris_izinli_degil` firlatir (ayrinti vermez). */
  kontrolEt(telefonE164: string): Promise<void>;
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
    async kontrolEt(telefon) {
      if (!(await izinliMi(telefon))) {
        throw new AppError(403, errorCodes.girisIzinliDegil, GIRIS_IZINLI_DEGIL_MESAJI);
      }
    },
  };
}
