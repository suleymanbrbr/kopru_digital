import { z } from 'zod';

import { KapsamSema, RolSema } from './izinler.js';

/**
 * `hesap` grup, atama ve davet HTTP sozlesmeleri (docs/schema/api.md). Alanlar `snake_case`.
 * `api.ts` bunlari yeniden disa aktarir.
 */

/** Alan hata kodlari (ADR 0006: Turkce ASCII). Genel kodlar `errorCodes`tadir. */
export const hesapHataKodlari = {
  davetGecersiz: 'davet_gecersiz',
  davetBeklemiyor: 'davet_beklemiyor',
  yenidenGonderilemez: 'yeniden_gonderilemez',
  gonderimSiniriAsildi: 'gonderim_siniri_asildi',
  zatenUye: 'zaten_uye',
  uyelikAskida: 'uyelik_askida',
  kapasiteDolu: 'kapasite_dolu',
  grupArsivde: 'grup_arsivde',
  atamaCakisiyor: 'atama_cakisiyor',
  kodGecersiz: 'kod_gecersiz',
  kodKullanimDoldu: 'kod_kullanim_doldu',
  grupSinifDegil: 'grup_sinif_degil',
  istekBeklemiyor: 'istek_beklemiyor',
  /**
   * 403: davet baska bir telefona/e-postaya verilmis (ya da hedefsiz eski davet); kabul eden kullanicinin
   * dogrulanmis telefonu ya da dogrulanmis e-postasi davetin hedefiyle eslesmiyor. (Eski ad `davet_telefon_uyusmuyor`.)
   */
  davetHedefUyusmuyor: 'davet_hedef_uyusmuyor',
} as const;

const tarih = z.iso.date();
const zaman = z.iso.datetime({ offset: true });

// --- Gruplar -------------------------------------------------------------------------------

export const GrupTurSema = z.enum(['birebir', 'grup', 'sinif', 'etut']);
export const GrupDurumSema = z.enum(['aktif', 'arsiv']);

export const GrupSema = z.object({
  id: z.uuid(),
  tur: GrupTurSema,
  ad: z.string(),
  sube_id: z.uuid().nullable(),
  kademe_id: z.uuid().nullable(),
  kapasite: z.number().int().nullable(),
  renk: z.string().nullable(),
  durum: GrupDurumSema,
  arsivlendi_at: zaman.nullable(),
  uye_sayisi: z.number().int().describe('Etkin (bitis_tarihi bos) ogrenci sayisi.'),
  surum: z.number().int(),
  created_at: zaman,
});

const renkSema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Renk #RRGGBB biçiminde olmalı.');

export const GrupOlusturGirdiSema = z
  .object({
    tur: GrupTurSema,
    ad: z.string().trim().min(1).max(200),
    sube_id: z.uuid().optional(),
    kademe_id: z.uuid().optional(),
    kapasite: z.number().int().min(1).max(500).optional(),
    renk: renkSema.optional(),
  })
  .refine((v) => v.tur !== 'birebir' || v.kapasite === undefined || v.kapasite === 1, {
    message: 'Birebir grubun kapasitesi 1 olmalı.',
    path: ['kapasite'],
  });

