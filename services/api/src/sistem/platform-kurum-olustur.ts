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

export type PlatformKisiGirdisi = { gorunenAd: string | null } & (
  { telefonE164: string; eposta?: undefined } | { eposta: string; telefonE164?: undefined }
);

/** Profil adi bossa platformdan verilen ad profile de yazilir (listelerde "Adsiz" gorunmesin). */
async function profilAdiniDoldur(
  tx: Tx,
  mevcut: { id: string; gorunen_ad: string | null },
  gorunenAd: string | null,
): Promise<string | null> {
  const verilen = gorunenAd?.trim() ?? '';
  const kayitli = mevcut.gorunen_ad?.trim() ?? '';
  if (kayitli === '' && verilen !== '') {
    await tx.execute(
      sql`update hesap.kullanicilar set gorunen_ad = ${verilen} where id = ${mevcut.id}::uuid`,
    );
  }
  return kayitli !== '' ? mevcut.gorunen_ad : verilen !== '' ? verilen : null;
}

/**
 * Telefondan ya da e-postadan kullaniciyi bulur ya da olusturur (`platform-yonetici.ts` ile ayni yol).
 * `api_sistem` islemi icinde.
 *
 * E-posta ile (ADR 0004 2026-12-17 notu): admin adresi sahibi dogrulamadan girdigi icin yeni hesap adresi
 * DOGRULANMAMIS ve `eposta_atandi_at` isaretli acilir; ilk e-posta kodu girisinde dogrulanir. Adres baska bir
 * hesapta: dogrulanmissa o hesap kullanilir; platformca atanmissa (ya da telefonsuz eski hesapsa) kullanilir ve
 * atanmis sayilir; kullanicinin kendi yazdigi dogrulanmamis adres + telefonu olan hesapsa adres o hesaptan
 * birakilir (yazan kisi sahipligini kanitlamamistir) ve yeni hesap acilir.
 */
export async function kullaniciyiBulVeyaOlustur(
  tx: Tx,
  girdi: PlatformKisiGirdisi,
): Promise<PlatformKurumSahibi> {
  if (girdi.eposta === undefined) {
    const mevcut = await tx.execute<{ id: string; gorunen_ad: string | null; durum: string }>(
      sql`select id, gorunen_ad, durum from hesap.kullanicilar
          where telefon_e164 = ${girdi.telefonE164} for update`,
    );
    if (mevcut[0]) {
      if (mevcut[0].durum !== 'aktif') {
        throw new AppError(409, errorCodes.conflict, 'Bu telefona ait hesap etkin değil.');
      }
      return {
        kullaniciId: mevcut[0].id,
        yeniKullanici: false,
        gorunenAd: await profilAdiniDoldur(tx, mevcut[0], girdi.gorunenAd),
      };
    }
    const id = uuidv7();
    await tx.execute(sql`
      insert into hesap.kullanicilar (id, telefon_e164, telefon_dogrulandi_at, gorunen_ad)
      values (${id}::uuid, ${girdi.telefonE164}, now(), ${girdi.gorunenAd})`);
    return { kullaniciId: id, yeniKullanici: true, gorunenAd: girdi.gorunenAd };
  }

  const adres = girdi.eposta.trim().toLowerCase();
  const mevcut = await tx.execute<{
    id: string;
    gorunen_ad: string | null;
    durum: string;
    dogrulandi: boolean;
    atandi: boolean;
    telefon_var: boolean;
  }>(
    sql`select id, gorunen_ad, durum, eposta_dogrulandi_at is not null as dogrulandi,
               eposta_atandi_at is not null as atandi, telefon_e164 is not null as telefon_var
          from hesap.kullanicilar where eposta = ${adres} for update`,
  );
  const m = mevcut[0];
  if (m) {
    if (m.durum !== 'aktif') {
      throw new AppError(409, errorCodes.conflict, 'Bu e-postaya ait hesap etkin değil.');
    }
    if (m.dogrulandi || m.atandi || !m.telefon_var) {
      if (!m.dogrulandi && !m.atandi) {
        await tx.execute(
          sql`update hesap.kullanicilar set eposta_atandi_at = now() where id = ${m.id}::uuid`,
        );
      }
      return {
        kullaniciId: m.id,
        yeniKullanici: false,
        gorunenAd: await profilAdiniDoldur(tx, m, girdi.gorunenAd),
      };
    }
    // Baskasinin kendi yazdigi, dogrulanmamis adres: o hesaptan birakilir.
    await tx.execute(
      sql`update hesap.kullanicilar set eposta = null, eposta_dogrulandi_at = null where id = ${m.id}::uuid`,
    );
  }
  const id = uuidv7();
  await tx.execute(sql`
    insert into hesap.kullanicilar (id, eposta, eposta_atandi_at, gorunen_ad)
    values (${id}::uuid, ${adres}, now(), ${girdi.gorunenAd})`);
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
  girdi: PlatformKisiGirdisi,
  fn: (tx: Tx, sahip: PlatformKurumSahibi) => Promise<T>,
): Promise<T> {
  return withSistem(sistemDb, baglam, async (tx) =>
    fn(tx, await kullaniciyiBulVeyaOlustur(tx, girdi)),
  );
}
