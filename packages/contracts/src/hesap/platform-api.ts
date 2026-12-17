import { z } from 'zod';

import {
  AboneligiSema,
  AbonelikKaynakSema,
  AbonelikPlanSema,
  PeriyotSema,
} from '../abonelik/api.js';
import { RolSema } from './izinler.js';
import { ModulKoduSema } from './moduller.js';
import { kurumDurumSema, kurumTurSema, uyelikDurumSema } from './olaylar.js';

/**
 * Platform yonetimi (`/platform/*`) ve herkese acik platform mesaji sozlesmeleri (ADR 0004).
 * Platform uclari yalniz `plat` claim'li, ikinci adimi tamamlamis ve IP izin listesindeki
 * kullaniciya aciktir. Kisisel veri yalniz maskeli doner.
 */

export const PLATFORM_ROLLERI = ['destek', 'yonetici'] as const;
export const PlatformRoluSema = z.enum(PLATFORM_ROLLERI);
export type PlatformRolu = z.infer<typeof PlatformRoluSema>;

const zaman = z.iso.datetime({ offset: true });
const imlec = z.string().min(1).max(200);
const limit = (varsayilan: number) => z.coerce.number().int().min(1).max(200).default(varsayilan);

/** Bir degisikligin gerekcesi denetim kaydina yazilir. */
export const PlatformNedenSema = z.string().trim().min(10).max(500);

// --- Kimlik ve ikinci adim -------------------------------------------------------------------

export const PlatformBenYanitSema = z.object({
  kullanici_id: z.uuid(),
  platform_rolu: PlatformRoluSema,
  ikinci_adim: z.object({
    kurulu: z.boolean(),
    oturumda_dogrulandi: z.boolean(),
    yedek_kod_kalan: z.number().int(),
  }),
});

export const IkinciAdimKurYanitSema = z.object({
  otpauth_uri: z.string(),
  sir: z.string().describe('Base32 sır; QR okutulamazsa elle girilir.'),
  yedek_kodlar: z
    .array(z.string())
    .describe('Tek kullanımlık yedek kodlar; yalnız bu yanıtta gösterilir.'),
});
export const IkinciAdimKodGirdiSema = z.object({
  kod: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'Kod 6 haneli olmalı.'),
});
export const IkinciAdimDogrulaGirdiSema = z
  .object({
    kod: z
      .string()
      .trim()
      .regex(/^[0-9]{6}$/, 'Kod 6 haneli olmalı.')
      .optional(),
    yedek_kod: z.string().trim().min(8).max(32).optional(),
  })
  .refine((g) => (g.kod === undefined) !== (g.yedek_kod === undefined), {
    message: 'kod veya yedek_kod verin (yalnız biri).',
  });
export const IkinciAdimYanitSema = z.object({
  dogrulandi: z.literal(true),
  yedek_kod_kalan: z.number().int(),
});

// --- Kurumlar ---------------------------------------------------------------------------------

export const PlatformKurumAramaSorguSema = z.object({
  q: z
    .string()
    .trim()
    .min(2)
    .max(200)
    .optional()
    .describe('Kurum adı, kurum kimliği, sahibin telefonu (tam) veya e-postası (tam).'),
  durum: kurumDurumSema.optional(),
  limit: limit(25),
  imlec: imlec.optional(),
});

export const PlatformSahipOzetiSema = z.object({
  kullanici_id: z.uuid(),
  telefon_maskeli: z.string().nullable(),
  eposta_maskeli: z.string().nullable(),
});

export const PlatformKurumOzetiSema = z.object({
  id: z.uuid(),
  ad: z.string(),
  tur: kurumTurSema,
  durum: kurumDurumSema,
  created_at: zaman,
  sahipler: z.array(PlatformSahipOzetiSema),
});

