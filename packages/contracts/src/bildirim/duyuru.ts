import { z } from 'zod';

import { EkListesiSema } from '../ogrenme/ek.js';

/**
 * Duyuru kullanici sozlesmesi (docs/schema/bildirim.md "Duyurular"). Alanlar `snake_case`.
 * Yol onegi: `/v1/bildirim/kurumlar/{kurum_id}/duyurular...`.
 *
 * - Yazar/yonetici: `POST /duyurular` (taslak), `PATCH /duyurular/{id}`, `POST .../yayinla`, `POST .../arsivle`,
 *   `DELETE /duyurular/{id}`, `GET /duyurular/yonetim`, `GET .../okuyanlar`.
 * - Alici: `GET /duyurular` (duyurularim), `GET /duyurular/{id}`, `POST .../okundu`.
 * - Yayin oncesi: `POST /duyurular/alici-sayisi` (hedefe gore kac kisiye gidecegi).
 * - Ek dosya: taslakta `ekler` (hazir `duyuru_eki` medya dosyalari, en cok 5). Dosya baytlari `medya`dadir;
 *   okuma adresleri `api`dan alinir (`GET /v1/hesap/kurumlar/{id}/duyurular/{duyuru_id}/ek-adresleri`), api
 *   yetkiyi bildirim'in iç ucundan (`POST /ic/duyuru-ekleri/yetki`) sorar.
 */

export const DUYURU_BASLIK_EN_FAZLA = 200;
export const DUYURU_GOVDE_EN_FAZLA = 4000;
export const DUYURU_LISTE_VARSAYILAN = 50;
export const DUYURU_LISTE_EN_FAZLA = 100;
/** Duyuru basina en cok ek sayisi. */
export const DUYURU_EK_EN_FAZLA = 5;
export const DUYURU_EK_AD_EN_FAZLA = 120;

const zaman = z.iso.datetime({ offset: true });

export const DUYURU_HEDEF_TURLERI = ['grup', 'kademe', 'kurum'] as const;
export const DuyuruHedefTuruSema = z.enum(DUYURU_HEDEF_TURLERI);
export type DuyuruHedefTuru = z.infer<typeof DuyuruHedefTuruSema>;

/** Faz 1: alici roller yalniz ogrenci ve ogretmen (veli arayuzu yok). */
export const DUYURU_ALICI_ROLLERI = ['ogrenci', 'ogretmen'] as const;
export const DuyuruAliciRolSema = z.enum(DUYURU_ALICI_ROLLERI);
export type DuyuruAliciRol = z.infer<typeof DuyuruAliciRolSema>;

export const DUYURU_DURUMLARI = ['taslak', 'yayinda', 'arsiv'] as const;
export const DuyuruDurumSema = z.enum(DUYURU_DURUMLARI);
export type DuyuruDurum = z.infer<typeof DuyuruDurumSema>;

export const duyuruKurumYolParamSema = z.object({ kurum_id: z.uuid() });
export const duyuruYolParamSema = z.object({ kurum_id: z.uuid(), duyuru_id: z.uuid() });

const baslik = z.string().trim().min(1).max(DUYURU_BASLIK_EN_FAZLA);
const govde = z.string().trim().min(1).max(DUYURU_GOVDE_EN_FAZLA);
const roller = z
  .array(DuyuruAliciRolSema)
  .min(1)
  .max(DUYURU_ALICI_ROLLERI.length)
  .refine((r) => new Set(r).size === r.length, 'Roller yinelenemez');

/** Taslaga eklenen dosya: medya kimligi + gorunen ad (dosya adi medyada tutulmaz; olaylara girmez). */
export const DuyuruEkGirdiSema = z.object({
  medya_dosya_id: z.uuid(),
  ad: z.string().trim().min(1).max(DUYURU_EK_AD_EN_FAZLA),
});
export type DuyuruEkGirdi = z.infer<typeof DuyuruEkGirdiSema>;

const ekGirdileri = z
  .array(DuyuruEkGirdiSema)
  .max(DUYURU_EK_EN_FAZLA)
  .refine((e) => new Set(e.map((x) => x.medya_dosya_id)).size === e.length, 'Dosyalar yinelenemez')
  .describe('Hazır `duyuru_eki` dosyaları (çağıranın kendi yüklemeleri), sıralı. Yalnız taslakta.');

/** Yazar/yonetici gorunumundeki ek (adres yok; adresler api'den alinir). */
export const DuyuruEkSema = z.object({
  medya_dosya_id: z.uuid(),
  sira: z.number().int().min(0),
  ad: z.string(),
  mime_tipi: z.string(),
  boyut_bayt: z.number().int().min(0),
});
export type DuyuruEk = z.infer<typeof DuyuruEkSema>;

