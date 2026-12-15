import type { Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';

import { withSistem } from './with-sistem.js';

/**
 * Kimlik tablolarinda biriken, artik hicbir islevi kalmayan satirlarin gunluk temizligi (S1-14).
 *
 * Saklama sureleri, ilgili hiz siniri/gecerlilik pencerelerinden BILEREK uzundur (pencere icindeki bir
 * satir silinirse sayac sifirlanir ve sinir delinir):
 * - `hesap.otp_istekleri`: telefon sayaci 1 saat, IP sayaci 1 saat, e-posta giris kilidi 15 dakika
 *   penceresi kullanir. 48 saat saklanir (en uzun pencerenin 48 kati; saat dilimi/gece isi kaymasi ve
 *   olay incelemesi icin bol pay). Tablo telefon numarasi ve e-posta adresi icerdiginden KVKK
 *   veri azaltma geregi daha uzun tutulmaz.
 * - `hesap.dogrulamalar` (Better Auth OTP kodu ve baglanti kayitlari): gecerlilik suresi (OTP 5 dk,
 *   e-posta baglantisi 1 saat) dolduktan 1 gun sonra silinir. Better Auth yalniz kullanilan kaydi
 *   siler; hic kullanilmayan kodlar tabloda kalirdi.
 * - `hesap.oturumlar`: suresi (30 gun, kayan) dolmus oturum satiri 7 gun sonra silinir. Better Auth
 *   suresi dolmus oturuma erisildiginde siler; hic donmeyen cihazlarin satiri kalirdi. Bu pay,
 *   "oturumlarim" ekraninda yakin gecmisin gorunmesi ve olay incelemesi icindir.
 *
 * - `hesap.sinif_kodu_denemeleri` (sinif kodu basarisiz deneme sayaci, 15 dk pencere + 15 dk engel): son
 *   guncellemesinden 1 gun sonra silinir (pencere ve engel cok daha once biter; aktif engel silinemez).
 *   Satirlar yalniz HMAC ozeti tasir.
 *
 * Her tablo icin parti parti silinir (`FOR UPDATE SKIP LOCKED`): iki worker ayni anda calissa bile ayni
 * satiri iki kez islemez, uzun kilit tutulmaz; is tekrar calistirildiginda yapilacak is kalmadiysa hicbir
 * sey silmez (idempotent). Silmeler `api_sistem` ile ve tek denetim kaydiyla yapilir.
 */
export const OTP_ISTEK_SAKLAMA_SAAT = 48;
export const DOGRULAMA_SAKLAMA_GUN = 1;
export const OTURUM_SAKLAMA_GUN = 7;
export const SINIF_KODU_DENEME_SAKLAMA_GUN = 1;
const PARTI = 5000;

export interface KimlikTemizlikOzeti {
  otpIstekleri: number;
  dogrulamalar: number;
  oturumlar: number;
  sinifKoduDenemeleri: number;
}

export interface KimlikTemizlikSecenegi {
  /** Testler icin; varsayilan: simdi. */
  simdi?: Date;
}

export async function kimlikKayitlariniTemizle(
  db: Database | null,
  secenek: KimlikTemizlikSecenegi = {},
): Promise<KimlikTemizlikOzeti> {
  const simdi = (secenek.simdi ?? new Date()).toISOString();
  return withSistem(
    db,
    {
      eylem: 'sistem.kimlik_temizle',
      neden:
        'Günlük iş: süresi geçmiş OTP istek ve sınıf kodu deneme sayaçları, doğrulama kayıtları ve oturum satırlarını sil',
    },
    async (tx) => {
      /** Bos parti donene kadar siler; toplam silinen satir sayisini dondurur. */
      const bosalt = async (
        tablo: 'otp_istekleri' | 'dogrulamalar' | 'oturumlar' | 'sinif_kodu_denemeleri',
        kosul: ReturnType<typeof sql>,
      ): Promise<number> => {
        let toplam = 0;
        for (;;) {
          const silinen = await tx.execute(sql`
            delete from ${sql.identifier('hesap')}.${sql.identifier(tablo)}
            where id in (
              select id from ${sql.identifier('hesap')}.${sql.identifier(tablo)}
              where ${kosul}
              limit ${PARTI} for update skip locked)
            returning 1`);
          toplam += silinen.length;
          if (silinen.length < PARTI) return toplam;
        }
      };
      const ts = sql`(${simdi}::timestamptz)`;
      return {
        otpIstekleri: await bosalt(
          'otp_istekleri',
          sql`created_at < ${ts} - make_interval(hours => ${OTP_ISTEK_SAKLAMA_SAAT})`,
        ),
        dogrulamalar: await bosalt(
          'dogrulamalar',
          sql`expires_at < ${ts} - make_interval(days => ${DOGRULAMA_SAKLAMA_GUN})`,
        ),
        oturumlar: await bosalt(
          'oturumlar',
          sql`expires_at < ${ts} - make_interval(days => ${OTURUM_SAKLAMA_GUN})`,
        ),
        sinifKoduDenemeleri: await bosalt(
          'sinif_kodu_denemeleri',
          sql`updated_at < ${ts} - make_interval(days => ${SINIF_KODU_DENEME_SAKLAMA_GUN})
            and (engel_bitis is null or engel_bitis < ${ts})`,
        ),
      };
    },
  );
}
