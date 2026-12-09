/**
 * Belge (sayfa) dortgeni icin saf geometri (birim testli). Koordinatlar goruntu genislik/yuksekligine
 * gore 0..1, orijin sol ust. Kose sirasi her zaman: sol ust, sag ust, sag alt, sol alt.
 */
import type { KirpmaAlani } from './geometri';

export interface Nokta {
  x: number;
  y: number;
}

export type Dortgen = readonly [Nokta, Nokta, Nokta, Nokta];

/** Duzenleme sirasinda dortgenin kaplayabilecegi en az alan (goruntu alaninin orani). */
export const DORTGEN_EN_AZ_ALAN = 0.05;
/** Algilanan dortgen bu orandan kucukse guvenilmez sayilir ve elle kirpmaya dusulur. */
export const ALGILAMA_EN_AZ_ALAN = 0.1;
/**
 * Dortgen neredeyse tum kareyi kapliyorsa (Vision belgesiz sahnede kareyi geri verebilir) gercek bir
 * sayfa algilanmamis sayilir: kirpilacak/duzeltilecek bir sey yok, elle kirpmaya dusulur.
 */
export const ALGILAMA_EN_FAZLA_ALAN = 0.97;

/** Dizideki `i`. noktayi verir (indeks disinda orijin; dortgenlerde indeks hep 0..3). */
export function nokta(d: readonly Nokta[], i: number): Nokta {
  return d[i] ?? { x: 0, y: 0 };
}

const sinir = (v: number) => Math.max(0, Math.min(1, v));

export function noktayiSinirla(p: Nokta): Nokta {
  return { x: sinir(p.x), y: sinir(p.y) };
}

/**
 * Dort noktayi sol ust, sag ust, sag alt, sol alt sirasina dizer (toplam/fark yontemi: sol ust en kucuk
 * x+y, sag alt en buyuk x+y, sag ust en buyuk x-y, sol alt en kucuk x-y). Nokta sayisi 4 degilse ya da
 * koseler birbirine karisirsa (cakisan secimler) `null` doner.
 */
export function koseleriSirala(noktalar: readonly Nokta[]): Dortgen | null {
  if (noktalar.length !== 4) return null;
  if (noktalar.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const sec = (olcut: (p: Nokta) => number, enBuyuk: boolean) => {
    let en = 0;
    noktalar.forEach((p, i) => {
      const a = olcut(p);
      const b = olcut(nokta(noktalar, en));
      if (enBuyuk ? a > b : a < b) en = i;
    });
    return en;
  };
  const sirali = [
    sec((p) => p.x + p.y, false),
    sec((p) => p.x - p.y, true),
    sec((p) => p.x + p.y, true),
    sec((p) => p.x - p.y, false),
  ];
  if (new Set(sirali).size !== 4) return null;
  const [i0 = 0, i1 = 0, i2 = 0, i3 = 0] = sirali;
  return [nokta(noktalar, i0), nokta(noktalar, i1), nokta(noktalar, i2), nokta(noktalar, i3)];
}

/** Dortgenin alani (ayakkabi bagi formulu; 0..1 birim karesine gore). */
export function dortgenAlani(d: Dortgen): number {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = nokta(d, i);
    const b = nokta(d, (i + 1) % 4);
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

/** Dort kosenin hepsi ayni yone donuyorsa (ve dejenere degilse) dortgen konvekstir. */
export function konveksMi(d: Dortgen): boolean {
  let isaret = 0;
  for (let i = 0; i < 4; i++) {
    const a = nokta(d, i);
    const b = nokta(d, (i + 1) % 4);
    const c = nokta(d, (i + 2) % 4);
    const capraz = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(capraz) < 1e-9) return false;
    const yon = capraz > 0 ? 1 : -1;
    if (isaret === 0) isaret = yon;
    else if (isaret !== yon) return false;
  }
  return true;
}

/** Sinirlar icinde, konveks ve yeterince buyuk dortgen. */
export function dortgenGecerli(d: Dortgen, enAz: number = DORTGEN_EN_AZ_ALAN): boolean {
  const icinde = d.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1);
  return icinde && konveksMi(d) && dortgenAlani(d) >= enAz;
}

/**
 * Yerel modulden gelen ham sonucu (`{ koseler: [[x,y] x4], guven }`) dogrular: bicim, sinirlama,
 * siralama, konvekslik ve en az alan. Gecersizse `null` (JS elle kirpmaya duser).
 */
export function algilamaSonucunuIsle(ham: unknown): Dortgen | null {
  if (typeof ham !== 'object' || ham === null) return null;
  const koseler = (ham as { koseler?: unknown }).koseler;
  if (!Array.isArray(koseler) || koseler.length !== 4) return null;
  const noktalar: Nokta[] = [];
  for (const k of koseler as unknown[]) {
    if (!Array.isArray(k) || k.length !== 2) return null;
    const [x, y] = k as unknown[];
    if (typeof x !== 'number' || typeof y !== 'number') return null;
    noktalar.push(noktayiSinirla({ x, y }));
  }
  const sirali = koseleriSirala(noktalar);
  if (!sirali || !dortgenGecerli(sirali, ALGILAMA_EN_AZ_ALAN)) return null;
  if (dortgenAlani(sirali) > ALGILAMA_EN_FAZLA_ALAN) return null;
  return sirali;
}

/**
 * `indeks` numarali kosesini hedefe tasir (0..1'e sinirlanir). Sonuc gecersiz olursa (kose digerinin
 * uzerinden asar, dortgen cok kuculur) hareket reddedilir ve eski dortgen doner.
 */
export function dortgenKoseTasi(d: Dortgen, indeks: number, hedef: Nokta): Dortgen {
  if (indeks < 0 || indeks > 3) return d;
  const yeni = d.map((p, i) => (i === indeks ? noktayiSinirla(hedef) : p)) as unknown as Dortgen;
  return dortgenGecerli(yeni) ? yeni : d;
}

/** Goruntu saat yonunde 90 derecenin katlari kadar dondurulunce dortgenin yeni koseleri. */
export function dortgenDondur(d: Dortgen, derece: number): Dortgen {
  const adim = ((Math.round(derece / 90) % 4) + 4) % 4;
  let noktalar: Nokta[] = [...d];
  for (let i = 0; i < adim; i++) {
    noktalar = noktalar.map((p) => ({ x: 1 - p.y, y: p.x }));
  }
  return koseleriSirala(noktalar) ?? d;
}

/** Dortgeni kapsayan en kucuk eksen hizali dikdortgen (elle kirpmaya gecis ve geri dusus). */
export function dortgenSinirKutusu(d: Dortgen): KirpmaAlani {
  const xs = d.map((p) => p.x);
  const ys = d.map((p) => p.y);
  const x = sinir(Math.min(...xs));
  const y = sinir(Math.min(...ys));
  return {
    x,
    y,
    g: Math.max(0, sinir(Math.max(...xs)) - x),
    y2: Math.max(0, sinir(Math.max(...ys)) - y),
  };
}

/** Iki nokta arasi uzaklik (piksel birimli noktalar icin). */
export function uzaklik(a: Nokta, b: Nokta): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
