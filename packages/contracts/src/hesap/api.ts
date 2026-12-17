import { z } from 'zod';

import { KapsamSema, RolSema } from './izinler.js';
import { ModulKoduSema } from './moduller.js';
import { kurumDurumSema, kurumTurSema, uyelikDurumSema } from './olaylar.js';

/**
 * `hesap` HTTP API sozlesmeleri. Alanlar `snake_case`; istemciler (web, mobil, api-client)
 * ayni semalari kullanir. Hata govdesi `errorResponseSchema`dir (error.ts).
 */

const telefonGirdi = z
  .string()
  .trim()
  .min(7)
  .max(20)
  .describe('Telefon: 05xx..., 5xx..., 90 5xx... veya +905xx... biçiminde. Sunucu E.164e çevirir.');

// --- Kimlik --------------------------------------------------------------------------------

export const OtpGonderGirdiSema = z.object({ telefon: telefonGirdi });
export const OtpGonderYanitSema = z.object({
  gonderildi: z.literal(true),
  gecerlilik_sn: z.number().int(),
});

export const OtpDogrulaGirdiSema = z.object({
  telefon: telefonGirdi,
  kod: z.string().regex(/^[0-9]{6}$/, 'Kod 6 haneli olmalı.'),
});

/** E-posta kodu (OTP) girisi (ADR 0004, 2026-12-17): telefon OTP'nin yaninda ikinci yontem; kod 6 hane, 5 dk. */
const epostaGirdi = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .describe('E-posta adresi; sunucu küçük harfe çevirir.');
export const EpostaOtpGonderGirdiSema = z.object({ eposta: epostaGirdi });
export const EpostaOtpDogrulaGirdiSema = z.object({
  eposta: epostaGirdi,
  kod: z.string().regex(/^[0-9]{6}$/, 'Kod 6 haneli olmalı.'),
});
/** Herkese açık: bu dağıtımda hangi giriş yöntemleri çalışır (istemci seçiciyi buna göre çizer). */
export const GirisYontemleriYanitSema = z.object({
  telefon: z.literal(true),
  eposta: z
    .boolean()
    .describe('`EPOSTA_SAGLAYICI=smtp` iken true; aksi halde e-posta kodu uçları 503 döner.'),
});

export const EpostaDogrulamaGonderGirdiSema = z.object({ eposta: z.email() });
export const EpostaDogrulamaGonderYanitSema = z.object({ gonderildi: z.literal(true) });
export const EpostaDogrulaSorguSema = z.object({
  belirtec: z.string().min(10).max(512).describe('E-postadaki doğrulama bağlantısındaki belirteç.'),
});
export const EpostaDogrulaYanitSema = z.object({ dogrulandi: z.literal(true) });

export const KullaniciOzetSema = z.object({
  id: z.uuid(),
  gorunen_ad: z.string().nullable(),
  telefon_e164: z.string().nullable(),
  eposta: z.string().nullable(),
  dil: z.string(),
});

/** Telefon OTP giris/kayit yaniti. Web'de oturum cerezi de set edilir; mobil `oturum_belirteci`ni guvenli depoda tutar. */
export const OturumYanitSema = z.object({
  oturum_belirteci: z
    .string()
    .describe('Opak oturum belirteci. `POST /auth/token` için Bearer olarak gönderilir.'),
  kullanici: KullaniciOzetSema,
  yeni_kullanici: z.boolean(),
});

export const UyelikOzetSema = z.object({
  uyelik_id: z.uuid(),
  kurum_id: z.uuid(),
  kurum_ad: z.string().nullable(),
  kurum_tur: kurumTurSema.nullable(),
  rol: RolSema,
  durum: uyelikDurumSema,
  sube_id: z.uuid().nullable(),
});

export const TokenGirdiSema = z.object({
  kurum_id: z.uuid().optional(),
  uyelik_id: z.uuid().optional(),
});
export const TokenYanitSema = z.object({
  access_token: z.string(),
  /**
   * Dönüştürülmüş (rotated) oturum belirteci: Bearer ile gönderilen oturum belirteci yenilemede değişir ve
   * istemci bunu eskisinin yerine saklamalıdır. Eski belirteç kısa bir toleranstan sonra tekrar sunulursa
   * oturum iptal edilir (çalıntı belirteç tespiti). Çerezle çağrıda dönmez.
   */
  oturum_belirteci: z.string().optional(),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int(),
  kurum_id: z.uuid().nullable(),
  uyelik_id: z.uuid().nullable(),
  rol: RolSema.nullable(),
  roller: z.array(RolSema),
  uyelikler: z.array(UyelikOzetSema),
});

