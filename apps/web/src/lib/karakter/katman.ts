/** Sunucu karakter turu kodlari. */
export type TurKodu = 'kivilcim' | 'dinamo' | 'sedir';

/** Kozmetik yuvasi (sunucu sozlesmesi: `MOTIVASYON_KOZMETIK_SLOTLARI`). */
export type KozmetikYuvasi = 'sapka' | 'gozluk' | 'aksesuar' | 'arka_plan' | 'cerceve';

/** SVG ifadesi olan ruh halleri (`normal` icin katman yoktur). */
export type IfadeRuhHali = 'mutlu' | 'kutlama' | 'uykulu' | 'odak';

/** assets/karakter/katmanlar.json bicimi (uretici: assets/karakter/uret_katmanlar.py). */
export interface KatmanVerisi {
  surum: number;
  /** `<tur>-<asama>` -> govde SVG parcasi. */
  taban: Record<string, string>;
  /** Tur basina varsayilan sahne yuvarlagi (arka plan kozmetigi yokken). */
  plaka: Record<TurKodu, string>;
  ruhHali: Record<IfadeRuhHali, Record<string, string>>;
  kozmetik: Record<
    string,
    {
      yuva: KozmetikYuvasi;
      /** `arka`: govdenin arkasina (arka plan, cerceve); `on`: govdenin ustune. */
      katman: 'arka' | 'on';
      /** `<tur>-<asama>` ya da tum evreler icin `*`. */
      parca: Record<string, string>;
    }
  >;
  /** Bilinmeyen kozmetik kodu icin yuva bazli yedek cizim (kozmetik adi/kodu degisse de gorunur kalir). */
  yedek: Partial<Record<KozmetikYuvasi, string>>;
}

export interface KusanilanKozmetik {
  slot: string;
  kod: string;
}

export interface BelgeGirdisi {
  tur: TurKodu;
  asama: number;
  kusanilan?: readonly KusanilanKozmetik[];
  ruhHali?: string;
}

const ON_SIRASI: Partial<Record<KozmetikYuvasi, number>> = { aksesuar: 0, gozluk: 1, sapka: 2 };

/** Kodu cizime cevirir; kod katalogda yoksa yuvanin yedek cizimine duser, yuva da bilinmiyorsa `null`. */
function coz(veri: KatmanVerisi, k: KusanilanKozmetik): string | null {
  if (k.kod in veri.kozmetik) return k.kod;
  const yedek = veri.yedek[k.slot as KozmetikYuvasi];
  return yedek && yedek in veri.kozmetik ? yedek : null;
}

/**
 * Karakterin SVG icerigini (`<svg>` ici) alttan uste birlestirir: arka (arka plan/cerceve ya da
 * varsayilan plaka) < govde < ruh hali ifadesi < aksesuar < gozluk < sapka. Ayni yuvada tek kozmetik.
 */
export function karakterIcerigi(veri: KatmanVerisi, g: BelgeGirdisi): string {
  const asama = Math.min(5, Math.max(1, Math.round(Number.isFinite(g.asama) ? g.asama : 1)));
  const anahtar = `${g.tur}-${String(asama)}`;
  const govde = veri.taban[anahtar];
  if (!govde) return '';

  const yuvaya = new Map<string, string>();
  for (const k of g.kusanilan ?? []) {
    const kod = coz(veri, k);
    if (kod) yuvaya.set(veri.kozmetik[kod]?.yuva ?? k.slot, kod);
  }
  // Her kozmetik kendi `<g>`ina sarilir: testler ve ekran okuyucu disi arac icin `data-testid`/`data-kozmetik`.
  // `kod` yalnizca katalogda bulunan (cozulmus) bir anahtardir; sunucu metni dogrudan yazilmaz.
  const parca = (kod: string) => {
    const z = veri.kozmetik[kod];
    const ic = z?.parca[anahtar] ?? z?.parca['*'] ?? '';
    return ic ? `<g data-testid="kusanim-${z?.yuva ?? ''}" data-kozmetik="${kod}">${ic}</g>` : '';
  };
  const kodlar = [...yuvaya.values()];
  const arka = kodlar.filter((c) => veri.kozmetik[c]?.katman === 'arka');
  const onSirasi = (kod: string) => {
    const yuva = veri.kozmetik[kod]?.yuva;
    return yuva === undefined ? 9 : (ON_SIRASI[yuva] ?? 9);
  };
  const on = kodlar
    .filter((c) => veri.kozmetik[c]?.katman === 'on')
    .sort((a, b) => onSirasi(a) - onSirasi(b));
  const sahnesiz = !kodlar.some((c) => veri.kozmetik[c]?.yuva === 'arka_plan');
  const ruh =
    g.ruhHali && g.ruhHali in veri.ruhHali
      ? (veri.ruhHali[g.ruhHali as IfadeRuhHali][anahtar] ?? '')
      : '';

  return [sahnesiz ? veri.plaka[g.tur] : '', ...arka.map(parca), govde, ruh, ...on.map(parca)].join(
    '',
  );
}