export const PlatformKurumOlusturGirdiSema = z
  .object({
    ad: z.string().trim().min(1).max(200),
    tur: kurumTurSema,
    telefon: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .optional()
      .describe(
        'Atanacak kişinin telefonu (+90...). `telefon` ya da `eposta` (yalnız biri) zorunlu.',
      ),
    eposta: z
      .email()
      .optional()
      .describe(
        'Atanacak kişinin e-postası. Hesap bu adresle, doğrulanmamış açılır; ilk e-posta kodu girişinde doğrulanır.',
      ),
    rol: z
      .enum(['sahip', 'yonetici'])
      .default('sahip')
      .describe(
        '`sahip` (varsayılan): abonelik dahil her şey. `yonetici`: kurum sahipsiz açılır (abonelik işlerini platform yürütür); bireysel kurumda verilemez.',
      ),
    sahip_gorunen_ad: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Atanan kişinin üyelikte görünen adı (yeni kullanıcıda profil adı da olur).'),
    saat_dilimi: z.string().min(1).max(64).default('Europe/Istanbul'),
  })
  .refine((g) => !(g.tur === 'bireysel' && g.rol === 'yonetici'), {
    path: ['rol'],
    message: 'Bireysel kurumda atanan kişi sahip olur.',
  })
  .refine((g) => (g.telefon === undefined) !== (g.eposta === undefined), {
    path: ['telefon'],
    message: 'Telefon ya da e-posta verin (yalnız biri).',
  });
export const PlatformKurumOlusturYanitSema = z.object({
  kurum: PlatformKurumOzetiSema,
  sahip_yeni_kullanici: z
    .boolean()
    .describe('true: telefon için kullanıcı bu işlemle oluşturuldu (ilk girişte OTP ile açılır).'),
});

export const PlatformKurumGuncelleGirdiSema = z
  .object({
    ad: z.string().trim().min(1).max(200).optional(),
    saat_dilimi: z.string().min(1).max(64).optional(),
    neden: PlatformNedenSema,
  })
  .refine((g) => g.ad !== undefined || g.saat_dilimi !== undefined, {
    message: 'ad ya da saat_dilimi verin.',
  });
export const PlatformKurumGuncelleYanitSema = z.object({
  id: z.uuid(),
  ad: z.string(),
  saat_dilimi: z.string(),
});
export const PlatformKurumListeYanitSema = z.object({
  kurumlar: z.array(PlatformKurumOzetiSema),
  sonraki_imlec: imlec.nullable(),
});

export const PlatformModulDurumuSema = z.object({
  modul_kodu: ModulKoduSema,
  kurum_acik: z.boolean().describe('Kurum düzeyinde etkin değer (kayıt yoksa true).'),
  kurum_ayari_var: z.boolean(),
  alt_duzey_kapali_sayisi: z
    .number()
    .int()
    .describe('Kademe/grup düzeyinde kapatılan ayar sayısı.'),
});
export const PlatformBetaSema = z.object({
  ozellik_kodu: z.string(),
  acik: z.boolean(),
  updated_at: zaman,
});
export const PlatformAskiDurumuSema = z.object({
  askida: z.boolean().describe('Platform yöneticisi kurumu elle askıya aldı.'),
  neden: z.string().nullable(),
  askida_at: zaman.nullable(),
});
export const PlatformAbonelikOzetiSema = z.object({
  /** Etkin ya da en son abonelik; hiç yoksa `null`. */
  abonelik: AboneligiSema.nullable(),
  /** Abonelik `askida` / `sona_erdi`: yazma istekleri `402 abonelik_gerekli`. */
  yazma_kilitli: z.boolean(),
});
export const PlatformKurumDetayYanitSema = PlatformKurumOzetiSema.extend({
  saat_dilimi: z.string(),
  platform_aski: PlatformAskiDurumuSema,
  abonelik: PlatformAbonelikOzetiSema,
  uye_sayilari: z.object({
    aktif_toplam: z.number().int(),
    rollere_gore: z.record(RolSema, z.number().int()),
    diger_durumlar: z.number().int(),
  }),
  moduller: z.array(PlatformModulDurumuSema),
  beta_ozellikleri: z.array(PlatformBetaSema),
});