// --- Riza (KVKK) ---------------------------------------------------------------------------

export const RizaMetniSema = z.object({
  id: z.uuid(),
  tur: z.enum(['kvkk_aydinlatma', 'acik_riza', 'kullanim_kosullari', 'veli_onayi']),
  surum: z.string(),
  dil: z.string(),
  baslik: z.string(),
  govde_markdown: z.string(),
  govde_sha256: z.string().describe('Hex'),
  kabul_edildi: z.boolean(),
});
export const GuncelRizaYanitSema = z.object({
  metinler: z.array(RizaMetniSema),
  onay_gerekli: z.boolean(),
});
export const RizaKaydetGirdiSema = z.object({
  riza_metni_id: z.uuid(),
  karar: z.enum(['kabul', 'ret', 'geri_cekildi']).default('kabul'),
  kaynak: z.enum(['web', 'ios', 'android']).default('web'),
});
export const RizaKaydetYanitSema = z.object({
  riza_id: z.uuid(),
  karar: z.enum(['kabul', 'ret', 'geri_cekildi']),
  onay_gerekli: z.boolean(),
});

export const BenKullaniciSema = KullaniciOzetSema.extend({
  eposta_dogrulandi: z
    .boolean()
    .describe('E-posta adresi doğrulandı mı (eposta yoksa false). Davet eşleştirmesi için ipucu.'),
});

/** `ortak.bransler`: global referans listesi (kiracısız, kişisel veri yok). */
export const BransSema = z.object({
  kod: z.string(),
  ad: z.string(),
  sira: z.number().int(),
});
export const BransListeYanitSema = z.object({ bransler: z.array(BransSema) });
export const BransListeSorguSema = z.object({
  kurum_id: z
    .uuid()
    .optional()
    .describe(
      'Etkin kurumun kimliği: yalnız o kurumda kullanılabilen (atanmış ya da soru masası olan; bireysel kurumda tümü) branşlar döner.',
    ),
  atandigim: z
    .enum(['true', 'false'])
    .optional()
    .describe(
      '`true` ve çağıran öğretmense: yalnız kendisine atanmış (etkin atama) branşlar döner. Diğer rollerde yok sayılır; `kurum_id` ile birlikte kullanılır.',
    ),
});

export const BenYanitSema = z.object({
  kullanici: BenKullaniciSema,
  onay_gerekli: z.boolean(),
  uyelikler: z.array(UyelikOzetSema),
  kurum_acma_acik: z
    .boolean()
    .describe(
      'Kullanici kendi kurumunu acabilir mi? `false` (KURUM_ACMA=platform): kurumu platform yoneticisi acar; istemci "Kurumunu kur" akisini gostermez.',
    ),
  eposta_acik: z
    .boolean()
    .describe(
      'E-posta gercekten gonderiliyor mu (`EPOSTA_SAGLAYICI=smtp`)? `false` iken dogrulama e-postasi kimseye ulasmaz; istemci e-posta ekleme kartini gostermez.',
    ),
});

// --- Kurum ---------------------------------------------------------------------------------

export const kurumAyarlariSema = z.object({
  vurgu_rengi: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Renk #RRGGBB biçiminde olmalı.')
    .optional(),
  logo_url: z.url().max(2000).optional(),
  sessiz_saat_varsayilan: z.string().optional(),
  ders_hatirlatma_dk: z.number().int().min(0).max(1440).optional(),
  yoklama_kilit_gun: z.number().int().min(0).max(365).optional(),
  /** Öğrenci kalan ders sayısını görsün mü (varsayılan true; kapalıysa `kalan_kredi: null`). */
  ogrenci_kalan_ders_gorur: z.boolean().optional(),
  /** Öğrenci kendi deneme sonucunu girebilsin mi (varsayılan true; girişler öğretmen onayına düşer). */
  ogrenci_deneme_girisi: z.boolean().optional(),
});