/** Birincil grup (`hedef_id`) dışında aynı duyurunun gideceği ek gruplar (yalnız `grup` hedefi). */
export const DUYURU_EK_GRUP_EN_FAZLA = 19;
const ekGruplar = z
  .array(z.uuid())
  .max(DUYURU_EK_GRUP_EN_FAZLA)
  .refine((g) => new Set(g).size === g.length, 'Gruplar yinelenemez')
  .describe(
    'Ek hedef gruplar; yalnız `hedef_turu=grup` ile. Öğretmen yalnız etkin ataması olan gruplara yazar. `hedef_id` ile yinelenemez.',
  );

export const DuyuruOlusturSema = z
  .object({
    baslik,
    govde,
    hedef_turu: DuyuruHedefTuruSema,
    /** `grup` ve `kademe` icin zorunlu; `kurum` icin verilmezse kurum kimligi, verilirse ona esit olmali. */
    hedef_id: z.uuid().optional(),
    ek_grup_idleri: ekGruplar.default([]),
    hedef_roller: roller.default(['ogrenci']),
    sabit: z.boolean().default(false),
    bitis_at: zaman.nullable().optional(),
    /** `false`: yalniz kutu bildirimi (push yok). */
    push_gonderildi: z.boolean().default(true),
    ekler: ekGirdileri.default([]),
  })
  .refine((v) => v.hedef_turu === 'kurum' || v.hedef_id !== undefined, {
    message: 'hedef_id grup ve kademe hedeflerinde zorunlu',
    path: ['hedef_id'],
  })
  .refine((v) => v.ek_grup_idleri.length === 0 || v.hedef_turu === 'grup', {
    message: 'ek_grup_idleri yalnız grup hedefinde verilebilir',
    path: ['ek_grup_idleri'],
  })
  .refine((v) => v.hedef_id === undefined || !v.ek_grup_idleri.includes(v.hedef_id), {
    message: 'ek_grup_idleri hedef_id içermemeli',
    path: ['ek_grup_idleri'],
  });
export type DuyuruOlustur = z.input<typeof DuyuruOlusturSema>;

/** Taslakta tum alanlar; yayindaki duyuruda yalniz `sabit` ve `bitis_at` degisir. */
export const DuyuruGuncelleSema = z
  .object({
    baslik: baslik.optional(),
    govde: govde.optional(),
    hedef_turu: DuyuruHedefTuruSema.optional(),
    hedef_id: z.uuid().optional(),
    ek_grup_idleri: ekGruplar.optional(),
    hedef_roller: roller.optional(),
    sabit: z.boolean().optional(),
    bitis_at: zaman.nullable().optional(),
    push_gonderildi: z.boolean().optional(),
    ekler: ekGirdileri.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'En az bir alan verilmeli' });
export type DuyuruGuncelle = z.infer<typeof DuyuruGuncelleSema>;

/** Yazar/yonetici gorunumu (alici ve okunma sayilari dahil). */
export const DuyuruSema = z.object({
  id: z.uuid(),
  baslik: z.string(),
  govde: z.string(),
  hedef_turu: DuyuruHedefTuruSema,
  hedef_id: z.uuid(),
  ek_grup_idleri: z.array(z.uuid()).describe('Birincil grup dışındaki ek hedef gruplar.'),
  hedef_roller: z.array(DuyuruAliciRolSema),
  yazar_id: z.uuid(),
  durum: DuyuruDurumSema,
  yayin_at: zaman.nullable(),
  bitis_at: zaman.nullable(),
  sabit: z.boolean(),
  push_gonderildi: z.boolean(),
  alici_sayisi: z.number().int().min(0),
  okunan_sayisi: z.number().int().min(0),
  /** `false`: alici kutusu bildirimleri henuz dagitiliyor (buyuk hedefler). */
  dagitim_tamam: z.boolean(),
  ek_sayisi: z.number().int().min(0),
  created_at: zaman,
  updated_at: zaman,
});
export type Duyuru = z.infer<typeof DuyuruSema>;

