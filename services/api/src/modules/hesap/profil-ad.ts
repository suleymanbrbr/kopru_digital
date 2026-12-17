import { and, eq, isNull, or } from 'drizzle-orm';
import type { Tx } from '@kopru/service-kit';

import { kullanicilar } from '../../db/schema.js';

/**
 * Kullanici profilinde gorunen ad bossa verilen adi yazar (var olan ad ASLA ezilmez). Davet kabulu ve
 * kurum kurulumunda girilen ad listelerde "Adsiz" gorunmesin diye profile de islenir.
 */
export async function profilAdiniDoldur(
  tx: Pick<Tx, 'update'>,
  kullaniciId: string,
  ad: string | null | undefined,
): Promise<void> {
  const temiz = ad?.trim();
  if (!temiz) return;
  await tx
    .update(kullanicilar)
    .set({ gorunen_ad: temiz.slice(0, 100) })
    .where(
      and(
        eq(kullanicilar.id, kullaniciId),
        or(isNull(kullanicilar.gorunen_ad), eq(kullanicilar.gorunen_ad, '')),
      ),
    );
}
