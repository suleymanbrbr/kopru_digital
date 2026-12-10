import type { MotivasyonOgrenciDurumu } from '@kopru/contracts';

import type { KarakterRuhHali } from '@/components/karakter';

/** `YYYY-MM-DD` iki gun arasindaki tam gun farki (b - a). */
function gunFarki(a: string, b: string): number {
  const ms = (g: string) => Date.parse(`${g}T00:00:00Z`);
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/**
 * Karakterin ruh hali (mobildeki `ruhHaliSec` ile ayni kural; sartname "Motivasyon sistemi"):
 * 2+ gun aktivite yoksa `uykulu` ("seni bekledim", suclamadan); bugun aktif/XP varsa `mutlu`; digeri `normal`.
 * Hic aktivitesi olmayan yeni ogrenci uykulu degil `normal` baslar.
 */
export function ruhHaliSec(
  d: Pick<MotivasyonOgrenciDurumu, 'bugun' | 'seri'>,
  kutlama = false,
): KarakterRuhHali {
  if (kutlama) return 'kutlama';
  const son = d.seri.son_aktif_gun;
  if (son === d.bugun.gun || d.bugun.xp > 0) return 'mutlu';
  if (son !== null && gunFarki(son, d.bugun.gun) >= 2) return 'uykulu';
  return 'normal';
}
