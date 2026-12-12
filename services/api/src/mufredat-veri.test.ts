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

const BEKLENEN_BRANSLAR: Record<string, string[]> = {
  lgs: ['turkce', 'matematik', 'fen_bilimleri', 'inkilap_tarihi', 'din_kulturu', 'ingilizce'],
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
        expect(veri.branslar.map((b) => b.brans_kodu).sort()).toEqual(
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
          const g = `${k.brans_kodu}|${k.ust_anahtar ?? ''}`;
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
  });
});
