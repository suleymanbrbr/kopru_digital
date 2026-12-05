import { useLocalSearchParams } from 'expo-router';

import { KaynakDuzenleEkrani } from '../../ekranlar/KaynakDuzenleEkrani';

export default function KayitDuzenleRotasi() {
  const { kaynakId, baslik, bransKodu } = useLocalSearchParams<{
    kaynakId: string;
    baslik?: string;
    bransKodu?: string;
  }>();
  return (
    <KaynakDuzenleEkrani
      kaynakId={kaynakId}
      baslik={baslik ?? ''}
      {...(bransKodu ? { bransKodu } : {})}
    />
  );
}