export const KurumSema = z.object({
  id: z.uuid(),
  ad: z.string(),
  tur: kurumTurSema,
  kisa_ad: z.string().nullable(),
  saat_dilimi: z.string(),
  durum: kurumDurumSema,
  ayarlar: kurumAyarlariSema,
  surum: z.number().int(),
  created_at: z.iso.datetime({ offset: true }),
});

export const KurumOlusturGirdiSema = z.object({
  ad: z.string().trim().min(1).max(200),
  tur: kurumTurSema,
  saat_dilimi: z.string().min(1).max(64).default('Europe/Istanbul'),
  gorunen_ad: z.string().trim().min(1).max(200).optional().describe('Üyelikte kullanılacak ad.'),
});
export const KurumOlusturYanitSema = z.object({
  kurum: KurumSema,
  uyelikler: z.array(UyelikOzetSema),
});

export const KurumGuncelleGirdiSema = z
  .object({
    ad: z.string().trim().min(1).max(200),
    saat_dilimi: z.string().min(1).max(64),
    logo_url: z.url().max(2000).nullable(),
    vurgu_rengi: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'Renk #RRGGBB biçiminde olmalı.')
      .nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'En az bir alan gönderilmeli.');

// --- Modul ayarlari ------------------------------------------------------------------------

export const ModulAyariSema = z.object({
  id: z.uuid(),
  modul_kodu: ModulKoduSema,
  kapsam: z.enum(['kurum', 'kademe', 'grup']),
  kapsam_id: z.uuid(),
  acik: z.boolean(),
});
export const ModulAyarlariYanitSema = z.object({
  ayarlar: z.array(ModulAyariSema),
  /** Kurum duzeyinde etkin durum (kademe/grup daraltmalari dikkate alinmaz). */
  kurum_etkin: z.record(z.string(), z.boolean()),
});
export const ModulAyariYazGirdiSema = z.object({
  modul_kodu: ModulKoduSema,
  kapsam: z.enum(['kurum', 'kademe', 'grup']),
  kapsam_id: z.uuid().optional().describe('`kurum` kapsamında boş bırakılabilir.'),
  acik: z.boolean().nullable().describe('null: mirasa dön (satır silinir).'),
});
export const ModulAyariYazYanitSema = z.object({
  ayar: ModulAyariSema.nullable(),
});
export const ModulEtkinSorguSema = z.object({
  modul_kodu: ModulKoduSema,
  kademe_id: z.uuid().optional(),
  grup_id: z.uuid().optional(),
});
export const ModulEtkinYanitSema = z.object({ modul_kodu: ModulKoduSema, acik: z.boolean() });
export const ModulEtkinTumuSorguSema = z.object({
  kademe_id: z.uuid().optional(),
  grup_id: z.uuid().optional(),
});
export const ModulEtkinTumuYanitSema = z.object({
  moduller: z
    .record(ModulKoduSema, z.boolean())
    .describe('Her modül kodu için bu kademe/grupta etkin mi (kurum > kademe > grup).'),
});

// --- Oturum yonetimi -----------------------------------------------------------------------

export const OturumSema = z.object({
  id: z.uuid(),
  created_at: z.iso.datetime({ offset: true }),
  son_kullanim_at: z.iso.datetime({ offset: true }),
  expires_at: z.iso.datetime({ offset: true }),
  cihaz: z.string().nullable().describe('Kısaltılmış cihaz/tarayıcı bilgisi (en çok 80 karakter).'),
  ip_maskeli: z.string().nullable().describe('IP adresinin ilk bölümleri, kalanı maskeli.'),
  bu_oturum: z.boolean().describe('İsteği yapan oturum mu.'),
});
export const OturumListeYanitSema = z.object({ oturumlar: z.array(OturumSema) });
export const OturumParamSema = z.object({ oturum_id: z.uuid() });
export const OturumSonlandirYanitSema = z.object({ sonlandirildi: z.literal(true) });
export const OturumlariKapatGirdiSema = z.object({
  mevcut_haric: z.boolean().default(false).describe('true: isteği yapan oturum açık kalır.'),
});
export const OturumlariKapatYanitSema = z.object({ kapatilan: z.number().int().min(0) });

