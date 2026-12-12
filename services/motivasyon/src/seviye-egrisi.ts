/**
 * Seviye egrisi (docs/schema/motivasyon.md "Seviye egrisi"). Migration'daki `motivasyon.seviyeler` degerleri bu
 * fonksiyonla uretilmistir (`seviye-egrisi.test.ts` tabloyu bu fonksiyonla karsilastirir); canlida degerler
 * tabloda degistirilebilir, bu dosya tohumun ve hedef denetiminin kaynagidir.
 *
 * Hedefler (ozellik sartnamesi "XP ve seviye"): ilk gun seviye 3, ilk hafta seviye 5 (ilk evrim), duzenli
 * calisanda ~2 ayda seviye 12, ~4,5 ayda seviye 25, bir yilda seviye 40.
 *
 * Egri SEVIYE BASI MALIYETLE tanimlanir ve maliyet KESIN ARTAN'dir (hicbir seviye bir oncekinden ucuz degil;
 * onceki parcali egride seviye 12'de maliyet dusuyordu). Sabit gunluk hizda bes hedefin hepsi kesin artan tek
 * bir maliyet dizisine tam oturmaz; secilen biçim:
 *   - 1..4: elle (20, 40, 110, 210): ilk gun seviye 3, ilk hafta seviye 5;
 *   - 5..24: cok yavas artan duz bant (362 XP'den, seviye basina +2): seviye 25 tam 8.000 XP, seviye 12 ~49. gun;
 *   - 25..39: 430 XP'den seviye basina +68: seviye 40 ~357. gun;
 *   - 40..59: her seviye bir oncekinin %4 fazlasi (efsane sonrasi uzun kuyruk).
 * Seviye 12 hedefi ~60. gunden ~49. gune kayar (artan maliyet kisitinin bedeli; ayrinti docs/schema/motivasyon.md).
 */

export const SEVIYE_SINIRI = 60;

/** Seviye 1..4'ten bir sonrakine gecis maliyetleri (ilk gun ve ilk hafta hedefleri icin elle). */
const ILK_MALIYETLER: readonly number[] = [20, 40, 110, 210];
/** 5..24: ilk maliyet ve seviye basina artis. */
const DUZ_BANT = { ilk: 362, artis: 2 } as const;
/** 25..39 */
const YUKSELIS_BANDI = { ilk: 430, artis: 68 } as const;
/** 40..59: bir onceki maliyetin bu kati. */
const SONRASI_CARPAN = 1.04;

/** `maliyet[n - 1]`: `n`. seviyeden `n+1`'e gecis maliyeti (1 <= n < SEVIYE_SINIRI). */
export function seviyeMaliyetleri(): number[] {
  const m: number[] = [...ILK_MALIYETLER];
  for (let n = 5; n < SEVIYE_SINIRI; n++) {
    if (n <= 24) m.push(DUZ_BANT.ilk + DUZ_BANT.artis * (n - 5));
    else if (n <= 39) m.push(YUKSELIS_BANDI.ilk + YUKSELIS_BANDI.artis * (n - 25));
    else m.push(Math.floor((m[n - 2] ?? 0) * SONRASI_CARPAN));
  }
  return m;
}

export interface SeviyeSatiri {
  seviye: number;
  gereken_toplam_xp: number;
}

export function seviyeEgrisi(): SeviyeSatiri[] {
  const maliyet = seviyeMaliyetleri();
  const egri: SeviyeSatiri[] = [{ seviye: 1, gereken_toplam_xp: 0 }];
  for (let n = 2; n <= SEVIYE_SINIRI; n++) {
    egri.push({
      seviye: n,
      gereken_toplam_xp: (egri[n - 2]?.gereken_toplam_xp ?? 0) + (maliyet[n - 2] ?? 0),
    });
  }
  return egri;
}

/** Toplam XP'nin ulastirdigi en yuksek seviye. */
export function seviyeHesapla(egri: readonly SeviyeSatiri[], toplamXp: number): number {
  let seviye = 1;
  for (const s of egri) if (s.gereken_toplam_xp <= toplamXp) seviye = s.seviye;
  return seviye;
}