// --- Kurum uyeleri ---------------------------------------------------------------------------

export const PlatformUyelikListeSorguSema = z.object({
  /** Gorunen ada gore arama (buyuk/kucuk harf ve Turkce I/i farki yok sayilir). */
  ad: z.string().trim().min(2).max(100).optional(),
  rol: RolSema.optional(),
  durum: uyelikDurumSema.optional(),
  limit: limit(50),
  imlec: imlec.optional(),
});
export const PlatformUyelikSema = z.object({
  uyelik_id: z.uuid(),
  kullanici_id: z.uuid().describe('Taklit hedefi olarak kullanılır.'),
  rol: RolSema,
  durum: uyelikDurumSema,
  gorunen_ad: z.string().nullable(),
  telefon_maskeli: z.string().nullable(),
  eposta_maskeli: z.string().nullable(),
  created_at: zaman,
});
export const PlatformUyelikListeYanitSema = z.object({
  uyelikler: z.array(PlatformUyelikSema),
  sonraki_imlec: imlec.nullable(),
});

/** Platformdan eklenebilen roller (veli Faz 1'de yok). */
export const PlatformUyelikRolSema = z.enum(['sahip', 'yonetici', 'ogretmen', 'ogrenci']);
export const PlatformUyelikEkleGirdiSema = z
  .object({
    telefon: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .optional()
      .describe('`telefon` ya da `eposta` (yalnız biri) zorunlu.'),
    eposta: z
      .email()
      .optional()
      .describe(
        'E-posta ile ekleme: yeni kişinin hesabı bu adresle, doğrulanmamış açılır; ilk e-posta kodu girişinde doğrulanır.',
      ),
    rol: PlatformUyelikRolSema,
    gorunen_ad: z.string().trim().min(1).max(200).optional(),
    neden: PlatformNedenSema,
  })
  .refine((g) => (g.telefon === undefined) !== (g.eposta === undefined), {
    path: ['telefon'],
    message: 'Telefon ya da e-posta verin (yalnız biri).',
  });
export const PlatformUyelikEkleYanitSema = z.object({
  uyelik: PlatformUyelikSema,
  yeni_kullanici: z.boolean(),
  yeniden_etkinlestirildi: z
    .boolean()
    .describe('true: aynı rolde askıda/ayrılmış üyelik vardı, yeniden etkinleştirildi.'),
});
export const PlatformUyelikRolGirdiSema = z.object({
  rol: z.enum(['sahip', 'yonetici', 'ogretmen']),
  neden: PlatformNedenSema,
});
export const PlatformUyelikDurumGirdiSema = z.object({
  durum: z
    .enum(['aktif', 'askida', 'ayrildi'])
    .describe(
      '`askida`: pasifleştir (geri açılır). `ayrildi`: kurumdan çıkar (kayıt arşivde kalır).',
    ),
  neden: PlatformNedenSema,
});
export const PlatformUyelikParamSema = z.object({ kurum_id: z.uuid(), uyelik_id: z.uuid() });

// --- Planlar (yalniz magaza urun kodlari duzenlenir) -------------------------------------------

const magazaUrunKodu = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .regex(/^[A-Za-z0-9._:-]+$/, 'Yalnız harf, rakam ve . _ : - kullanılabilir.');
export const PlatformPlanSema = AbonelikPlanSema.extend({
  aktif: z.boolean(),
  created_at: zaman,
});
export const PlatformPlanListeYanitSema = z.object({ planlar: z.array(PlatformPlanSema) });
export const PlatformPlanKodParamSema = z.object({
  kod: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9_]+$/),
});
export const PlatformMagazaUrunKodlariGirdiSema = z
  .object({
    apple: magazaUrunKodu.nullable().optional().describe('null: kodu sil; verilmezse değişmez.'),
    google: magazaUrunKodu.nullable().optional().describe('null: kodu sil; verilmezse değişmez.'),
    neden: PlatformNedenSema,
  })
  .refine((g) => g.apple !== undefined || g.google !== undefined, {
    message: 'apple ya da google verin.',
  });
