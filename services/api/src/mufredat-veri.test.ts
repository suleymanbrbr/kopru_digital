import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  MUFREDAT_KATALOGLARI,
  MufredatDosyasiSema,
  duzlestir,
  mufredatDosyaYolu,
  mufredatDosyasiDenetle,
  mufredatDosyasiOku,
} from './mufredat-veri.js';

/** ortak.bransler tohumu (migration 0001): dosyadaki brans kodlari bunlardan olmali. */
const TOHUM_METNI = readFileSync(new URL('../migrations/0001_temel.sql', import.meta.url), 'utf8');
const BRANS_BLOGU = TOHUM_METNI.slice(TOHUM_METNI.indexOf('insert into ortak.bransler'));
const BRANSLAR = new Set(
  [...BRANS_BLOGU.slice(0, BRANS_BLOGU.indexOf(';')).matchAll(/\('([a-z_]+)',/g)].map(
    (m) => m[1] ?? '',
  ),
);

/** `brans@sinif` bölüm anahtarları (sınıfsız bölüm yalnız branş kodudur). */
const sinifli = (brans: string, siniflar: number[]): string[] =>
  siniflar.map((s) => `${brans}@${String(s)}`);
const bolumAnahtari = (b: { brans_kodu: string; sinif_seviyesi?: number | undefined }): string =>
  b.sinif_seviyesi === undefined ? b.brans_kodu : `${b.brans_kodu}@${String(b.sinif_seviyesi)}`;

const BEKLENEN_BRANSLAR: Record<string, string[]> = {
  /**
   * Okul katalogu, 5-12. sınıf: 2026-2027'de yürürlükteki programlar (5-7 ve 9-11 Maarif; 8 ve 12. sınıf önceki
   * programlar, 8. sınıf LGS kataloğuyla aynı). LGS yalnız 8. sınıfı sorar.
   */
  okul: [
    ...sinifli('turkce', [5, 6, 7, 8]),
    ...sinifli('matematik', [5, 6, 7, 8, 9, 10, 11, 12]),
    ...sinifli('fen_bilimleri', [5, 6, 7, 8]),
    ...sinifli('sosyal_bilgiler', [5, 6, 7]),
    ...sinifli('inkilap_tarihi', [8, 12]),
    ...sinifli('din_kulturu', [5, 6, 7, 8, 9, 10, 11, 12]),
    ...sinifli('ingilizce', [5, 6, 7, 8, 9, 10, 11, 12]),
    ...sinifli('fizik', [9, 10, 11, 12]),
    ...sinifli('kimya', [9, 10, 11, 12]),
    ...sinifli('biyoloji', [9, 10, 11, 12]),
    ...sinifli('edebiyat', [9, 10, 11, 12]),
    ...sinifli('tarih', [9, 10, 11]),
    ...sinifli('cografya', [9, 10, 11, 12]),
    ...sinifli('felsefe', [10, 11]),
  ],
  /** YDT: İngilizce sınıfsız soru türü/dilbilgisi bölümü + 9-12. sınıf tema listeleri; Almanca düzey (A1.1-A2.2) bölümü. */
  ydt: ['ingilizce', ...sinifli('ingilizce', [9, 10, 11, 12]), 'almanca'],
  lgs: ['turkce', 'matematik', 'fen_bilimleri', 'inkilap_tarihi', 'din_kulturu', 'ingilizce'].map(
    (b) => `${b}@8`,
  ),
  tyt: [
    'turkce',
    'matematik',
    'geometri',
    'fizik',
    'kimya',
    'biyoloji',
    'tarih',
    'cografya',
    'felsefe',
    'din_kulturu',
  ],
  ayt: [
    'matematik',
    'geometri',
    'fizik',
    'kimya',
    'biyoloji',
    'edebiyat',
    'tarih',
    'cografya',
    'felsefe',
    'din_kulturu',
  ],
};

describe('mufredat katalog dosyalari (services/api/mufredat)', () => {
  it('branş kodu tohumu okunabiliyor', () => {
    expect(BRANSLAR.has('matematik')).toBe(true);
    expect(BRANSLAR.size).toBeGreaterThanOrEqual(15);
  });

  for (const katalog of MUFREDAT_KATALOGLARI) {
    describe(katalog, () => {
      const veri = mufredatDosyasiOku(mufredatDosyaYolu(katalog));
      const duz = duzlestir(veri);

      it('katalog kodu dosya adıyla aynı ve beklenen branşların hepsi var', () => {
        expect(veri.katalog_kodu).toBe(katalog);
        expect(veri.branslar.map(bolumAnahtari).sort()).toEqual(
          [...(BEKLENEN_BRANSLAR[katalog] ?? [])].sort(),
        );
      });

      it('anlamsal denetim temiz: geçerli branşlar, benzersiz yol ve kazanım kodu', () => {
        expect(mufredatDosyasiDenetle(veri, BRANSLAR)).toEqual([]);
      });

      it('anahtarlar (brans/üst/ad yolu) benzersiz', () => {
        expect(new Set(duz.map((k) => k.anahtar)).size).toBe(duz.length);
      });

      it('sıra kardeşler arasında benzersiz ve artan', () => {
        const grup = new Map<string, number[]>();
        for (const k of duz) {
          const g = k.ust_anahtar ?? `${k.brans_kodu}@${String(k.sinif_seviyesi ?? '')}`;
          grup.set(g, [...(grup.get(g) ?? []), k.sira]);
        }
        for (const [g, siralar] of grup) {
          expect(siralar, g).toEqual([...siralar].sort((a, b) => a - b));
          expect(new Set(siralar).size, g).toBe(siralar.length);
        }
      });

      it('her konu doğru seviyede ve doğru üste bağlı (ünite > konu > alt konu)', () => {
        const kimlikle = new Map(duz.map((k) => [k.anahtar, k]));
        const ustSeviye = { unite: null, konu: 'unite', alt_konu: 'konu' } as const;
        for (const k of duz) {
          if (k.seviye === 'unite') {
            expect(k.ust_anahtar, k.anahtar).toBeNull();
            continue;
          }
          const ust = kimlikle.get(k.ust_anahtar ?? '');
          expect(ust, k.anahtar).toBeDefined();
          expect(ust?.seviye, k.anahtar).toBe(ustSeviye[k.seviye]);
          expect(ust?.brans_kodu, k.anahtar).toBe(k.brans_kodu);
        }
      });

      it('her ünitenin en az bir konusu var; adlar boş değil ve 200 karakteri aşmıyor', () => {
        for (const b of veri.branslar) {
          for (const u of b.uniteler) {
            // Maarif Türkçe ve Türk Dili ve Edebiyatı programları tema bazlıdır, içerik çerçevesi konu listesi vermez.
            if (katalog === 'okul' && ['turkce', 'edebiyat'].includes(b.brans_kodu)) continue;
            // 12. sınıf Coğrafya, İnkılap Tarihi ve İngilizce: yürürlükteki program ünite/öğrenme alanı/tema düzeyinde alındı.
            if (
              katalog === 'okul' &&
              b.sinif_seviyesi === 12 &&
              ['cografya', 'inkilap_tarihi', 'ingilizce'].includes(b.brans_kodu)
            )
              continue;
            // YDT 9-12. sınıf bölümleri yalnız MEB tema listesidir.
            if (katalog === 'ydt' && b.sinif_seviyesi !== undefined) continue;
            expect(u.konular?.length ?? 0, `${b.brans_kodu}/${u.ad}`).toBeGreaterThan(0);
          }
        }
        for (const k of duz) {
          expect(k.ad.length).toBeGreaterThan(0);
          expect(k.ad.length).toBeLessThanOrEqual(200);
          expect(k.ad).toBe(k.ad.trim());
        }
      });

      it('sınıf seviyesi şemaya uygun (5-12); LGS 8. sınıf', () => {
        for (const k of duz) {
          if (k.sinif_seviyesi === null) continue;
          expect(k.sinif_seviyesi).toBeGreaterThanOrEqual(5);
          expect(k.sinif_seviyesi).toBeLessThanOrEqual(12);
          if (katalog === 'lgs') expect(k.sinif_seviyesi).toBe(8);
        }
        // Okul katalogunda her bölümün sınıfı bellidir; 5, 6 ve 7. sınıflar var (LGS'de yok).
        if (katalog === 'okul') {
          expect(duz.every((k) => k.sinif_seviyesi !== null)).toBe(true);
          const siniflar = new Set(duz.map((k) => k.sinif_seviyesi));
          for (const s of [5, 6, 7, 8, 9, 10, 11, 12])
            expect(siniflar.has(s), String(s)).toBe(true);
        }
      });

      it('en az bir ünite/konu var; alt konu varsa konunun altında', () => {
        expect(duz.filter((k) => k.seviye === 'unite').length).toBeGreaterThan(5);
        expect(duz.filter((k) => k.seviye === 'konu').length).toBeGreaterThan(20);
      });
    });
  }

  it('şema bilinmeyen alanı ve boş adı reddeder; denetim yinelenen adı yakalar', () => {
    const iyi = {
      katalog_kodu: 'lgs',
      surum_adi: 'x',
      branslar: [{ brans_kodu: 'matematik', uniteler: [{ ad: 'A', konular: [{ ad: 'B' }] }] }],
    };
    expect(MufredatDosyasiSema.safeParse(iyi).success).toBe(true);
    expect(MufredatDosyasiSema.safeParse({ ...iyi, fazla: 1 }).success).toBe(false);
    const bosAd = { ...iyi, branslar: [{ brans_kodu: 'matematik', uniteler: [{ ad: '  ' }] }] };
    expect(MufredatDosyasiSema.safeParse(bosAd).success).toBe(false);
    const yinelenen = MufredatDosyasiSema.parse({
      ...iyi,
      branslar: [
        {
          brans_kodu: 'matematik',
          uniteler: [{ ad: 'A', konular: [{ ad: 'B' }, { ad: ' b ' }] }, { ad: 'a' }],
        },
      ],
    });
    expect(mufredatDosyasiDenetle(yinelenen)).toHaveLength(2);
    expect(mufredatDosyasiDenetle(iyi as never, new Set(['fizik']))).toHaveLength(1);
    // Aynı branş farklı sınıflarda ayrı bölüm olabilir; aynı (branş, sınıf) iki kez olamaz.
    const bolum = (sinif?: number) => ({
      brans_kodu: 'matematik',
      ...(sinif ? { sinif_seviyesi: sinif } : {}),
      uniteler: [{ ad: 'A', konular: [{ ad: 'B' }] }],
    });
    const farkliSinif = MufredatDosyasiSema.parse({ ...iyi, branslar: [bolum(5), bolum(6)] });
    expect(mufredatDosyasiDenetle(farkliSinif)).toEqual([]);
    expect(new Set(duzlestir(farkliSinif).map((k) => k.anahtar)).size).toBe(4);
    const ayniSinif = MufredatDosyasiSema.parse({ ...iyi, branslar: [bolum(5), bolum(5)] });
    expect(mufredatDosyasiDenetle(ayniSinif).length).toBeGreaterThan(0);
  });
});
