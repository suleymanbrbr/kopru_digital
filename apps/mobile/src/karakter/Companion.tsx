import { lazy, Suspense, useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { useHareketAzalt } from '../hooks/useHareketAzalt';
import { CompanionSvg } from './CompanionSvg';
import { companionEtiketi } from './girdiler';
import type { CompanionProps } from './tipler';

// Rive native modulu yalnizca kaynak verildiginde yuklenir (web/jest/statik durumda hic gerekmez).
const CompanionRive = lazy(() =>
  import('./CompanionRive').then((m) => ({ default: m.CompanionRive })),
);

/**
 * Yol arkadasi (docs/adr/0011-karakter-animasyonu-svg-rive-faz2.md). Faz 1'de SVG: govde + kuşanılan
 * kozmetik katmanlari + ruh hali ifadesi; nefes/sevinc animasyonu hareket azaltma ve Profil >
 * Animasyonlar tercihine uyar. `riveKaynagi` Faz 2 icin ayrilmistir (hicbir ekran vermez); verilirse
 * ve hareket serbestse Rive denenir, hata olursa SVG'ye duser. Erisilebilirlik etiketini uygulama verir.
 */
export function Companion(props: CompanionProps) {
  const { tur, asama, riveKaynagi, statik } = props;
  const boyut = Math.min(Math.max(props.boyut ?? 160, 48), 320);
  const hareketAzalt = useHareketAzalt();
  const [riveHatali, setRiveHatali] = useState(false);
  const riveHata = useCallback(() => {
    setRiveHatali(true);
  }, []);

  const riveKullan =
    !!riveKaynagi && !statik && !hareketAzalt && !riveHatali && Platform.OS !== 'web';
  const statikGorsel = (
    <CompanionSvg
      tur={tur}
      asama={asama}
      ruhHali={props.ruhHali}
      kusanilan={props.kusanilan}
      boyut={boyut}
      hareket={!hareketAzalt && !statik}
    />
  );

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={companionEtiketi(props)}
      style={{ width: boyut, height: boyut }}
    >
      {riveKullan ? (
        <Suspense fallback={statikGorsel}>
          <CompanionRive props={props} kaynak={riveKaynagi} boyut={boyut} hata={riveHata} />
        </Suspense>
      ) : (
        statikGorsel
      )}
    </View>
  );
}