export const PlatformMagazaUrunKodlariYanitSema = z.object({
  planlar: z.array(PlatformPlanSema).describe('Güncellenen koda ait tüm sürümler.'),
});

export const PlatformModulAyarlaGirdiSema = z.object({
  acik: z.boolean().nullable().describe('null: kuruma özel ayarı sil (varsayılana dön).'),
  neden: PlatformNedenSema,
});
export const PlatformModulAyarlaYanitSema = z.object({
  modul_kodu: ModulKoduSema,
  kurum_acik: z.boolean(),
  kurum_ayari_var: z.boolean(),
});

export const BetaOzellikKoduSema = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
export const PlatformBetaAyarlaGirdiSema = z.object({
  acik: z.boolean().nullable().describe('null: bayrağı sil.'),
  neden: PlatformNedenSema,
});
export const PlatformBetaAyarlaYanitSema = z.object({
  ozellik_kodu: z.string(),
  acik: z.boolean().nullable(),
});

// --- Platform askisi (abonelik askisindan ayri) -----------------------------------------------

export const PlatformKurumAskiGirdiSema = z.object({ neden: PlatformNedenSema });
export const PlatformKurumAskiYanitSema = z.object({
  kurum_id: z.uuid(),
  durum: kurumDurumSema,
  platform_aski: PlatformAskiDurumuSema,
  /** `ac` sonrasi abonelik de kilitliyse kurum `askida` kalir (abonelik askisi). */
  abonelik_kilitli: z.boolean(),
  degisti: z.boolean().describe('false: kurum zaten istenen durumdaydı.'),
});

// --- Abonelik duzeltmeleri (yalniz `yonetici`) ------------------------------------------------

export const PlatformOdemeSema = z.object({
  id: z.uuid(),
  abonelik_id: z.uuid(),
  kaynak: AbonelikKaynakSema,
  durum: z.enum(['basarili', 'basarisiz', 'iade']),
  tutar_kurus: z.number().int(),
  kdv_kurus: z.number().int(),
  donem_baslangic_at: zaman,
  donem_bitis_at: zaman,
  odeme_at: zaman,
  hata_kodu: z.string().nullable(),
});
export const PlatformAbonelikYanitSema = PlatformAbonelikOzetiSema.extend({
  gecmis: z.array(AboneligiSema).describe('Tüm abonelik kayıtları, yeniden eskiye (en çok 50).'),
  odemeler: z.array(PlatformOdemeSema).describe('Ödemeler, yeniden eskiye (en çok 50).'),
});

export const PlatformKurumsalAktivasyonGirdiSema = z.object({
  plan_kodu: z.string().regex(/^[a-z][a-z0-9_]*$/),
  sozlesme_no: z.string().trim().min(1).max(100),
  periyot: PeriyotSema.default('aylik'),
  donem_baslangic_at: zaman.optional().describe('Varsayılan: şimdi.'),
  donem_bitis_at: zaman.optional().describe('Varsayılan: periyoda göre 30 / 365 gün.'),
  fiyat_kurus: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Anlaşılan fiyat; varsayılan plan fiyatı.'),
  neden: PlatformNedenSema,
});
export const PlatformDenemeUzatGirdiSema = z.object({
  gun: z.number().int().min(1).max(90),
  neden: PlatformNedenSema,
});
export const PlatformEkSureGirdiSema = z.object({
  gun: z.number().int().min(1).max(60),
  neden: PlatformNedenSema,
});
export const PlatformPlanDegistirGirdiSema = z.object({
  plan_kodu: z.string().regex(/^[a-z][a-z0-9_]*$/),
  periyot: PeriyotSema.optional(),
  hemen: z
    .boolean()
    .default(true)
    .describe(
      'false: ücretli abonelikte hedef plan dönem sonunda uygulanır (sahip akışıyla aynı).',
    ),
  neden: PlatformNedenSema,
});
export const PlatformAbonelikIptalGirdiSema = z.object({
  hemen: z
    .boolean()
    .default(false)
    .describe(
      'true: abonelik hemen `iptal` olur; false: yenileme iptal edilir, dönem sonunda biter.',
    ),
  neden: PlatformNedenSema,
});
export const PlatformAbonelikAskiyaAlGirdiSema = z.object({ neden: PlatformNedenSema });
export const PlatformAbonelikEylemYanitSema = z.object({
  abonelik: AboneligiSema,
  kurum_durumu: kurumDurumSema,
  platform_askida: z.boolean(),
});

