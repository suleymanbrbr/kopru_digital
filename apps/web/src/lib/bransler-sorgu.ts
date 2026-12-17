import { BransListeYanitSema } from '@kopru/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { siraliBransler } from './bransler';
import { hesapIstek } from './hesap-istek';
import { yenidenDene } from './sayfali-sorgu';

/**
 * Aktif branslar: `GET /v1/hesap/bransler`. Yanit gelene kadar (ve hata olursa) yedek kod listesi
 * gosterilir; secenekler hic bos kalmaz. `kurumId` verilirse yalniz o kurumda kullanilabilen
 * (grup atamasi ya da soru masasi olan) branslar gelir: kurumda atanmamis brans secilince
 * 422 almamak icin soru, ders ve suzgec formlari bunu kullanir. `yalnizAtandigim`: ogretmen icin yalniz
 * kendisine atanmis branslar (ders formu; sahip/yonetici icin yok sayilir). Liste uzun sure onbellekte durur.
 */
export function useBransler(
  kurumId?: string,
  yalnizAtandigim = false,
): { kod: string; ad: string }[] {
  const q = useQuery({
    queryKey: ['hesap', 'bransler', kurumId ?? 'tumu', yalnizAtandigim ? 'atandigim' : 'tumu'],
    staleTime: 60 * 60_000,
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(
        kurumId
          ? `bransler?kurum_id=${encodeURIComponent(kurumId)}${yalnizAtandigim ? '&atandigim=true' : ''}`
          : 'bransler',
        {
          sema: BransListeYanitSema,
        },
      ),
  });
  const kaynak = q.data?.bransler;
  return useMemo(() => siraliBransler(kaynak), [kaynak]);
}

/**
 * Kurum branslariyla `useBransler` + secili brans kurumda kullanilamiyorsa (ornegin varsayilan
 * `matematik` atanmamis) ilk kullanilabilir brans'a duzeltme: `<select>` gorunen deger ile durum ayrismaz.
 */
export function useKurumBransSecimi(
  kurumId: string,
  brans: string,
  degistir: (kod: string) => void,
): { kod: string; ad: string }[] {
  const liste = useBransler(kurumId);
  const ilk = liste[0]?.kod;
  const gecerli = liste.some((b) => b.kod === brans);
  useEffect(() => {
    if (!gecerli && ilk !== undefined) degistir(ilk);
  }, [gecerli, ilk, degistir]);
  return liste;
}
