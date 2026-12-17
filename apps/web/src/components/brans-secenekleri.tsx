'use client';

import { useBransler } from '@/lib/bransler-sorgu';

/**
 * `<select>` icinde brans `<option>`lari (api'den). `kurumId` verilirse yalniz kurumda kullanilabilen
 * branslar listelenir (kurumda atanmamis brans secimi 422 verirdi).
 */
export function BransSecenekleri({
  kurumId,
  yalnizAtandigim = false,
}: {
  kurumId?: string;
  yalnizAtandigim?: boolean;
}) {
  const bransler = useBransler(kurumId, yalnizAtandigim);
  return (
    <>
      {bransler.map((b) => (
        <option key={b.kod} value={b.kod}>
          {b.ad}
        </option>
      ))}
    </>
  );
}
