import { t } from '@kopru/i18n';
import type { Metadata } from 'next';

import { PlanlarSayfasi } from '@/components/planlar/planlar-sayfasi';

export const metadata: Metadata = { title: t('yonetim.nav.planlar') };

export default function Sayfa() {
  return <PlanlarSayfasi />;
}
