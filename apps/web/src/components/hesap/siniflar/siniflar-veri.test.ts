import type { AtamaTipi, GrupTipi } from '@kopru/contracts';
import { describe, expect, it } from 'vitest';

import {
  atamaEtiketi,
  atamalariGrupla,
  kademeyeGoreGrupla,
  siniflariSuz,
  type KademeOgesi,
} from './siniflar-veri';

let sayac = 0;
const uid = () => `00000000-0000-4000-8000-${String(++sayac).padStart(12, '0')}`;

function grup(ek: Partial<GrupTipi> & Pick<GrupTipi, 'ad'>): GrupTipi {
  return {
    id: uid(),
    tur: 'sinif',
    sube_id: null,
    kademe_id: null,
    kapasite: null,
    renk: null,
    durum: 'aktif',
    arsivlendi_at: null,
    uye_sayisi: 0,
    surum: 1,
    created_at: '2026-12-01T09:00:00Z',
    ...ek,
  };
}

const K6: KademeOgesi = { id: uid(), ad: '6. Sınıf', sira: 60 };
const K5: KademeOgesi = { id: uid(), ad: '5. Sınıf', sira: 50 };
const K7: KademeOgesi = { id: uid(), ad: '7. Sınıf', sira: 70 };

describe('siniflariSuz', () => {
  const liste = [
    grup({ ad: 'Çalışma grubu', tur: 'grup' }),
    grup({ ad: '6-B', kademe_id: K6.id }),
    grup({ ad: 'Etüt', tur: 'etut' }),
    grup({ ad: '6-A', kademe_id: K6.id }),
    grup({ ad: 'Eski 5-A', kademe_id: K5.id, durum: 'arsiv' }),
    grup({ ad: 'Birebir', tur: 'birebir' }),
  ];

  it('yalniz sinif turunu tutar ve ada gore siralar', () => {
    const sonuc = siniflariSuz(liste, { arsivGoster: false });
    expect(sonuc.map((g) => g.ad)).toEqual(['6-A', '6-B']);
  });

  it('arsiv anahtari kapaliyken arsivdekileri gizler, acikken gosterir', () => {
    expect(siniflariSuz(liste, { arsivGoster: false }).map((g) => g.ad)).not.toContain('Eski 5-A');
    expect(siniflariSuz(liste, { arsivGoster: true }).map((g) => g.ad)).toEqual([
      '6-A',
      '6-B',
      'Eski 5-A',
    ]);
  });

  it('kademe suzgeci yalniz o kademeyi birakir', () => {
    const sonuc = siniflariSuz(liste, { arsivGoster: true, kademeId: K5.id });
    expect(sonuc.map((g) => g.ad)).toEqual(['Eski 5-A']);
  });

  it('sinif olmayan gruplarla bos kalirsa bos dizi doner', () => {
    expect(siniflariSuz([grup({ ad: 'G', tur: 'grup' })], { arsivGoster: true })).toEqual([]);
  });
});

describe('kademeyeGoreGrupla', () => {
  it('kademeleri sira degerine gore dizer, bos kademeleri atlar, kademesizleri sona koyar', () => {
    const siniflar = [
      grup({ ad: '7-A', kademe_id: K7.id }),
      grup({ ad: 'Serbest sınıf' }),
      grup({ ad: '5-A', kademe_id: K5.id }),
      grup({ ad: '5-B', kademe_id: K5.id }),
    ];
    const sonuc = kademeyeGoreGrupla(siniflar, [K7, K6, K5]);
    expect(sonuc.map((g) => g.kademe?.ad ?? null)).toEqual(['5. Sınıf', '7. Sınıf', null]);
    expect(sonuc[0]?.siniflar.map((s) => s.ad)).toEqual(['5-A', '5-B']);
    expect(sonuc[2]?.siniflar.map((s) => s.ad)).toEqual(['Serbest sınıf']);
  });

  it('listede olmayan kademe kimligi kademesiz sayilir', () => {
    const sonuc = kademeyeGoreGrupla([grup({ ad: 'X', kademe_id: uid() })], [K5]);
    expect(sonuc).toHaveLength(1);
    expect(sonuc[0]?.kademe).toBeNull();
  });

  it('sinif yoksa grup da yoktur', () => {
    expect(kademeyeGoreGrupla([], [K5, K6])).toEqual([]);
  });
});

describe('atamalar', () => {
  const sinifId = uid();
  const atama = (ek: Partial<AtamaTipi>): AtamaTipi => ({
    id: uid(),
    grup_id: sinifId,
    ogretmen_id: uid(),
    ogretmen_ad: 'Burcu Tekin',
    brans_kodu: 'matematik',
    baslangic_tarihi: '2026-09-01',
    bitis_tarihi: null,
    ana_ogretmen: false,
    ...ek,
  });

  it('sinifa gore gruplar, biten atamalari atar, ogretmen adina gore siralar', () => {
    const baska = uid();
    const harita = atamalariGrupla([
      atama({ ogretmen_ad: 'Zeynep Kaya', brans_kodu: 'fen_bilimleri' }),
      atama({ ogretmen_ad: 'Ayşe Hoca' }),
      atama({ bitis_tarihi: '2026-10-01' }),
      atama({ grup_id: baska }),
    ]);
    expect(harita.get(sinifId)?.map((a) => a.ogretmen_ad)).toEqual(['Ayşe Hoca', 'Zeynep Kaya']);
    expect(harita.get(baska)).toHaveLength(1);
  });

  it('etiket brans ve ogretmeni birlestirir; ad yoksa yedek metin kullanilir', () => {
    expect(atamaEtiketi(atama({}), 'Adsız')).toBe('Matematik · Burcu Tekin');
    expect(atamaEtiketi(atama({ ogretmen_ad: null }), 'Adsız')).toBe('Matematik · Adsız');
  });
});
