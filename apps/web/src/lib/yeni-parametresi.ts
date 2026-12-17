'use client';

import { useEffect } from 'react';

/**
 * Sayfa `?<anahtar>=1` ile acildiysa (ornegin Bugun'deki hizli eylemler) bir kez `ac()` cagirir ve parametreyi
 * adres cubugundan temizler; geri/yenile ayni formu yeniden acmaz. `useSearchParams` yerine adres okunur
 * (Suspense siniri gerekmez).
 */
export function useYeniParametresi(anahtar: string, ac: () => void): void {
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get(anahtar) !== '1') return;
    p.delete(anahtar);
    const kalan = p.toString();
    window.history.replaceState(
      window.history.state as unknown,
      '',
      `${window.location.pathname}${kalan ? `?${kalan}` : ''}${window.location.hash}`,
    );
    ac();
    // Yalniz ilk yuklemede calisir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * Sayfa `?<anahtar>=<deger>` ile acildiysa (ornegin bildirimden `?ders=<id>`) bir kez `ac(deger)` cagirir ve
 * parametreyi adres cubugundan temizler. Deger yalniz `[A-Za-z0-9_-]` icerebilir.
 */
export function useDegerParametresi(anahtar: string, ac: (deger: string) => void): void {
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const deger = p.get(anahtar);
    if (deger === null || !/^[A-Za-z0-9_-]{1,80}$/.test(deger)) return;
    p.delete(anahtar);
    const kalan = p.toString();
    window.history.replaceState(
      window.history.state as unknown,
      '',
      `${window.location.pathname}${kalan ? `?${kalan}` : ''}${window.location.hash}`,
    );
    ac(deger);
    // Yalniz ilk yuklemede calisir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
