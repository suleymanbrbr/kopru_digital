import { readFileSync } from 'node:fs';

import { KATALOG_KODLARI, type KatalogKodu, type KonuSeviye } from '@kopru/contracts';
import { z } from 'zod';

/**
 * Mufredat katalog dosyalari (`services/api/mufredat/<katalog>.json`): insan tarafindan gozden gecirilen
 * kaynak veri. Yukleme betigi (`sistem/mufredat-yukle.ts`) bundan TASLAK katalog surumu uretir; yayin
 * platform editorunden (admin) yapilir. Dosya bicimi: katalog > brans > unite > konu > alt konu; `sira`
 * dosyadaki siradan turetilir. Kazanim kodu emin degilse bos birakilir (uydurma kod yazilmaz).
 */

const ad = z.string().trim().min(1).max(200);
const kazanim = z.string().trim().min(1).max(50).optional();

const AltKonuSema = z.object({ ad, kazanim_kodu: kazanim }).strict();
const KonuSema = z
  .object({ ad, kazanim_kodu: kazanim, alt_konular: z.array(AltKonuSema).min(1).optional() })
  .strict();
const UniteSema = z
  .object({ ad, kazanim_kodu: kazanim, konular: z.array(KonuSema).min(1).optional() })
  .strict();
const BransSema = z
  .object({
    brans_kodu: z
      .string()
      .regex(/^[a-z_]+$/)
      .max(50),
    sinif_seviyesi: z.number().int().min(5).max(12).optional(),
    uniteler: z.array(UniteSema).min(1),
  })
  .strict();

export const MufredatDosyasiSema = z
  .object({
    katalog_kodu: z.enum(KATALOG_KODLARI),
    surum_adi: z.string().trim().min(1).max(200),
    aciklama: z.string().trim().min(1).max(2000).optional(),
    branslar: z.array(BransSema).min(1),
  })
  .strict();
export type MufredatDosyasi = z.infer<typeof MufredatDosyasiSema>;

/** Dosyanin duz (agac olmayan) hali: ust kimligi yerine ust anahtari. */
export interface DuzKonu {
  /** `brans/unite/konu/alt` yolu (kucuk harf, bosluklari tek): taslakta var olani eslemek icin. */
  anahtar: string;
  ust_anahtar: string | null;
  brans_kodu: string;
  seviye: KonuSeviye;
  ad: string;
  kazanim_kodu: string | null;
  /** Kardesler arasinda 10, 20, 30... (araya ekleme payi birakir). */
  sira: number;
  sinif_seviyesi: number | null;
}

/**
 * Kok anahtar: ayni branş farkli sinif seviyelerinde ayri bolum olabilir (okul katalogu: 5-12. sinif), bu yuzden
 * sinif seviyesi anahtara girer. Sinifsiz bolum (TYT/AYT/YDT soru turleri) yalniz brans kodudur.
 */
export const bransAnahtari = (brans: string, sinif: number | null): string =>
  sinif === null ? brans : `${brans}@${String(sinif)}`;

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');

export function mufredatDosyasiOku(yol: string | URL): MufredatDosyasi {
  const ham: unknown = JSON.parse(readFileSync(yol, 'utf8'));
  return MufredatDosyasiSema.parse(ham);
}

/** Dosyayi on-sirali (ust, alt) duz listeye cevirir. */
export function duzlestir(d: MufredatDosyasi): DuzKonu[] {
  const cikti: DuzKonu[] = [];
  for (const b of d.branslar) {
    const sinif = b.sinif_seviyesi ?? null;
    const ekle = (
      seviye: KonuSeviye,
      n: { ad: string; kazanim_kodu?: string | undefined },
      ustAnahtar: string | null,
      sira: number,
    ) => {
      const anahtar = `${ustAnahtar ?? bransAnahtari(b.brans_kodu, sinif)}/${normalize(n.ad)}`;
      cikti.push({
        anahtar,
        ust_anahtar: ustAnahtar,
        brans_kodu: b.brans_kodu,
        seviye,
        ad: n.ad.trim(),
        kazanim_kodu: n.kazanim_kodu ?? null,
        sira: sira * 10,
        sinif_seviyesi: sinif,
      });
      return anahtar;
    };
    b.uniteler.forEach((u, i) => {
      const ua = ekle('unite', u, null, i + 1);
      (u.konular ?? []).forEach((k, j) => {
        const ka = ekle('konu', k, ua, j + 1);
        (k.alt_konular ?? []).forEach((a, m) => ekle('alt_konu', a, ka, m + 1));
      });
    });
  }
  return cikti;
}

/**
 * Anlamsal denetim (sema disindaki kurallar). Hata mesajlari listesi doner; bos liste = gecerli.
 * `gecerliBranslar` verilirse brans kodlari ona karsi denetlenir (`ortak.bransler`).
 */
export function mufredatDosyasiDenetle(
  d: MufredatDosyasi,
  gecerliBranslar?: ReadonlySet<string>,
): string[] {
  const hatalar: string[] = [];
  const bransKodlari = new Set<string>();
  for (const b of d.branslar) {
    const bolum = bransAnahtari(b.brans_kodu, b.sinif_seviyesi ?? null);
    if (bransKodlari.has(bolum)) hatalar.push(`Branş (ve sınıf) iki kez geçiyor: ${bolum}`);
    bransKodlari.add(bolum);
    if (gecerliBranslar && !gecerliBranslar.has(b.brans_kodu)) {
      hatalar.push(`Branş kodu ortak.bransler'de yok: ${b.brans_kodu}`);
    }
  }
  const gorulen = new Set<string>();
  const kazanimlar = new Set<string>();
  for (const k of duzlestir(d)) {
    if (gorulen.has(k.anahtar)) hatalar.push(`Aynı üst altında aynı ad iki kez: ${k.anahtar}`);
    gorulen.add(k.anahtar);
    if (k.kazanim_kodu) {
      const a = `${k.brans_kodu}@${String(k.sinif_seviyesi ?? '')}:${k.kazanim_kodu}`;
      if (kazanimlar.has(a)) hatalar.push(`Kazanım kodu tekrar ediyor: ${a}`);
      kazanimlar.add(a);
    }
  }
  return hatalar;
}

export const MUFREDAT_KATALOGLARI: readonly KatalogKodu[] = ['lgs', 'tyt', 'ayt', 'ydt', 'okul'];

/** `services/api/mufredat/` (src ve dist altindan ayni goreli yol). */
export const MUFREDAT_DIZINI = new URL('../mufredat/', import.meta.url);
export const mufredatDosyaYolu = (katalog: KatalogKodu): URL =>
  new URL(`${katalog}.json`, MUFREDAT_DIZINI);

export { normalize as konuAdiNormallestir };