/** `tur` degistirilemez. `null`: alani temizle. */
export const GrupGuncelleGirdiSema = z
  .object({
    ad: z.string().trim().min(1).max(200),
    sube_id: z.uuid().nullable(),
    kademe_id: z.uuid().nullable(),
    kapasite: z.number().int().min(1).max(500).nullable(),
    renk: renkSema.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'En az bir alan gönderilmeli.');

export const GrupListeSorguSema = z.object({
  durum: z.enum(['aktif', 'arsiv', 'hepsi']).default('aktif'),
  tur: GrupTurSema.optional(),
  kademe_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  imlec: z.uuid().optional().describe('Önceki sayfanın `sonraki_imlec` değeri.'),
});
/** Kurumun (arşivlenmemiş) kademeleri: kademe hedefli ödev/duyuru seçimi için. */
export const KademeSema = z.object({
  id: z.uuid(),
  ad: z.string(),
  seviye: z.number().int().nullable(),
  sira: z.number().int(),
});
export const KademeListeYanitSema = z.object({ kademeler: z.array(KademeSema) });

/** Liste satiri: birebir grupta etkin ogrencinin gorunen adi (tek sorguyla cozulur); diger turlerde `null`. */
export const GrupListeSatiriSema = GrupSema.extend({
  ogrenci_ad: z
    .string()
    .nullable()
    .describe('Yalniz birebir grupta etkin ogrencinin gorunen adi; baska turlerde `null`.'),
});
export const GrupListeYanitSema = z.object({
  gruplar: z.array(GrupListeSatiriSema),
  kapsam: KapsamSema,
  sonraki_imlec: z.uuid().nullable(),
});

export const GrupUyesiSema = z.object({
  id: z.uuid().describe('`grup_uyeleri.id`'),
  grup_id: z.uuid(),
  ogrenci_id: z.uuid().describe('Ogrenci uyeligi (`uyelikler.id`).'),
  gorunen_ad: z.string().nullable(),
  baslangic_tarihi: tarih,
  bitis_tarihi: tarih.nullable(),
  katilim_yolu: z.enum(['yonetici', 'davet', 'sinif_kodu']),
});
export const GrupUyeListeYanitSema = z.object({ uyeler: z.array(GrupUyesiSema) });

export const GrupUyeEkleGirdiSema = z.object({
  ogrenci_idleri: z
    .array(z.uuid())
    .min(1)
    .max(200)
    .describe('Ogrenci uyelik kimlikleri; tek istekte coklu ekleme.'),
});
export const GrupUyeEkleYanitSema = z.object({
  eklenenler: z.array(GrupUyesiSema),
  zaten_uye: z.array(z.uuid()).describe('Zaten etkin uye olan ogrenci uyelikleri (atlanir).'),
});

// --- Atamalar ------------------------------------------------------------------------------

export const AtamaSema = z.object({
  id: z.uuid(),
  grup_id: z.uuid(),
  ogretmen_id: z.uuid().describe('Ogretmen uyeligi (`uyelikler.id`).'),
  ogretmen_ad: z.string().nullable(),
  brans_kodu: z.string(),
  baslangic_tarihi: tarih,
  bitis_tarihi: tarih.nullable(),
  ana_ogretmen: z.boolean(),
});

export const AtamaOlusturGirdiSema = z.object({
  ogretmen_id: z.uuid(),
  brans_kodu: z.string().trim().min(1).max(64),
  ana_ogretmen: z.boolean().default(false),
});

export const AtamaListeSorguSema = z.object({
  grup_id: z.uuid().optional(),
  ogretmen_id: z.uuid().optional(),
  durum: z.enum(['etkin', 'bitmis', 'hepsi']).default('etkin'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  imlec: z.uuid().optional(),
});
export const AtamaListeYanitSema = z.object({
  atamalar: z.array(AtamaSema),
  kapsam: KapsamSema,
  sonraki_imlec: z.uuid().nullable(),
});
export const AtamaGrupListeYanitSema = z.object({ atamalar: z.array(AtamaSema) });

// --- Davetler ------------------------------------------------------------------------------

export const DavetKanalSema = z.enum(['baglanti', 'sms', 'eposta']);
/** `suresi_doldu`: durum `bekliyor` olup `expires_at` gecmisse okuma aninda bu deger doner. */
export const DavetDurumSema = z.enum(['bekliyor', 'kullanildi', 'iptal', 'suresi_doldu']);
/** Sahip davet edilmez; veli Faz 1'de davet edilmez. */
export const DavetRolSema = z.enum(['yonetici', 'ogretmen', 'ogrenci']);

export const DavetSema = z.object({
  id: z.uuid(),
  kanal: DavetKanalSema,
  rol: RolSema.exclude(['sahip']),
  durum: DavetDurumSema,
  hedef_telefon_e164: z.string().nullable(),
  hedef_eposta: z.string().nullable(),
  hedef_ad: z.string().nullable(),
  grup_id: z.uuid().nullable(),
  kademe_id: z.uuid().nullable(),
  sube_id: z.uuid().nullable(),
  davet_eden_id: z.uuid(),
  max_kullanim: z.number().int(),
  kullanim_sayisi: z.number().int(),
  gonderim_sayisi: z.number().int().describe('SMS / e-posta gonderim sayaci (en cok 3).'),
  son_gonderim_at: zaman.nullable(),
  expires_at: zaman,
  created_at: zaman,
});

const DavetOlusturTemelSema = z.object({
  kanal: DavetKanalSema,
  rol: DavetRolSema,
  telefon: z
    .string()
    .trim()
    .min(7)
    .max(20)
    .optional()
    .describe(
      'Davet hedefi (telefon ya da e-posta; en az biri zorunlu, `sms` kanalında telefon). Yalnız bu numarayla giriş yapan kullanıcı kabul edebilir.',
    ),
  eposta: z
    .email()
    .optional()
    .describe(
      'Davet hedefi (telefon ya da e-posta; en az biri zorunlu, `eposta` kanalında e-posta). Doğrulanmış e-postası bu adres olan kullanıcı kabul edebilir.',
    ),
  hedef_ad: z.string().trim().min(1).max(200).optional(),
  grup_id: z.uuid().optional().describe('Yalnız `ogrenci` daveti için: kabulde gruba eklenir.'),
  kademe_id: z.uuid().optional().describe('Yalnız `ogrenci` daveti için.'),
  sube_id: z.uuid().optional(),
  max_kullanim: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(1)
    .describe('Davet bir telefona ya da e-postaya bağlı olduğundan her zaman 1 olmalıdır.'),
  gecerlilik_gun: z.number().int().min(1).max(30).default(7),
});

type DavetTemel = z.infer<typeof DavetOlusturTemelSema>;

/** Tekil davet girdisi: alanlar + kanal/rol tutarlilik kurallari. */
export const DavetOlusturGirdiSema = DavetOlusturTemelSema.superRefine(
  (v: DavetTemel, ctx: z.RefinementCtx) => {
    if (!v.telefon && !v.eposta) {
      ctx.addIssue({
        code: 'custom',
        path: ['telefon'],
        message: 'Davet için telefon ya da e-posta gerekli.',
      });
    }
    if (v.kanal === 'sms' && !v.telefon) {
      ctx.addIssue({
        code: 'custom',
        path: ['telefon'],
        message: 'SMS daveti için telefon gerekli.',
      });
    }
    if (v.kanal === 'eposta' && !v.eposta) {
      ctx.addIssue({
        code: 'custom',
        path: ['eposta'],
        message: 'E-posta daveti için eposta gerekli.',
      });
    }
    if (v.max_kullanim !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['max_kullanim'],
        message: 'Davet bir telefona ya da e-postaya bağlıdır; yalnız tek kullanımlık olabilir.',
      });
    }
    if (v.rol !== 'ogrenci' && (v.grup_id !== undefined || v.kademe_id !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['rol'],
        message: 'Grup ve kademe yalnızca öğrenci davetinde verilebilir.',
      });
    }
  },
);

