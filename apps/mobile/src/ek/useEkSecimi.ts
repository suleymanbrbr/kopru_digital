import { t } from '@kopru/i18n';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { MedyaTuru } from '../api/medyaTipleri';
import { useServisler } from '../uygulama/baglam';
import type { YuklemeDurumu, YuklemeKaydi } from '../yukleme/kuyruk';
import { EK_EN_FAZLA_BAYT, EK_EN_FAZLA_DOSYA, MB, ekDenetle, type SecilenDosya } from './denetim';
import { fotografSec, pdfSec, type EkSecimSonucu } from './sec';

export interface EkSecimi {
  /** Yukleme kuyrugu kaydinin kimligi. */
  yuklemeId: string;
  ad: string;
  boyutBayt: number;
  mimeTipi: string;
}

export interface EkSecimDurumu extends EkSecimi {
  durum: 'bekliyor' | 'yukleniyor' | 'hazir' | 'hata';
  /** Medyada hazir olunca dolar. */
  dosyaId: string | null;
}

const DURUM: Record<YuklemeDurumu, EkSecimDurumu['durum']> = {
  bekliyor: 'bekliyor',
  izin_alindi: 'yukleniyor',
  yukleniyor: 'yukleniyor',
  tamam: 'yukleniyor',
  hazir: 'hazir',
  hata: 'hata',
};

/**
 * Ogretmenin odev/duyuruya ekleyecegi dosyalarin yerel durumu: istemci on kontrolu (tur, boyut,
 * adet; web `useEkSecimi` ile ayni kurallar ve metinler) ve her dosyanin kalici yukleme kuyrugundaki
 * (presigned PUT, `tamam`, `hazir`) durumu. Gonderim `hazirIdler` ile `yukleniyor`/`hataVar` kapali
 * oldugunda yapilir.
 */
export function useEkSecimi(
  tur: Extract<MedyaTuru, 'odev_eki' | 'plan_eki' | 'duyuru_eki'>,
  mevcutSayisi = 0,
  enFazla = EK_EN_FAZLA_DOSYA,
) {
  const { yukleme } = useServisler();
  const [secimler, setSecimler] = useState<EkSecimi[]>([]);
  const [hatalar, setHatalar] = useState<string[]>([]);
  /** Acik olan sistem secicisi; yukleniyor gostergesi yalniz o dugmede doner. */
  const [mesgulTur, setMesgulTur] = useState<'pdf' | 'foto' | null>(null);
  const ref = useRef(secimler);
  useEffect(() => {
    ref.current = secimler;
  });

  const kayitlar = useSyncExternalStore(
    (d) => yukleme.abone(d),
    () => yukleme.liste(),
  );
  const durumlu: EkSecimDurumu[] = secimler.map((s) => {
    const k: YuklemeKaydi | undefined = kayitlar.find((x) => x.id === s.yuklemeId);
    return {
      ...s,
      durum: k ? DURUM[k.durum] : 'bekliyor',
      dosyaId: k?.durum === 'hazir' ? k.dosyaId : null,
    };
  });

  const ekle = useCallback(
    async (dosyalar: readonly SecilenDosya[]) => {
      const yeniHatalar: string[] = [];
      const kabul: SecilenDosya[] = [];
      const yer = Math.max(0, enFazla - mevcutSayisi - ref.current.length);
      for (const d of dosyalar) {
        const hata = ekDenetle(d);
        if (hata) {
          yeniHatalar.push(t(`ogrenme.ek.hata.${hata}`, { ad: d.ad, mb: EK_EN_FAZLA_BAYT / MB }));
        } else if (kabul.length >= yer) {
          const fazla = t('ogrenme.ek.hata.fazla', { n: enFazla });
          if (!yeniHatalar.includes(fazla)) yeniHatalar.push(fazla);
        } else {
          kabul.push(d);
        }
      }
      setHatalar(yeniHatalar);
      const eklenen: EkSecimi[] = [];
      for (const d of kabul) {
        try {
          const kayit = await yukleme.ekle({ tur, mimeTipi: d.mimeTipi, yerelUri: d.uri });
          eklenen.push({
            yuklemeId: kayit.id,
            ad: d.ad,
            boyutBayt: d.boyutBayt,
            mimeTipi: d.mimeTipi,
          });
        } catch {
          yeniHatalar.push(t('mobil.ekSecici.okunamadi', { ad: d.ad }));
        }
      }
      setHatalar([...yeniHatalar]);
      if (eklenen.length > 0) setSecimler((o) => [...o, ...eklenen]);
    },
    [yukleme, tur, mevcutSayisi, enFazla],
  );

  const sonucIsle = useCallback(
    async (s: EkSecimSonucu) => {
      if (s.durum === 'tamam') await ekle(s.dosyalar);
      else if (s.durum === 'hata') {
        setHatalar([
          s.ad ? t('mobil.ekSecici.okunamadi', { ad: s.ad }) : t('mobil.ekSecici.acilamadi'),
        ]);
      }
    },
    [ekle],
  );

  const yer = Math.max(0, enFazla - mevcutSayisi - secimler.length);

  const pdfEkle = useCallback(async () => {
    if (yer === 0) return;
    setMesgulTur('pdf');
    try {
      await sonucIsle(await pdfSec(yer));
    } finally {
      setMesgulTur(null);
    }
  }, [yer, sonucIsle]);

  const fotografEkle = useCallback(async () => {
    if (yer === 0) return;
    setMesgulTur('foto');
    try {
      await sonucIsle(await fotografSec(yer, t('ogrenme.ek.gorsel')));
    } finally {
      setMesgulTur(null);
    }
  }, [yer, sonucIsle]);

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

  /** Basarili kayittan sonra: yerel kopyalar ve kuyruk kayitlari silinir, secim sifirlanir. */
  const temizle = useCallback(() => {
    for (const s of ref.current) void yukleme.sil(s.yuklemeId);
    setSecimler([]);
    setHatalar([]);
  }, [yukleme]);

  return {
    secimler: durumlu,
    hatalar,
    mesgul: mesgulTur !== null,
    mesgulTur,
    pdfEkle,
    fotografEkle,
    ekle,
    kaldir,
    yenidenDene,
    temizle,
    /** Hazir dosyalarin kimlikleri (secim sirasiyla). */
    hazirIdler: durumlu.flatMap((s) => (s.dosyaId ? [s.dosyaId] : [])),
    /** Henuz yuklenmekte olan dosya var mi (gonderim beklemeli). */
    yukleniyor: durumlu.some((s) => s.durum === 'bekliyor' || s.durum === 'yukleniyor'),
    /** Kalici hataya dusen dosya var mi (yeniden dene ya da kaldir). */
    hataVar: durumlu.some((s) => s.durum === 'hata'),
    dolu: yer === 0,
  };
}
export type EkSecimDeposu = ReturnType<typeof useEkSecimi>;
