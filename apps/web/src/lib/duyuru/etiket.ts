import type { Duyuru } from '@kopru/contracts';
import { t } from '@kopru/i18n';

/** Duyurunun hedefi icin okunur etiket; grup adi bilinmiyorsa (arsiv/yetki) genel "Grup". */
export function duyuruHedefEtiketi(
  duyuru: Pick<Duyuru, 'hedef_turu' | 'hedef_id'>,
  grupAdlari: ReadonlyMap<string, { etiket: string }>,
): string {
  switch (duyuru.hedef_turu) {
    case 'kurum':
      return t('duyurular.hedefKurum');
    case 'kademe':
      return t('duyurular.hedefKademe');
    case 'grup': {
      const ad = grupAdlari.get(duyuru.hedef_id)?.etiket;
      return ad ? t('duyurular.hedefGrup', { ad }) : t('duyurular.hedefGrupBilinmiyor');
    }
  }
}

/**
 * Yayin onayi metni. `aliciSayisi`, servisin yayin oncesi hesapladigi gercek alici sayisidir (yazar haric);
 * alinamadiysa `null` ve sayi satiri eklenmez.
 */
export function yayinOnayMetni(girdi: {
  baslik: string;
  hedef: string;
  aliciSayisi: number | null;
}): string {
  const ana = t('duyurular.onay.aciklama', { baslik: girdi.baslik, hedef: girdi.hedef });
  return girdi.aliciSayisi === null
    ? ana
    : `${ana} ${t('duyurular.onay.aliciSatiri', { n: girdi.aliciSayisi })}`;
}
