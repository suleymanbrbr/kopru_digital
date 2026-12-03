import type { KvDepo } from '../depo/kv';

/** Vitrinde en cok bu kadar rozet (sartname: "vitrinde secilen 3 rozet"). */
export const VITRIN_ENFAZLA = 3;

export interface VitrinSonucu {
  secim: string[];
  /** Zaten dolu olan vitrine yeni rozet eklenmek istendi. */
  dolu: boolean;
}

/**
 * Rozeti vitrine ekler / cikarir (saf islem; kalicilik sunucudadir: `PUT .../benim/rozet-vitrini`).
 * Dolu iken ekleme reddedilir (`dolu: true`, secim ayni).
 */
export function vitrinSonraki(mevcut: readonly string[], kod: string): VitrinSonucu {
  if (mevcut.includes(kod)) return { secim: mevcut.filter((k) => k !== kod), dolu: false };
  if (mevcut.length >= VITRIN_ENFAZLA) return { secim: [...mevcut], dolu: true };
  return { secim: [...mevcut, kod], dolu: false };
}

const eskiAnahtar = (uyelikId: string) => `kopru.motivasyon.vitrin.${uyelikId}`;

/**
 * Eski surumde vitrin cihazda saklaniyordu. Bu cihazdaki secimi (varsa) okur; sunucuya tasindiktan sonra
 * `yerelVitrinSil` ile silinir. Bozuk/yabanci veri yok sayilir.
 */
export function yerelVitrinOku(depo: KvDepo, uyelikId: string): string[] {
  const ham = depo.getString(eskiAnahtar(uyelikId));
  if (!ham) return [];
  try {
    const v: unknown = JSON.parse(ham);
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is string => typeof x === 'string').slice(0, VITRIN_ENFAZLA);
  } catch {
    return [];
  }
}

export function yerelVitrinSil(depo: KvDepo, uyelikId: string): void {
  depo.remove(eskiAnahtar(uyelikId));
}
