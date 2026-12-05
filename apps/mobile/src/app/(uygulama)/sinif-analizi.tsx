import { useLocalSearchParams } from 'expo-router';

import { SinifAnaliziEkrani } from '../../ekranlar/gunluk/SinifAnaliziEkrani';

/** Ogretmen: grup/sinif toplu konu analizi (`grupId` verilirse o grup secili acilir). */
export default function SinifAnaliziRotasi() {
  const { grupId } = useLocalSearchParams<{ grupId?: string }>();
  return <SinifAnaliziEkrani {...(grupId ? { grupId } : {})} />;
}
