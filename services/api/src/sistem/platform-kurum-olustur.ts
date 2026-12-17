import { errorCodes } from '@kopru/contracts';
import { AppError, type Database, type Tx } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { withSistem, type SistemBaglami } from './with-sistem.js';

export interface PlatformKurumSahibi {
  kullaniciId: string;
  yeniKullanici: boolean;
  /** Kullanicinin kayitli gorunen adi (yeni kullanicida verilen ad). */
  gorunenAd: string | null;
}

/** Telefondan kullaniciyi bulur ya da olusturur (`platform-yonetici.ts` ile ayni yol). `api_sistem` islemi icinde. */
export async function kullaniciyiBulVeyaOlustur(
  tx: Tx,
  girdi: { telefonE164: string; gorunenAd: string | null },
): Promise<PlatformKurumSahibi> {
  const mevcut = await tx.execute<{ id: string; gorunen_ad: string | null; durum: string }>(
    sql`select id, gorunen_ad, durum from hesap.kullanicilar
        where telefon_e164 = ${girdi.telefonE164} for update`,
  );
  if (mevcut[0]) {
    if (mevcut[0].durum !== 'aktif') {
      throw new AppError(409, errorCodes.conflict, 'Bu telefona ait hesap etkin değil.');
    }
    // Profil adi bossa platformdan verilen ad profile de yazilir (listelerde "Adsiz" gorunmesin).
    const verilen = girdi.gorunenAd?.trim() ?? '';
    const kayitli = mevcut[0].gorunen_ad?.trim() ?? '';
    if (kayitli === '' && verilen !== '') {
      await tx.execute(
        sql`update hesap.kullanicilar set gorunen_ad = ${verilen} where id = ${mevcut[0].id}::uuid`,
      );
    }
    return {
      kullaniciId: mevcut[0].id,
      yeniKullanici: false,
      gorunenAd: kayitli !== '' ? mevcut[0].gorunen_ad : verilen !== '' ? verilen : null,
    };
  }
  const id = uuidv7();
  await tx.execute(sql`
    insert into hesap.kullanicilar (id, telefon_e164, telefon_dogrulandi_at, gorunen_ad)
    values (${id}::uuid, ${girdi.telefonE164}, now(), ${girdi.gorunenAd})`);
  return { kullaniciId: id, yeniKullanici: true, gorunenAd: girdi.gorunenAd };
}

/**
 * Platform yoneticisinin kurum ici islemi (uye ekleme/rol/durum, kurum duzenleme, ADR 0012): `api_sistem`
 * islemi + denetim satiri ayni islemde. Is govdesini cagiran verir.
 */
export function platformKurumIslemiSistem<T>(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withSistem(sistemDb, baglam, fn);
}

/**
 * Platform yoneticisinin kurum acmasi (ADR 0012): sahip telefonuna ait kullaniciyi bulur ya da olusturur
 * (`platform-yonetici.ts` ile ayni yol: telefon dogrulanmis sayilir, giris yine OTP ile yapilir) ve kurum
 * kurma govdesini AYNI `api_sistem` islemi icinde calistirir; boylece kurum, uyelikler ve kullanici ya birlikte
 * olusur ya da hic olusmaz. Denetim satiri `withSistem` ile ayni islemde yazilir; kisisel veri denetime girmez.
 * `withSistem` yalniz `src/sistem/**` altindan cagrilir (ESLint `kopru/sistem-siniri`).
 */
export function platformKurumOlusturSistem<T>(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  girdi: { telefonE164: string; gorunenAd: string | null },
  fn: (tx: Tx, sahip: PlatformKurumSahibi) => Promise<T>,
): Promise<T> {
  return withSistem(sistemDb, baglam, async (tx) =>
    fn(tx, await kullaniciyiBulVeyaOlustur(tx, girdi)),
  );
}
