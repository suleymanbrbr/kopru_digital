import { BransListeYanitSema } from '@kopru/contracts';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { siraliBransler } from './bransler';
import { hesapIstek } from './hesap-istek';
import { yenidenDene } from './sayfali-sorgu';

/**
 * Aktif branslar: `GET /v1/hesap/bransler`. Yanit gelene kadar (ve hata olursa) yedek kod listesi
 * gosterilir; secenekler hic bos kalmaz. `kurumId` verilirse yalniz o kurumda kullanilabilen
 * (grup atamasi ya da soru masasi olan) branslar gelir: kurumda atanmamis brans secilince
 * 422 almamak icin soru, ders ve suzgec formlari bunu kullanir. Liste uzun sure onbellekte durur.
 */
export function useBransler(kurumId?: string): { kod: string; ad: string }[] {
  const q = useQuery({
    queryKey: ['hesap', 'bransler', kurumId ?? 'tumu'],
    staleTime: 60 * 60_000,
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(kurumId ? `bransler?kurum_id=${encodeURIComponent(kurumId)}` : 'bransler', {
        sema: BransListeYanitSema,
      }),
  });
  const kaynak = q.data?.bransler;
  return useMemo(() => siraliBransler(kaynak), [kaynak]);
}
