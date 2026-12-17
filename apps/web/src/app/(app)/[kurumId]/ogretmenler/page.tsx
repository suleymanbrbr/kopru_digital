import { UyeBolumu } from '@/components/hesap/uyeler/uye-bolumu';
import { BolumKapisi } from '@/components/kabuk/bolum-yer-tutucu';

export default function OgretmenlerSayfasi() {
  return (
    <BolumKapisi bolum="ogretmenler">
      <UyeBolumu rolu="ogretmen" />
    </BolumKapisi>
  );
}
