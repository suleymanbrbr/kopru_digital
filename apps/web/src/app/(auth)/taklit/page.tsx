import { t, type MessageKey } from '@kopru/i18n';
import type { Metadata } from 'next';

import { TaklitSonuc } from '@/components/taklit/taklit-sonuc';

export const metadata: Metadata = {
  title: t('taklit.baslik'),
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const DURUMLAR = ['gecersiz', 'hata', 'cikildi', 'bitti'] as const;
type Durum = (typeof DURUMLAR)[number];

/** Taklit baglantisi gecersizse ya da taklitten cikildiginde inilen oturumsuz sayfa (ADR 0013). */
export default async function TaklitSayfasi({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string | string[] }>;
}) {
  const { durum } = await searchParams;
  const gecerli: Durum = DURUMLAR.find((d) => d === durum) ?? 'gecersiz';
  return (
    <TaklitSonuc
      baslik={t(`taklit.durum.${gecerli}.baslik` as MessageKey)}
      aciklama={t(`taklit.durum.${gecerli}.aciklama` as MessageKey)}
      kapatilabilir={gecerli === 'cikildi' || gecerli === 'bitti'}
    />
  );
}