export const DuyuruYonetimSorguSema = z.object({
  durum: DuyuruDurumSema.optional(),
  limit: z.coerce.number().int().min(1).max(DUYURU_LISTE_EN_FAZLA).optional(),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

export const DuyuruYonetimListesiSema = z.object({
  ogeler: z.array(DuyuruSema),
  toplam: z.number().int().min(0),
});

/** Alici gorunumu: sayac yok. */
export const DuyuruAliciOgesiSema = z.object({
  id: z.uuid(),
  baslik: z.string(),
  govde: z.string(),
  hedef_turu: DuyuruHedefTuruSema,
  hedef_id: z.uuid(),
  yazar_id: z.uuid(),
  sabit: z.boolean(),
  yayin_at: zaman,
  bitis_at: zaman.nullable(),
  okundu_at: zaman.nullable(),
  ek_sayisi: z.number().int().min(0),
});
export type DuyuruAliciOgesi = z.infer<typeof DuyuruAliciOgesiSema>;

export const DuyuruAliciSorguSema = z.object({
  /** `true`: yalniz okunmamislar. */
  okunmamis: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(DUYURU_LISTE_EN_FAZLA).optional(),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

export const DuyuruAliciListesiSema = z.object({
  ogeler: z.array(DuyuruAliciOgesiSema),
  toplam: z.number().int().min(0),
});

/** Tekil gorunum: alici alanlari; yazar/yonetici icin `yonetim` blogu da dolar (alicida `null`). */
export const DuyuruDetaySema = DuyuruAliciOgesiSema.extend({
  /** Taslak duyuruda `null` (yalniz yazar/yonetici gorur). */
  yayin_at: zaman.nullable(),
  yonetim: DuyuruSema.nullable(),
  /** Ekler (sirali, medyada hazir olanlar). Adresler icin `ek-adresleri` (api). */
  ekler: z.array(DuyuruEkSema),
});
export type DuyuruDetay = z.infer<typeof DuyuruDetaySema>;

export const DuyuruOkunduYanitiSema = z.object({
  duyuru_id: z.uuid(),
  okundu_at: zaman,
});

export const DuyuruSilYanitiSema = z.object({ id: z.uuid(), silindi: z.literal(true) });

export const DuyuruOkuyanlarSorguSema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

/** Okuyanlar: yalniz uyelik kimlikleri; adlar istemcide api'den cozulur. */
export const DuyuruOkuyanlarSema = z.object({
  okuyanlar: z.array(z.object({ alici_id: z.uuid(), okundu_at: zaman })),
  okunan_sayisi: z.number().int().min(0),
  alici_sayisi: z.number().int().min(0),
});

/**
 * Yayin oncesi alici sayisi: hedefe ve rollere gore kac kisiye gidecegi (yazar haric). Yetki ve modul
 * denetimi yayindakiyle aynidir; `modul_acik=false` ise yayin 403 `modul_kapali` verir.
 */
export const DuyuruAliciSayisiIstegiSema = z
  .object({
    hedef_turu: DuyuruHedefTuruSema,
    hedef_id: z.uuid().optional(),
    ek_grup_idleri: ekGruplar.default([]),
    hedef_roller: roller.default(['ogrenci']),
  })
  .refine((v) => v.hedef_turu === 'kurum' || v.hedef_id !== undefined, {
    message: 'hedef_id grup ve kademe hedeflerinde zorunlu',
    path: ['hedef_id'],
  })
  .refine((v) => v.ek_grup_idleri.length === 0 || v.hedef_turu === 'grup', {
    message: 'ek_grup_idleri yalnız grup hedefinde verilebilir',
    path: ['ek_grup_idleri'],
  });
export type DuyuruAliciSayisiIstegi = z.input<typeof DuyuruAliciSayisiIstegiSema>;

export const DuyuruAliciSayisiYanitiSema = z.object({
  alici_sayisi: z.number().int().min(0),
  modul_acik: z.boolean(),
});
export type DuyuruAliciSayisiYaniti = z.infer<typeof DuyuruAliciSayisiYanitiSema>;

/**
 * Ic uc (`POST /ic/duyuru-ekleri/yetki`, servis JWT `aud=bildirim`, `scope=duyuru.ek.oku`): `api` ek okuma
 * adresi vermeden once, kullanicinin bu duyuruyu gorup goremeyecegini sorar. Kimlik `api`nin dogruladigi
 * kullanici baglamidir. Gorebiliyorsa ek listesi doner; gormuyorsa 404.
 */
export const DUYURU_EK_OKUMA_SCOPE = 'duyuru.ek.oku';

export const DuyuruEkYetkiIstegiSema = z.object({
  kurum_id: z.uuid(),
  duyuru_id: z.uuid(),
  kullanici_id: z.uuid(),
  uyelik_id: z.uuid(),
  rol: z.string().min(1),
});
export type DuyuruEkYetkiIstegi = z.infer<typeof DuyuruEkYetkiIstegiSema>;

export const DuyuruEkYetkiYanitiSema = z.object({
  ekler: z.array(
    z.object({
      medya_dosya_id: z.uuid(),
      sira: z.number().int().min(0),
      mime_tipi: z.string(),
      boyut_bayt: z.number().int().min(0),
    }),
  ),
});
export type DuyuruEkYetkiYaniti = z.infer<typeof DuyuruEkYetkiYanitiSema>;

/** `api` uzerinden alinan ek listesi (adresli): ogrenme ek listesiyle ayni bicim. */
export const DuyuruEkAdresleriSema = EkListesiSema;
