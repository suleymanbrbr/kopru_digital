import { useLocalSearchParams } from 'expo-router';

import { KaynakDuzenleEkrani } from '../../ekranlar/KaynakDuzenleEkrani';

export default function KayitDuzenleRotasi() {
  const { kaynakId, baslik } = useLocalSearchParams<{ kaynakId: string; baslik?: string }>();
  return <KaynakDuzenleEkrani kaynakId={kaynakId} baslik={baslik ?? ''} />;
}
