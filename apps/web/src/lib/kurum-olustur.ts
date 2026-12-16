import type { MessageKey } from '@kopru/i18n';
import { t } from '@kopru/i18n';

/** Kurum kurulumundaki "Nasil calisiyorsun?" secenekleri; api'nin `kurum.tur` degerine eslenir. */
export type CalismaBicimi = 'birebir' | 'grup' | 'kocluk' | 'kurum';

export const KURUM_TURU_SECENEKLERI: readonly {
  bicim: CalismaBicimi;
  tur: 'bireysel' | 'kurum';
  etiket: MessageKey;
  aciklama: MessageKey;
}[] = [
  {
    bicim: 'birebir',
    tur: 'bireysel',
    etiket: 'hesap.kurumOlustur.turBirebir',
    aciklama: 'hesap.kurumOlustur.turBirebirAciklama',
  },
  {
    bicim: 'grup',
    tur: 'bireysel',
    etiket: 'hesap.kurumOlustur.turGrup',
    aciklama: 'hesap.kurumOlustur.turGrupAciklama',
  },
  {
    bicim: 'kocluk',
    tur: 'bireysel',
    etiket: 'hesap.kurumOlustur.turKocluk',
    aciklama: 'hesap.kurumOlustur.turKoclukAciklama',
  },
  {
    bicim: 'kurum',
    tur: 'kurum',
    etiket: 'hesap.kurumOlustur.turKurum',
    aciklama: 'hesap.kurumOlustur.turKurumAciklama',
  },
];

/** Bireysel turlerde "<Ad> – Ozel Ders" gibi bir oneri; kurum icin bos (kurumun adi bilinir). */
export function kurumAdiOnerisi(bicim: CalismaBicimi, ad: string): string {
  const temiz = ad.trim();
  if (bicim === 'kurum' || temiz.length === 0) return '';
  const anahtar =
    bicim === 'birebir'
      ? 'hesap.kurumOlustur.oneriBirebir'
      : bicim === 'grup'
        ? 'hesap.kurumOlustur.oneriGrup'
        : 'hesap.kurumOlustur.oneriKocluk';
  return t(anahtar, { ad: temiz });
}
