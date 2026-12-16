import { t } from '@kopru/i18n';
import type { Metadata } from 'next';

import { GirisIzinleriSayfasi } from '@/components/giris-izinleri/giris-izinleri-sayfasi';

export const metadata: Metadata = { title: t('yonetim.nav.girisIzinleri') };

export default function Sayfa() {
  return <GirisIzinleriSayfasi />;
}