// --- Uyelikler -----------------------------------------------------------------------------

export const UyeSema = z.object({
  uyelik_id: z.uuid(),
  kullanici_id: z.uuid(),
  rol: RolSema,
  durum: uyelikDurumSema,
  gorunen_ad: z.string().nullable(),
  sube_id: z.uuid().nullable(),
  kademe_id: z.uuid().nullable(),
  katildi_at: z.iso.datetime({ offset: true }).nullable(),
});
export const UyeListeSorguSema = z.object({
  rol: RolSema.optional(),
  durum: uyelikDurumSema.optional().describe('Üyelik durumuna göre süz (arşiv = `ayrildi`).'),
  q: z.string().trim().min(1).max(100).optional().describe('Görünen ada göre arama.'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  imlec: z.uuid().optional().describe('Önceki sayfanın `sonraki_imlec` değeri.'),
});
export const UyeListeYanitSema = z.object({
  uyeler: z.array(UyeSema),
  kapsam: KapsamSema,
  sonraki_imlec: z.uuid().nullable(),
});

// --- Ogrenci profili -----------------------------------------------------------------------

export const HEDEF_SINAVLAR = ['lgs', 'tyt', 'ayt', 'ydt', 'diger'] as const;
export const HedefSinavSema = z.enum(HEDEF_SINAVLAR);
export const OGRENCI_NOTU_EN_FAZLA = 4000;

/**
 * Ogrenci profili (yalniz personel: `ogrenci.profil.oku`). Telefon yalniz maskeli doner; `notlar` ogretmen
 * notudur, ogrenciye gosterilmez ve olaylara girmez.
 */
export const OgrenciProfilSema = z.object({
  uyelik_id: z.uuid(),
  gorunen_ad: z.string().nullable(),
  durum: uyelikDurumSema,
  kademe_id: z.uuid().nullable(),
  kademe_ad: z.string().nullable(),
  hedef_sinav: HedefSinavSema.nullable(),
  notlar: z.string().nullable(),
  yas_alti_18: z.boolean(),
  telefon_maskeli: z.string().nullable(),
  katildi_at: z.iso.datetime({ offset: true }).nullable(),
  ayrildi_at: z.iso.datetime({ offset: true }).nullable(),
  /** Kademe degistirme ve arsivleme izni (`uyelik.yaz`) var mi: arayuz dugmeleri icin. */
  yapi_duzenlenebilir: z.boolean(),
});
export const OgrenciProfilGuncelleSema = z
  .object({
    hedef_sinav: HedefSinavSema.nullable().optional(),
    notlar: z.string().trim().max(OGRENCI_NOTU_EN_FAZLA).nullable().optional(),
    yas_alti_18: z.boolean().optional(),
    kademe_id: z
      .uuid()
      .nullable()
      .optional()
      .describe('Elle sınıf/kademe değiştirme (`uyelik.yaz`).'),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'En az bir alan gerekli.' });

/**
 * Toplu ad cozme (duyuru okuyanlari gibi): uyelik kimlikleri -> gorunen ad, tek istek. Yalniz `duyuru.yaz`
 * iznine sahip personel (kapsami `uyelik.oku` listesiyle ayni daralir); kapsam disi ya da bulunamayan
 * kimlikler yanitta yer almaz. Ad olaylara girmez; bu uc kisisel veriyi yalniz yetkili istemciye doner.
 */
export const UYE_ADLARI_EN_FAZLA = 500;
export const UyeAdlariIstegiSema = z.object({
  uyelik_idleri: z.array(z.uuid()).min(1).max(UYE_ADLARI_EN_FAZLA),
});
export const UyeAdlariYanitiSema = z.object({
  uyeler: z.array(z.object({ uyelik_id: z.uuid(), gorunen_ad: z.string().nullable() })),
});

export type KurumOlusturGirdi = z.infer<typeof KurumOlusturGirdiSema>;
export type KurumSemaTipi = z.infer<typeof KurumSema>;
export type TokenYanit = z.infer<typeof TokenYanitSema>;

export * from './grup-davet-api.js';
export * from './sinif-katilim-api.js';