// --- Taklit -----------------------------------------------------------------------------------

export const TaklitBaslatGirdiSema = z.object({
  hedef_kullanici_id: z.uuid(),
  kurum_id: z.uuid(),
  neden: PlatformNedenSema,
});
export const TaklitBaslatYanitSema = z.object({
  taklit_id: z.uuid(),
  access_token: z.string(),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int(),
  bitis_at: zaman,
  kurum_id: z.uuid(),
  hedef_kullanici_id: z.uuid(),
  rol: RolSema,
  aktarim_adresi: z
    .string()
    .describe(
      'Web uygulamasında taklidi açan adres (`/api/taklit/gecis?kod=...`). Kod 60 sn geçerli ve tek kullanımlıktır; erişim belirteci değildir.',
    ),
  aktarim_bitis_at: zaman,
});
export const TaklitAktarimYanitSema = z.object({
  taklit_id: z.uuid(),
  aktarim_adresi: z.string(),
  aktarim_bitis_at: zaman,
});
/** `POST /auth/taklit/degistir`: aktarim kodunu taklit belirtecine cevirir (kod tek kullanimlik). */
export const TaklitDegistirGirdiSema = z.object({
  kod: z.string().min(16).max(128),
});
export const TaklitDegistirYanitSema = z.object({
  taklit_id: z.uuid(),
  access_token: z.string(),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int(),
  bitis_at: zaman,
  kurum_id: z.uuid(),
  hedef_kullanici_id: z.uuid(),
  uyelik_id: z.uuid(),
  rol: RolSema,
});
export const TaklitSonlandirYanitSema = z.object({
  taklit_id: z.uuid(),
  sonlandirildi: z.literal(true),
});

// --- Denetim ----------------------------------------------------------------------------------

export const PlatformDenetimSorguSema = z.object({
  kurum_id: z.uuid().optional(),
  aktor_id: z.uuid().optional(),
  eylem: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe('Tam eylem adı (ör. `platform.modul_ayarla`) veya `onek.*`.'),
  baslangic: zaman.optional(),
  bitis: zaman.optional(),
  limit: limit(50),
  imlec: imlec.optional(),
});
export const PlatformDenetimKaydiSema = z.object({
  id: z.uuid(),
  created_at: zaman,
  eylem: z.string(),
  kurum_id: z.uuid().nullable(),
  aktor_kullanici_id: z.uuid().nullable(),
  taklit_kayit_id: z.uuid().nullable(),
  hedef_turu: z.string().nullable(),
  hedef_id: z.uuid().nullable(),
  neden: z.string().nullable(),
  ip: z.string().nullable(),
  ayrinti: z.record(z.string(), z.unknown()).nullable(),
});
export const PlatformDenetimListeYanitSema = z.object({
  kayitlar: z.array(PlatformDenetimKaydiSema),
  sonraki_imlec: imlec.nullable(),
});

// --- Sistem sagligi ---------------------------------------------------------------------------

