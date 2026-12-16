import { useQuery } from '@tanstack/react-query';

import { hesapIstek } from '@/lib/hesap-istek';
import { KurumAyarSema } from '@/lib/kurum-ayarlari';
import { yenidenDene } from '@/lib/sayfali-sorgu';

/** Kurum ayarlari sorgusunun anahtari: kurum sayfasi ve kabuk (vurgu rengi) ayni onbellegi paylasir. */
export const kurumAyarAnahtari = (kurumId: string) => ['hesap', kurumId, 'kurum'] as const;

/** `GET /v1/hesap/kurumlar/{id}`: tum roller okuyabilir (`kurum.oku`). */
export function useKurumAyari(kurumId: string, etkin = true) {
  return useQuery({
    queryKey: kurumAyarAnahtari(kurumId),
    enabled: etkin,
    retry: yenidenDene,
    queryFn: () => hesapIstek(`kurumlar/${kurumId}`, { sema: KurumAyarSema }),
  });
}
