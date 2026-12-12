import { karakterBelgesi, karakterIcerigi } from './katman';
import { KATMANLAR } from './katmanlar.generated';
import { ASAMALAR, TURLER } from './tipler';

const hepsi = Object.keys(KATMANLAR.kozmetik);

describe('karakter katmanlari', () => {
  it('3 tur x 5 asama govdesi ve plakasi var', () => {
    expect(Object.keys(KATMANLAR.taban)).toHaveLength(15);
    for (const tur of TURLER) {
      expect(KATMANLAR.plaka[tur]).toContain('<circle');
      for (const a of ASAMALAR) expect(KATMANLAR.taban[`${tur}-${String(a)}`]).toBeTruthy();
    }
  });

  it('her kozmetik her tur x asamada (ya da tum asamalarda) bir cizim verir', () => {
    for (const kod of hepsi) {
      const z = KATMANLAR.kozmetik[kod];
      for (const tur of TURLER) {
        for (const a of ASAMALAR) {
          const p = z?.parca[`${tur}-${String(a)}`] ?? z?.parca['*'];
          // Kivilcim yumurtasinin gozu olmadigi icin gozluk katmani bilerek bos.
          if (z?.yuva === 'gozluk' && tur === 'kivilcim' && a === 1) continue;
          expect(p && p.length > 0).toBe(true);
        }
      }
    }
  });

  it('kozmetiksiz karakter varsayilan plakayla cizilir, arka plan plakanin yerini alir', () => {
    const cipl = karakterIcerigi(KATMANLAR, { tur: 'sedir', asama: 3 });
    expect(cipl.startsWith(KATMANLAR.plaka.sedir)).toBe(true);
    const sahneli = karakterIcerigi(KATMANLAR, {
      tur: 'sedir',
      asama: 3,
      kusanilan: [{ slot: 'arka_plan', kod: 'arka_plan_orman' }],
    });
    expect(sahneli).not.toContain(KATMANLAR.plaka.sedir);
    expect(sahneli).toContain('kc-arka_plan_orman');
  });

  it('kozmetik govdenin ustune, ruh hali ifadesi kozmetigin altina yazilir', () => {
    const k = karakterIcerigi(KATMANLAR, {
      tur: 'dinamo',
      asama: 2,
      ruhHali: 'mutlu',
      kusanilan: [
        { slot: 'sapka', kod: 'sapka_kasket' },
        { slot: 'gozluk', kod: 'gozluk_yuvarlak' },
        { slot: 'aksesuar', kod: 'aksesuar_atki' },
      ],
    });
    const govde = KATMANLAR.taban['dinamo-2'] ?? '';
    const ruh = KATMANLAR.ruhHali.mutlu['dinamo-2'] ?? '';
    const sapka = KATMANLAR.kozmetik.sapka_kasket?.parca['dinamo-2'] ?? '';
    const gozluk = KATMANLAR.kozmetik.gozluk_yuvarlak?.parca['dinamo-2'] ?? '';
    const atki = KATMANLAR.kozmetik.aksesuar_atki?.parca['dinamo-2'] ?? '';
    expect(k.indexOf(govde)).toBeLessThan(k.indexOf(ruh));
    expect(k.indexOf(ruh)).toBeLessThan(k.indexOf(atki));
    expect(k.indexOf(atki)).toBeLessThan(k.indexOf(gozluk));
    expect(k.indexOf(gozluk)).toBeLessThan(k.indexOf(sapka));
  });

  it('ayni yuvada tek kozmetik gorunur (sonuncusu)', () => {
    const k = karakterIcerigi(KATMANLAR, {
      tur: 'kivilcim',
      asama: 3,
      kusanilan: [
        { slot: 'sapka', kod: 'sapka_kasket' },
        { slot: 'sapka', kod: 'sapka_tac' },
      ],
    });
    expect(k).toContain(KATMANLAR.kozmetik.sapka_tac?.parca['kivilcim-3'] ?? 'yok');
    expect(k).not.toContain(KATMANLAR.kozmetik.sapka_kasket?.parca['kivilcim-3'] ?? 'yok');
  });

  it('bilinmeyen kod yuvanin yedek cizimine duser; bilinmeyen yuva yok sayilir', () => {
    const yedekli = karakterIcerigi(KATMANLAR, {
      tur: 'kivilcim',
      asama: 4,
      kusanilan: [{ slot: 'sapka', kod: 'sapka_yeni_bir_sey' }],
    });
    expect(yedekli).toContain(KATMANLAR.kozmetik.sapka_kasket?.parca['kivilcim-4'] ?? 'yok');
    const yuvasiz = karakterIcerigi(KATMANLAR, {
      tur: 'kivilcim',
      asama: 4,
      kusanilan: [{ slot: 'bilinmeyen', kod: 'x' }],
    });
    expect(yuvasiz).toBe(karakterIcerigi(KATMANLAR, { tur: 'kivilcim', asama: 4 }));
  });

  it('asama sinirlanir ve belge gecerli bir svg kabugu tasir', () => {
    expect(karakterIcerigi(KATMANLAR, { tur: 'dinamo', asama: 9 })).toBe(
      karakterIcerigi(KATMANLAR, { tur: 'dinamo', asama: 5 }),
    );
    expect(karakterBelgesi(KATMANLAR, { tur: 'sedir', asama: 1 })).toMatch(
      /^<svg [^>]*viewBox="0 0 256 256">.*<\/svg>$/,
    );
  });

  it('ruh hali ifadesi yalniz gozlu katmani degistirir; normal hicbir sey eklemez', () => {
    const n = karakterIcerigi(KATMANLAR, { tur: 'sedir', asama: 3, ruhHali: 'normal' });
    expect(n).toBe(karakterIcerigi(KATMANLAR, { tur: 'sedir', asama: 3 }));
    for (const r of ['mutlu', 'kutlama', 'uykulu', 'odak'] as const) {
      expect(karakterIcerigi(KATMANLAR, { tur: 'sedir', asama: 3, ruhHali: r })).not.toBe(n);
    }
  });
});
