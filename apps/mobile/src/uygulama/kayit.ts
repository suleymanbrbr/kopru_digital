import { t, type MessageKey } from '@kopru/i18n';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import type { KayitSuzgeci } from '../api/kayitTipleri';
import type { VerilenGeriBildirim } from '../offline/geriBildirim';
import { useAktif, useServisler } from './baglam';
import { useModulAcik } from './operasyon';

/**
 * Ders kayitlari ve geri bildirim sorgulari. Anahtarlar uyelik kapsamlidir; geri bildirim
 * sorgularinin ilk parcasi `geri-bildirim`dir (kuyruk basarili olunca gecersiz kilinir).
 * Modul kapaliysa sorgu calismaz.
 */
function useUyelikId() {
  return useAktif()?.uyelik.uyelikId;
}

/** "Kayitlarim" (ogrenci) icin modul ve rol kosulu. */
export function useKayitlarimAcik(): boolean {
  const aktif = useAktif();
  const modul = useModulAcik('kayitlar');
  return modul && aktif?.uyelik.rol === 'ogrenci';
}

/** Izlenmemisler once, imlecli sonsuz liste. Suzgec degisince onceki liste yeni gelene kadar durur. */
export function useKayitlarim(suzgec: KayitSuzgeci) {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const acik = useKayitlarimAcik();
  return useInfiniteQuery({
    queryKey: ['kayit', uyelikId, 'liste', suzgec],
    queryFn: ({ pageParam }) => adaptorler.kayit.kayitlarim(suzgec, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (son) => son.sonrakiImlec,
    enabled: !!uyelikId && acik,
    placeholderData: keepPreviousData,
  });
}

/** Ogretmen/yonetici: bir gunun (kurum yerel gunu) kaynaklari; izleyen sayilari dahil. */
export function useGunKaynaklari(gun: string, etkin = true) {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const acik = useModulAcik('kayitlar');
  return useQuery({
    queryKey: ['kayit', uyelikId, 'gun', gun],
    queryFn: () => adaptorler.kayit.kaynaklar({ baslangic: gun, bitis: gun }),
    enabled: !!uyelikId && acik && etkin,
  });
}

export function useKaynakIzlemeleri(kaynakId: string, etkin: boolean) {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const acik = useModulAcik('kayitlar');
  return useQuery({
    queryKey: ['kayit', uyelikId, 'izlemeler', kaynakId],
    queryFn: () => adaptorler.kayit.kaynakIzlemeleri(kaynakId),
    enabled: !!uyelikId && acik && etkin,
  });
}

/** Tekil kaynak (duzenleme): parola ve `surum` dahil; her acilista taze okunur. */
export function useKaynakDetayi(kaynakId: string) {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const acik = useModulAcik('kayitlar');
  return useQuery({
    queryKey: ['kayit', uyelikId, 'kaynak', kaynakId],
    queryFn: () => adaptorler.kayit.kaynakDetayi(kaynakId),
    enabled: !!uyelikId && acik && !!kaynakId,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useDersGeriBildirimleri(dersId: string, etkin: boolean) {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const acik = useModulAcik('geri_bildirim');
  return useQuery({
    queryKey: ['geri-bildirim', uyelikId, 'ders', dersId],
    queryFn: () => adaptorler.kayit.dersGeriBildirimleri(dersId),
    enabled: !!uyelikId && acik && etkin,
  });
}

/** Ogrenci: son 24 saatte biten ve henuz cevaplanmamis dersler. */
export function useGeriBildirimBekleyen() {
  const { adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const aktif = useAktif();
  const acik = useModulAcik('geri_bildirim');
  return useQuery({
    queryKey: ['geri-bildirim', uyelikId, 'bekleyen'],
    queryFn: () => adaptorler.kayit.geriBildirimBekleyen(),
    enabled: !!uyelikId && acik && aktif?.uyelik.rol === 'ogrenci',
  });
}

function dersAdi(baslik: string | null, bransKodu: string): string {
  if (baslik) return baslik;
  const anahtar = `mobil.brans.${bransKodu}` as MessageKey;
  const ad = t(anahtar);
  return ad === anahtar ? t('mobil.ders.adsiz') : ad;
}

/**
 * "Verdim" durumu: kaynak sunucudur (`GET /geri-bildirimlerim`, degistirilebilir olanlar). Yerel depo yalniz
 * henuz sunucuya ulasmamis (kuyruktaki) iyimser kayitlari tutar ve ayni derste sunucu kaydinin onune gecer;
 * kuyruk basarili olunca yerel kayit silinir.
 */
export function useVerilenGeriBildirimler(): readonly VerilenGeriBildirim[] {
  const { geriBildirimDeposu, adaptorler } = useServisler();
  const uyelikId = useUyelikId();
  const aktif = useAktif();
  const acik = useModulAcik('geri_bildirim');
  const yerel = useSyncExternalStore(
    (cb) => geriBildirimDeposu.abone(cb),
    () => geriBildirimDeposu.al(uyelikId),
  );
  const sorgu = useQuery({
    queryKey: ['geri-bildirim', uyelikId, 'benim'],
    queryFn: () => adaptorler.kayit.geriBildirimlerim(),
    enabled: !!uyelikId && acik && aktif?.uyelik.rol === 'ogrenci',
  });
  const sunucu = sorgu.data;
  return useMemo(() => {
    const yerelIdler = new Set(yerel.map((v) => v.dersId));
    const sunucudan = (sunucu ?? [])
      .filter((x) => !yerelIdler.has(x.dersId))
      .map((x): VerilenGeriBildirim => ({
        dersId: x.dersId,
        dersBaslik: dersAdi(x.baslik, x.bransKodu),
        dersBaslangic: x.baslangic,
        sonVerme: x.sonVerme,
        deger: x.deger,
        konuId: x.konuId,
        not: x.not,
      }));
    return [...sunucudan, ...yerel];
  }, [sunucu, yerel]);
}