// --- Toplu davet ---------------------------------------------------------------------------

export const DAVET_TOPLU_AZAMI = 100;

/**
 * Toplu davet satiri: yalniz tur denetlenir. Telefon/e-posta gecerliligi ve kanal-rol tutarliligi
 * satir bazinda denetlenir (hatali satir tum istegi dusurmez).
 */
export const DavetTopluSatirSema = DavetOlusturTemelSema.extend({
  telefon: z.string().max(40).optional().describe('Telefon ya da e-posta (en az biri) zorunlu.'),
  eposta: z.string().max(320).optional().describe('Telefon ya da e-posta (en az biri) zorunlu.'),
});
export const DavetTopluGirdiSema = z.object({
  davetler: z
    .array(DavetTopluSatirSema)
    .min(1)
    .max(DAVET_TOPLU_AZAMI)
    .describe('En çok 100 satır; her satır tekil davetle aynı kurallara tabidir.'),
});
export const DavetTopluSatirSonucuSema = z.object({
  sira: z.number().int().min(0).describe('Girdideki satır sırası (0 tabanlı).'),
  durum: z.enum(['basarili', 'hata']),
  davet: DavetSema.nullable(),
  belirtec: z.string().nullable().describe('Yalnız başarılı satırda ve yalnız bu yanıtta döner.'),
  gonderim: z.enum(['gonderildi', 'basarisiz', 'yok']).nullable(),
  hata_kodu: z.string().nullable().describe('Alan hata kodu, örn. `gecersiz_telefon`, `izin_yok`.'),
  hata_mesaji: z.string().nullable(),
});
export const DavetTopluYanitSema = z.object({
  sonuclar: z.array(DavetTopluSatirSonucuSema),
  basarili_sayisi: z.number().int(),
  hata_sayisi: z.number().int(),
});

export const DavetOlusturYanitSema = z.object({
  davet: DavetSema,
  belirtec: z
    .string()
    .describe('Düz davet belirteci. YALNIZ bu yanıtta (ve yeniden göndermede) döner; saklanmaz.'),
  gonderim: z.enum(['gonderildi', 'basarisiz', 'yok']),
});

export const DavetListeSorguSema = z.object({
  durum: DavetDurumSema.optional(),
  grup_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  imlec: z.uuid().optional().describe('Önceki sayfanın `sonraki_imlec` değeri.'),
});
export const DavetListeYanitSema = z.object({
  davetler: z.array(DavetSema),
  kapsam: KapsamSema,
  sonraki_imlec: z.uuid().nullable(),
});

export const DavetKabulGirdiSema = z.object({
  belirtec: z.string().trim().min(20).max(200),
});
export const DavetKabulYanitSema = z.object({
  davet_id: z.uuid(),
  kurum_id: z.uuid(),
  uyelik_id: z.uuid(),
  rol: RolSema,
  grup_id: z.uuid().nullable(),
  grup_uyesi_id: z.uuid().nullable(),
});

/**
 * Davet onizleme (kabulden once): hangi kuruma ve hangi rolle davet edildigi. Oturum gerekir; belirtec
 * sahibi olmak yeterlidir. Kisisel veri donmez: `hedef_ad` yalniz davetin telefonuyla ya da e-postasiyla giris yapmis
 * kullaniciya (kabul edebilecek kisiye) doner, baskasi icin `null`.
 */
export const DavetOnizleGirdiSema = DavetKabulGirdiSema;
export const DavetOnizleYanitSema = z.object({
  kurum_ad: z.string(),
  rol: RolSema,
  hedef_ad: z.string().nullable(),
});

export type GrupTipi = z.infer<typeof GrupSema>;
export type DavetTipi = z.infer<typeof DavetSema>;
export type AtamaTipi = z.infer<typeof AtamaSema>;
