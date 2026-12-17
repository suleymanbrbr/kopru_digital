'use client';

import { t } from '@kopru/i18n';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useOturum } from './saglayici';
import type { Oturum } from './tipler';

import { devamOku } from '@/lib/devam';

export function EkranYukleniyor() {
  return (
    <div
      role="status"
      className="flex min-h-dvh items-center justify-center text-sm text-metin-ikincil"
    >
      <span
        className="mr-3 size-4 animate-spin rounded-full border-2 border-kenar border-t-birincil"
        aria-hidden
      />
      {t('oturum.oturumKontrol')}
    </div>
  );
}

type Hedef = 'giris' | 'kvkk' | 'ad' | 'kurum-sec';

/** Oturum durumuna gore bu ekranda kalinabilir mi? Degilse gidilecek yer. */
export function yonlendirmeHedefi(
  ekran: 'giris' | 'kvkk' | 'ad' | 'uygulama',
  durum: ReturnType<typeof useOturum>['durum'],
): Hedef | null {
  if (durum.tur === 'yukleniyor') return null;
  if (durum.tur === 'girissiz') return ekran === 'giris' ? null : 'giris';
  const { rizaGerekli, kullanici } = durum.oturum;
  if (rizaGerekli) return ekran === 'kvkk' ? null : 'kvkk';
  // Adi olmayan kullaniciya KVKK'dan sonra, kurum seciminden once tek seferlik ad adimi gosterilir.
  // Taklit salt okunurdur (ADR 0013): ad kaydedilemez, adim atlanir.
  if (kullanici.ad.trim() === '' && !durum.oturum.taklit) return ekran === 'ad' ? null : 'ad';
  return ekran === 'uygulama' ? null : 'kurum-sec';
}

/**
 * Ekran korumasi. `render` yalnizca oturum durumu bu ekrana uygunsa cizilir; aksi halde
 * yonlendirme sirasinda yukleniyor gosterilir (iceriksiz yanip sonme olmaz).
 */
export function Koruma({
  ekran,
  children,
}: {
  ekran: 'giris' | 'kvkk' | 'ad' | 'uygulama';
  children: (oturum: Oturum | null) => ReactNode;
}) {
  const { durum } = useOturum();
  const router = useRouter();
  const hedef = yonlendirmeHedefi(ekran, durum);

  useEffect(() => {
    // Giris ve KVKK sonrasi kurum secimi yerine bekleyen devam yoluna (ornegin davet) donulur.
    if (hedef) router.replace(hedef === 'kurum-sec' ? (devamOku() ?? '/kurum-sec') : `/${hedef}`);
  }, [hedef, router]);

  if ((durum.tur === 'yukleniyor' && ekran !== 'giris') || hedef) return <EkranYukleniyor />;
  return <>{children(durum.tur === 'hazir' ? durum.oturum : null)}</>;
}