export const PlatformSistemSagligiYanitSema = z.object({
  uretildi_at: zaman,
  outbox: z.object({
    bekleyen: z.number().int().describe('Henüz yayımlanmamış olay sayısı.'),
    en_eski_yas_sn: z.number().int().nullable(),
    hatali: z.number().int().describe('En az bir kez denenip yayımlanamayan olay sayısı.'),
  }),
  kuyruklar: z.object({
    pgboss_kurulu: z.boolean(),
    derinlikler: z.array(
      z.object({ kuyruk: z.string(), durum: z.string(), sayi: z.number().int() }),
    ),
    basarisiz: z.number().int(),
  }),
  http: z.object({
    kaynak: z.literal('surec_ici'),
    pencere_dk: z.number().int(),
    istek: z.number().int(),
    hata_5xx: z.number().int(),
    oran_5xx: z.number().describe('0..1; istek yoksa 0.'),
  }),
});

// --- Giris izinleri (demo / kapali on yuz) -----------------------------------------------------

/** Etkin izin = ortam tohumu (`GIRIS_IZINLI_TELEFONLAR`) + bu tablo. Telefon yalniz maskeli doner. */
export const PlatformGirisIzniSema = z.object({
  id: z.uuid(),
  telefon_maskeli: z.string(),
  not: z.string().nullable(),
  created_at: zaman,
});
export const PlatformGirisIzniListeYanitSema = z.object({
  izinler: z.array(PlatformGirisIzniSema),
  mod: z.enum(['kapali', 'zorunlu']).describe('`GIRIS_IZIN_LISTESI` degeri.'),
  env_tohum_sayisi: z
    .number()
    .int()
    .describe('Ortam degiskeninden gelen (silinemez) numara sayisi.'),
});
export const PlatformGirisIzniEkleGirdiSema = z.object({
  telefon: z.string().trim().min(7).max(20),
  not: z.string().trim().min(1).max(60).optional(),
});
export const PlatformGirisIzniSilYanitSema = z.object({
  id: z.uuid(),
  silindi: z.literal(true),
});

// --- Bakim / duyuru mesaji --------------------------------------------------------------------

export const PlatformMesajOnemSema = z.enum(['bilgi', 'uyari', 'kritik']);
export const PlatformMesajiOlusturGirdiSema = z
  .object({
    baslik: z.string().trim().min(1).max(120),
    metin: z.string().trim().min(1).max(2000),
    onem: PlatformMesajOnemSema.default('bilgi'),
    baslangic_at: zaman.optional().describe('Boşsa şimdi.'),
    bitis_at: zaman,
  })
  .refine((g) => g.baslangic_at === undefined || g.bitis_at > g.baslangic_at, {
    message: 'bitis_at, baslangic_at sonrasında olmalı.',
    path: ['bitis_at'],
  });
export const PlatformMesajiSema = z.object({
  id: z.uuid(),
  baslik: z.string(),
  metin: z.string(),
  onem: PlatformMesajOnemSema,
  baslangic_at: zaman,
  bitis_at: zaman,
});
export const PlatformMesajiYonetimSema = PlatformMesajiSema.extend({
  iptal_at: zaman.nullable(),
  created_at: zaman,
});
export const PlatformMesajiListeYanitSema = z.object({
  mesajlar: z.array(PlatformMesajiYonetimSema),
});
/** Herkese acik: etkin mesaj yoksa `mesaj: null`. */
export const PlatformMesajiAcikYanitSema = z.object({
  mesaj: PlatformMesajiSema.nullable(),
});

export type PlatformAbonelikOzeti = z.infer<typeof PlatformAbonelikOzetiSema>;
export type PlatformAbonelikYanit = z.infer<typeof PlatformAbonelikYanitSema>;
export type PlatformKurumDetayYanit = z.infer<typeof PlatformKurumDetayYanitSema>;
export type PlatformGirisIzni = z.infer<typeof PlatformGirisIzniSema>;
export type PlatformPlan = z.infer<typeof PlatformPlanSema>;
export type PlatformUyelik = z.infer<typeof PlatformUyelikSema>;
export type PlatformMesaji = z.infer<typeof PlatformMesajiSema>;
export type TaklitDegistirYanit = z.infer<typeof TaklitDegistirYanitSema>;
export type TaklitBaslatYanit = z.infer<typeof TaklitBaslatYanitSema>;
