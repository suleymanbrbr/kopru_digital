import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useServisler } from '../uygulama/baglam';
import type { YuklemeDurumu } from '../yukleme/kuyruk';

export interface YuklenenFoto {
  /** Yukleme kuyrugu kaydinin kimligi. */
  yuklemeId: string;
  uri: string;
  durum: 'bekliyor' | 'yukleniyor' | 'hazir' | 'hata';
  /** Medyada hazir olunca dolar. */
  dosyaId: string | null;
}

const DURUM: Record<YuklemeDurumu, YuklenenFoto['durum']> = {
  bekliyor: 'bekliyor',
  izin_alindi: 'yukleniyor',
  yukleniyor: 'yukleniyor',
  tamam: 'yukleniyor',
  hazir: 'hazir',
  hata: 'hata',
};

/**
 * Kayit DUZELTMEDE eklenen fotograflarin kalici yukleme hattindaki (`gunluk_soru_fotografi`) durumu.
 * Yeni kayitta fotograflar `gonderim` yoneticisiyle gider; duzeltme cevrimici oldugu icin burada
 * dosya kimlikleri `hazir` olunca `PATCH dosya_idleri` ile kayda baglanir.
 */
export function useFotoYukleme() {
  const { yukleme } = useServisler();
  const [secimler, setSecimler] = useState<{ yuklemeId: string; uri: string }[]>([]);
  const ref = useRef(secimler);
  useEffect(() => {
    ref.current = secimler;
  });
  const kayitlar = useSyncExternalStore(
    (d) => yukleme.abone(d),
    () => yukleme.liste(),
  );
  const fotolar: YuklenenFoto[] = secimler.map((s) => {
    const k = kayitlar.find((x) => x.id === s.yuklemeId);
    return {
      ...s,
      durum: k ? DURUM[k.durum] : 'bekliyor',
      dosyaId: k?.durum === 'hazir' ? k.dosyaId : null,
    };
  });

  const ekle = useCallback(
    async (uri: string) => {
      const kayit = await yukleme.ekle({
        tur: 'gunluk_soru_fotografi',
        mimeTipi: 'image/jpeg',
        yerelUri: uri,
      });
      setSecimler((o) => [...o, { yuklemeId: kayit.id, uri }]);
    },
    [yukleme],
  );

  const kaldir = useCallback(
    (yuklemeId: string) => {
      setSecimler((o) => o.filter((x) => x.yuklemeId !== yuklemeId));
      void yukleme.sil(yuklemeId);
    },
    [yukleme],
  );

  const yenidenDene = useCallback(
    (yuklemeId: string) => {
      yukleme.yenidenDene(yuklemeId);
    },
    [yukleme],
  );

  /** Kayittan sonra (ya da vazgecince): yerel kopyalar ve kuyruk kayitlari silinir. */
  const temizle = useCallback(() => {
    for (const s of ref.current) void yukleme.sil(s.yuklemeId);
    setSecimler([]);
  }, [yukleme]);

  return {
    fotolar,
    ekle,
    kaldir,
    yenidenDene,
    temizle,
    hazirIdler: fotolar.flatMap((f) => (f.dosyaId ? [f.dosyaId] : [])),
    yukleniyor: fotolar.some((f) => f.durum === 'bekliyor' || f.durum === 'yukleniyor'),
    hataVar: fotolar.some((f) => f.durum === 'hata'),
  };
}
export type FotoYuklemeDeposu = ReturnType<typeof useFotoYukleme>;
