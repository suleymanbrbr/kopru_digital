import { errorCodes } from '@kopru/contracts';
import { AppError, type Database } from '@kopru/service-kit';
import { eq } from 'drizzle-orm';

import type { Env } from '../../config.js';
import { girisIzinleri } from '../../db/schema.js';

/** Kullaniciya donen sabit mesaj: yalniz "bu numara listede degil" bilgisi, baska ayrinti yok. */
export const GIRIS_IZINLI_DEGIL_MESAJI = 'Bu numara şu an giriş için tanımlı değil.';

/**
 * Giris izin listesi (`GIRIS_IZIN_LISTESI`): `kapali` iken herkes izinli; `zorunlu` iken yalniz
 * `GIRIS_IZINLI_TELEFONLAR` (ortam tohumu) ∪ `hesap.giris_izinleri` (platform panelinden yonetilir).
 * Okuma `api_app` ile yapilir (tablo kiracisiz, yazma yalniz `api_sistem`).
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
  const izinliMi = async (telefon: string): Promise<boolean> => {
    if (!zorunlu) return true;
    if (tohum.has(telefon)) return true;
    const [satir] = await db.orm
      .select({ id: girisIzinleri.id })
      .from(girisIzinleri)
      .where(eq(girisIzinleri.telefon_e164, telefon))
      .limit(1);
    return satir !== undefined;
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
