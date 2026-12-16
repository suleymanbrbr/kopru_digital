import type { AtamaTipi, GrupTipi } from '@kopru/contracts';

import { bransAdi } from '@/lib/bransler';
import { trKarsilastir, trSirala } from '@/lib/sirala';

export interface KademeOgesi {
  id: string;
  ad: string;
  sira: number;
}

export interface SinifGrubu<G extends GrupTipi = GrupTipi> {
  /** `null`: kademesi olmayan (ya da listede bulunmayan kademeli) siniflar. */
  kademe: KademeOgesi | null;
  siniflar: G[];
}

/**
 * Yalniz `tur === 'sinif'` gruplari tutar (api zaten `tur` suzgeci uygular; burada savunma amacli
 * ikinci kez suzulur). Arsivdekiler `arsivGoster` kapaliyken gizlenir. Adina gore Turkce siralanir.
 */
export function siniflariSuz<G extends GrupTipi>(
  gruplar: readonly G[],
  { arsivGoster, kademeId }: { arsivGoster: boolean; kademeId?: string },
): G[] {
  const suzulen = gruplar.filter(
    (g) =>
      g.tur === 'sinif' &&
      (arsivGoster || g.durum === 'aktif') &&
      (!kademeId || g.kademe_id === kademeId),
  );
  return trSirala(suzulen, (g) => g.ad);
}

/**
 * Siniflari kademeye gore gruplar: kademeler `sira`ya gore, sinifsiz kademeler atlanir,
 * kademesiz siniflar en sonda tek `null` grupta toplanir.
 */
export function kademeyeGoreGrupla<G extends GrupTipi>(
  siniflar: readonly G[],
  kademeler: readonly KademeOgesi[],
): SinifGrubu<G>[] {
  const kademeSirali = [...kademeler].sort((a, b) => a.sira - b.sira || trKarsilastir(a.ad, b.ad));
  const bilinen = new Set(kademeSirali.map((k) => k.id));
  const sonuc: SinifGrubu<G>[] = [];
  for (const kademe of kademeSirali) {
    const icindekiler = siniflar.filter((s) => s.kademe_id === kademe.id);
    if (icindekiler.length > 0) sonuc.push({ kademe, siniflar: icindekiler });
  }
  const kademesiz = siniflar.filter((s) => s.kademe_id === null || !bilinen.has(s.kademe_id));
  if (kademesiz.length > 0) sonuc.push({ kademe: null, siniflar: kademesiz });
  return sonuc;
}

/** Atamalari `grup_id` ile gruplar; her sinifin atamalari ogretmen adina gore siralidir. */
export function atamalariGrupla(atamalar: readonly AtamaTipi[]): Map<string, AtamaTipi[]> {
  const harita = new Map<string, AtamaTipi[]>();
  for (const a of atamalar) {
    if (a.bitis_tarihi !== null) continue;
    const liste = harita.get(a.grup_id) ?? [];
    liste.push(a);
    harita.set(a.grup_id, liste);
  }
  for (const [anahtar, liste] of harita) {
    harita.set(
      anahtar,
      trSirala(liste, (a) => a.ogretmen_ad),
    );
  }
  return harita;
}

/** "Matematik · Burcu Tekin" biciminde atama etiketi; ad yoksa `adsiz` kullanilir. */
export function atamaEtiketi(a: AtamaTipi, adsiz: string): string {
  return `${bransAdi(a.brans_kodu)} · ${a.ogretmen_ad ?? adsiz}`;
}
