import { SiniflarEkrani } from '@/components/hesap/siniflar/siniflar-ekrani';
import { BolumKapisi } from '@/components/kabuk/bolum-yer-tutucu';

export default function SiniflarSayfasi() {
  return (
    <BolumKapisi bolum="siniflar">
      <SiniflarEkrani />
    </BolumKapisi>
  );
}
