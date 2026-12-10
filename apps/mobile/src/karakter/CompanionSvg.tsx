import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';

import { karakterBelgesi, type KusanilanKozmetik } from './katman';
import { KATMANLAR } from './katmanlar.generated';
import type { RuhHali, TurKodu } from './tipler';

interface Props {
  tur: TurKodu;
  asama: number;
  ruhHali?: RuhHali | undefined;
  /** Kuşanılan kozmetikler (yuva + kod); katmanlar karakterin ustune cizilir. */
  kusanilan?: readonly KusanilanKozmetik[] | undefined;
  boyut: number;
  /** false ise (hareket azaltma ya da Profil > Animasyonlar kapali) hic animasyon calismaz. */
  hareket?: boolean;
}

/** Nefes: hafif olcek; asagidan (ayaklardan) sabit tutulur. */
const NEFES_OLCEK = 0.03;
const NEFES_MS = 2200;

/**
 * Faz 1 yol arkadasi: SVG govde + kozmetik katmanlari + ruh hali ifadesi (docs/adr/0011). Nefes ve
 * sevinc (ziplama) Reanimated ile; `hareket=false` iken hicbiri calismaz, yalniz statik cizim kalir.
 * Sevinc: `kutlama` ruh haline girerken (ilk cizimde de) ve baska bir halden `mutlu`ya gecerken.
 */
export function CompanionSvg({ tur, asama, ruhHali, kusanilan, boyut, hareket = true }: Props) {
  const nefes = useSharedValue(0);
  const ziplama = useSharedValue(0);
  const onceki = useRef<RuhHali | undefined>(undefined);

  useEffect(() => {
    if (!hareket) {
      cancelAnimation(nefes);
      nefes.value = 0;
      return;
    }
    nefes.value = withRepeat(
      withTiming(1, { duration: NEFES_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(nefes);
    };
  }, [hareket, nefes]);

  useEffect(() => {
    const eski = onceki.current;
    onceki.current = ruhHali;
    if (!hareket) return;
    const kutlamaya = ruhHali === 'kutlama' && eski !== 'kutlama';
    const mutluya = ruhHali === 'mutlu' && eski !== undefined && eski !== 'mutlu';
    if (!kutlamaya && !mutluya) return;
    ziplama.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 240, easing: Easing.in(Easing.quad) }),
      ),
      mutluya ? 1 : 2,
    );
    return () => {
      cancelAnimation(ziplama);
      ziplama.value = 0;
    };
  }, [ruhHali, hareket, ziplama]);

  const stil = useAnimatedStyle(() => {
    const olcek = 1 + NEFES_OLCEK * nefes.value;
    return {
      transform: [
        { translateY: -(olcek - 1) * (boyut / 2) - ziplama.value * boyut * 0.1 },
        { scale: olcek },
        { scaleY: 1 - 0.04 * ziplama.value },
      ],
    };
  });

  // Dizi kimligi her cizimde degisebilir; yeniden cozumlemeyi onlemek icin icerikten anahtar uretilir.
  const kusanimAnahtari = (kusanilan ?? []).map((k) => `${k.slot}:${k.kod}`).join('|');
  const belge = useMemo(
    () =>
      karakterBelgesi(KATMANLAR, {
        tur,
        asama,
        ruhHali,
        kusanilan: kusanimAnahtari
          ? kusanimAnahtari.split('|').map((x) => {
              const [slot = '', kod = ''] = x.split(':');
              return { slot, kod };
            })
          : [],
      }),
    [tur, asama, ruhHali, kusanimAnahtari],
  );

  if (!belge.includes('<g') && !belge.includes('<circle')) {
    return <View style={{ width: boyut, height: boyut }} />;
  }
  return (
    <Animated.View style={[{ width: boyut, height: boyut }, stil]}>
      <SvgXml xml={belge} width={boyut} height={boyut} />
    </Animated.View>
  );
}
