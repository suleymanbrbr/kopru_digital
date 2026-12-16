import { t } from '@kopru/i18n';
import type { Metadata } from 'next';

import { KurumOlustur } from '@/components/kurum-sec/kurum-olustur';

export const metadata: Metadata = { title: t('hesap.kurumOlustur.baslik') };

export default function KurumOlusturSayfasi() {
  return <KurumOlustur />;
}
