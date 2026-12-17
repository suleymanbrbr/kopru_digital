import { t } from '@kopru/i18n';
import type { Metadata } from 'next';

import { GirisIstemci } from './giris-istemci';

import { kimlik, mockModu } from '@/sunucu/kimlik';

export const metadata: Metadata = { title: t('giris.baslik') };

/** Giris yontemleri dagitima gore degisir (e-posta yalniz SMTP varken); sayfa her istekte hesaplanir. */
export const dynamic = 'force-dynamic';

export default async function GirisSayfasi() {
  const { eposta } = await kimlik().yontemler();
  return <GirisIstemci denemeIpucu={mockModu()} epostaAcik={eposta} />;
}
