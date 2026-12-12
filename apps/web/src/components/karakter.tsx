'use client';

import { t, type MessageKey } from '@kopru/i18n';
import { useEffect, useMemo, useState } from 'react';

import { karakterIcerigi, type KusanilanKozmetik } from '@/lib/karakter/katman';
import { KATMANLAR } from '@/lib/karakter/katmanlar.generated';
import { KARAKTER_SEVINC_OLAYI } from '@/lib/motivasyon/xp';

export type KarakterTuru = 'kivilcim' | 'dinamo' | 'sedir';
export type KarakterAsamasi = 1 | 2 | 3 | 4 | 5;
/** SVG ifadesi olan ruh halleri (mobildeki `RuhHali` ile ayni adlar). */
export type KarakterRuhHali = 'normal' | 'odak' | 'uykulu' | 'mutlu' | 'kutlama';

export const karakterAdi = (tur: KarakterTuru): string => t(`karakter.${tur}` as MessageKey);

/** Sevinc (ziplama) ve `mutlu` ifadesinin ekranda kalma suresi. */
const SEVINC_MS = 1900;

/**
 * Yol arkadasi: SVG govde + kuşanılan kozmetik katmanlari + ruh hali ifadesi (docs/adr/0011). Katmanlar
 * `assets/karakter`ten uretilir (`pnpm hazirla`). `canli` iken hafif nefes alir ve XP kazanilinca ya da
 * seviye atlayinca ziplar; `prefers-reduced-motion: reduce` iken CSS animasyonlari hic calismaz.
 * Erisilebilir ad: "{tur}, aşama {n}" (+ ", takılı: {kozmetikler}").
 */
export function Karakter({
  tur,
  asama,
  boyut = 160,
  ruhHali = 'normal',
  kusanilan,
  kozmetikAdlari,
  canli = false,
}: {
  tur: KarakterTuru;
  asama: KarakterAsamasi;
  boyut?: number;
  /** Eski cagrilar icin korunur; satir ici SVG'de onceliklendirme gerekmez. */
  oncelikli?: boolean;
  ruhHali?: KarakterRuhHali;
  kusanilan?: readonly KusanilanKozmetik[];
  /** Kuşanılan kozmetiklerin Turkce adlari (yalniz erisilebilir ad icin). */
  kozmetikAdlari?: readonly string[];
  /** Nefes alir ve XP olayinda ziplar. */
  canli?: boolean;
}) {
  const [sevinc, setSevinc] = useState<'mutlu' | 'kutlama' | null>(null);

  useEffect(() => {
    if (!canli) return;
    let zamanlayici: number | undefined;
    const dinle = (e: Event) => {
      const kutlama = (e as CustomEvent<{ kutlama?: boolean }>).detail.kutlama === true;
      setSevinc(kutlama ? 'kutlama' : 'mutlu');
      window.clearTimeout(zamanlayici);
      zamanlayici = window.setTimeout(() => {
        setSevinc(null);
      }, SEVINC_MS);
    };
    window.addEventListener(KARAKTER_SEVINC_OLAYI, dinle);
    return () => {
      window.removeEventListener(KARAKTER_SEVINC_OLAYI, dinle);
      window.clearTimeout(zamanlayici);
    };
  }, [canli]);

  const etkinRuhHali = sevinc ?? ruhHali;
  const kusanimAnahtari = (kusanilan ?? []).map((k) => `${k.slot}:${k.kod}`).join('|');
  const ic = useMemo(
    () =>
      karakterIcerigi(KATMANLAR, {
        tur,
        asama,
        ruhHali: etkinRuhHali,
        kusanilan: kusanimAnahtari
          ? kusanimAnahtari.split('|').map((x) => {
              const [slot = '', kod = ''] = x.split(':');
              return { slot, kod };
            })
          : [],
      }),
    [tur, asama, etkinRuhHali, kusanimAnahtari],
  );

  const adlar = kozmetikAdlari ?? [];
  const alt =
    adlar.length > 0
      ? t('karakter.gorselAltKozmetik', {
          ad: karakterAdi(tur),
          asama,
          liste: adlar.join(', '),
        })
      : t('karakter.gorselAlt', { ad: karakterAdi(tur), asama });

  return (
    <span
      className="karakter-hareket inline-block select-none leading-none"
      data-nefes={canli}
      data-sevinc={sevinc !== null || ruhHali === 'kutlama'}
      data-ruh-hali={etkinRuhHali}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={boyut}
        height={boyut}
        role="img"
        aria-label={alt}
        className="block"
        dangerouslySetInnerHTML={{ __html: ic }}
      />
    </span>
  );
}
