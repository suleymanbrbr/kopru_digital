import { t } from '@kopru/i18n';
import type { Metadata } from 'next';

import { AdIstemci } from './ad-istemci';

export const metadata: Metadata = { title: t('adAdimi.baslik') };

export default function AdSayfasi() {
  return <AdIstemci />;
}
