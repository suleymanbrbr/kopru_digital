import { t } from '@kopru/i18n';
import { useRouter } from 'expo-router';

import { Dugme } from '../ui/Dugme';
import { BulunamadiDurumu } from '../ui/Durumlar';
import { Ekran } from '../ui/Ekran';

/** Eslesmeyen yol / gecersiz derin baglanti: Expo Router'in Ingilizce varsayilani yerine Turkce ekran. */
export default function Bulunamadi() {
  const router = useRouter();
  return (
    <Ekran>
      <BulunamadiDurumu />
      <Dugme
        etiket={t('mobil.durum.anaSayfaya')}
        onPress={() => {
          router.replace('/');
        }}
      />
    </Ekran>
  );
}
