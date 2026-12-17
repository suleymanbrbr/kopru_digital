'use client';

import {
  DuyuruAliciListesiSema,
  DuyuruAliciSayisiYanitiSema,
  DuyuruEkAdresleriSema,
  DuyuruDetaySema,
  DuyuruOkunduYanitiSema,
  DuyuruOkuyanlarSema,
  DuyuruSema,
  DuyuruSilYanitiSema,
  DuyuruYonetimListesiSema,
  UyeAdlariYanitiSema,
  type DuyuruDurum,
  type DuyuruGuncelle,
  type DuyuruAliciSayisiIstegi,
  type DuyuruOlustur,
} from '@kopru/contracts';
import { t, type MessageKey } from '@kopru/i18n';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { hataMesaji, UygulamaHatasi } from '@/lib/api';
import { bildirimAnahtari } from '@/lib/bildirim/veri';
import { bildirimIstek, hesapIstek, sorguDizgesi } from '@/lib/hesap-istek';
import { yenidenDene } from '@/lib/sayfali-sorgu';
import { bekleMs, dosyaHazirDegilDene } from '@/lib/soru/yukleme';

/** Tum duyuru onbellegi bu anahtarin altindadir (kurum basina). */
export const duyuruAnahtari = (kurumId: string) => ['duyuru', kurumId] as const;

const yol = (kurumId: string, son = '') => `kurumlar/${kurumId}/duyurular${son}`;

export const DUYURU_SAYFA_BOYUTU = 20;

/** Duyuru uclarinin hata kodlari (`tr.bildirim.duyuru.hata`); digerleri genel hata metnine duser. */
const DUYURU_HATA_KODLARI = ['modul_kapali', 'izin_yok', 'yasak', 'cakisma', 'bulunamadi'] as const;

export function duyuruHataMesaji(hata: unknown): string {
  if (hata instanceof UygulamaHatasi) {
    const kod = DUYURU_HATA_KODLARI.find((k) => k === hata.kod);
    if (kod) return t(`bildirim.duyuru.hata.${kod}` as MessageKey);
  }
  return hataMesaji(hata);
}

// --- Alici ------------------------------------------------------------------------------------

/** Duyurularim: sabitler sunucuda uste siralanir; sayfalama `offset` ile. */
export function useDuyurularim(kurumId: string, yalnizOkunmamis: boolean, etkin = true) {
  return useInfiniteQuery({
    queryKey: [...duyuruAnahtari(kurumId), 'gelen', { okunmamis: yalnizOkunmamis }],
    enabled: etkin,
    retry: yenidenDene,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      bildirimIstek(
        yol(
          kurumId,
          sorguDizgesi({
            okunmamis: yalnizOkunmamis ? 'true' : undefined,
            limit: DUYURU_SAYFA_BOYUTU,
            offset: pageParam,
          }),
        ),
        { sema: DuyuruAliciListesiSema },
      ),
    getNextPageParam: (son, sayfalar) => {
      const yuklenen = sayfalar.reduce((n, s) => n + s.ogeler.length, 0);
      return yuklenen < son.toplam && son.ogeler.length > 0 ? yuklenen : undefined;
    },
  });
}

export function useDuyuruDetayi(kurumId: string, duyuruId: string, etkin = true) {
  return useQuery({
    enabled: etkin,
    queryKey: [...duyuruAnahtari(kurumId), 'detay', duyuruId],
    refetchOnMount: 'always',
    retry: yenidenDene,
    queryFn: () => bildirimIstek(yol(kurumId, `/${duyuruId}`), { sema: DuyuruDetaySema }),
  });
}

/** Okundu isareti: liste/detay tazelenir, zil sayisi (kutu bildirimi okunur) yeniden cekilir. */
export function useDuyuruOkundu(kurumId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (duyuruId: string) =>
      bildirimIstek(yol(kurumId, `/${duyuruId}/okundu`), {
        yontem: 'POST',
        sema: DuyuruOkunduYanitiSema,
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: duyuruAnahtari(kurumId) });
      void qc.invalidateQueries({ queryKey: bildirimAnahtari(kurumId) });
    },
  });
}

// --- Yazar / yonetici --------------------------------------------------------------------------

export function useDuyuruYonetimi(kurumId: string, durum: DuyuruDurum | undefined, etkin: boolean) {
  return useInfiniteQuery({
    queryKey: [...duyuruAnahtari(kurumId), 'yonetim', { durum }],
    enabled: etkin,
    retry: yenidenDene,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      bildirimIstek(
        yol(
          kurumId,
          `/yonetim${sorguDizgesi({ durum, limit: DUYURU_SAYFA_BOYUTU, offset: pageParam })}`,
        ),
        { sema: DuyuruYonetimListesiSema },
      ),
    getNextPageParam: (son, sayfalar) => {
      const yuklenen = sayfalar.reduce((n, s) => n + s.ogeler.length, 0);
      return yuklenen < son.toplam && son.ogeler.length > 0 ? yuklenen : undefined;
    },
  });
}

function useYazma<V, R>(kurumId: string, istek: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: istek,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: duyuruAnahtari(kurumId) });
      void qc.invalidateQueries({ queryKey: bildirimAnahtari(kurumId) });
    },
  });
}

/**
 * Ek dosyali taslak yazimi: medya `hazir` olsa da bildirim servisinin dosya kopyasi olay gecikmesiyle
 * henuz gelmemis olabilir (409 `dosya_hazir_degil`); kullaniciya hata gostermeden kisa aralikla yeniden denenir.
 */
export function useDuyuruOlustur(kurumId: string) {
  return useYazma(kurumId, (govde: DuyuruOlustur) =>
    dosyaHazirDegilDene(
      () => bildirimIstek(yol(kurumId), { yontem: 'POST', govde, sema: DuyuruSema }),
      bekleMs,
    ),
  );
}

export function useDuyuruGuncelle(kurumId: string) {
  return useYazma(kurumId, ({ id, govde }: { id: string; govde: DuyuruGuncelle }) =>
    dosyaHazirDegilDene(
      () => bildirimIstek(yol(kurumId, `/${id}`), { yontem: 'PATCH', govde, sema: DuyuruSema }),
      bekleMs,
    ),
  );
}

export function useDuyuruYayinla(kurumId: string) {
  return useYazma(kurumId, (id: string) =>
    bildirimIstek(yol(kurumId, `/${id}/yayinla`), { yontem: 'POST', sema: DuyuruSema }),
  );
}

export function useDuyuruArsivle(kurumId: string) {
  return useYazma(kurumId, (id: string) =>
    bildirimIstek(yol(kurumId, `/${id}/arsivle`), { yontem: 'POST', sema: DuyuruSema }),
  );
}

export function useDuyuruSil(kurumId: string) {
  return useYazma(kurumId, (id: string) =>
    bildirimIstek(yol(kurumId, `/${id}`), { yontem: 'DELETE', sema: DuyuruSilYanitiSema }),
  );
}

const OKUYAN_LIMITI = 500;

export function useDuyuruOkuyanlari(kurumId: string, duyuruId: string, etkin: boolean) {
  return useQuery({
    queryKey: [...duyuruAnahtari(kurumId), 'okuyanlar', duyuruId],
    enabled: etkin,
    retry: yenidenDene,
    queryFn: () =>
      bildirimIstek(
        yol(kurumId, `/${duyuruId}/okuyanlar${sorguDizgesi({ limit: OKUYAN_LIMITI })}`),
        {
          sema: DuyuruOkuyanlarSema,
        },
      ),
  });
}

/**
 * Uyelik kimligi -> gorunen ad: okuyanlarin kimlikleri tek toplu istekle (`POST .../uyelikler/adlar`) cozulur
 * (kimlik basina istek ya da tum uye listesini cekme yok). Kimlik kumesi degismedikce onbellekten gelir.
 */
export function useUyeAdlari(kurumId: string, idler: readonly string[], etkin: boolean) {
  const siralu = [...new Set(idler)].sort();
  return useQuery({
    queryKey: ['hesap', kurumId, 'uye-adlari-duyuru', siralu],
    enabled: etkin && siralu.length > 0,
    staleTime: 5 * 60_000,
    retry: yenidenDene,
    queryFn: async () => {
      const yanit = await hesapIstek(`kurumlar/${kurumId}/uyelikler/adlar`, {
        yontem: 'POST',
        govde: { uyelik_idleri: siralu },
        sema: UyeAdlariYanitiSema,
      });
      const adlar = new Map<string, string>();
      for (const u of yanit.uyeler) if (u.gorunen_ad) adlar.set(u.uyelik_id, u.gorunen_ad);
      return adlar;
    },
  });
}

/** Yayin oncesi alici sayisi (hedef ve rollere gore, yazar haric). Eksik hedefte istek atilmaz. */
export function useDuyuruAliciSayisi(kurumId: string, istek: DuyuruAliciSayisiIstegi | null) {
  const anahtar = istek
    ? JSON.stringify({ ...istek, hedef_roller: [...(istek.hedef_roller ?? [])].sort() })
    : '';
  return useQuery({
    queryKey: [...duyuruAnahtari(kurumId), 'alici-sayisi', anahtar],
    enabled: istek !== null,
    staleTime: 30_000,
    retry: yenidenDene,
    queryFn: () =>
      bildirimIstek(yol(kurumId, '/alici-sayisi'), {
        yontem: 'POST',
        govde: istek,
        sema: DuyuruAliciSayisiYanitiSema,
      }),
  });
}

/** Duyuru eklerinin okuma adresleri (api vekili; yetki bildirimden sorulur). Adresler 10 dk gecerlidir. */
export function useDuyuruEkAdresleri(kurumId: string, duyuruId: string, etkin: boolean) {
  return useQuery({
    queryKey: [...duyuruAnahtari(kurumId), 'ek-adresleri', duyuruId],
    enabled: etkin,
    staleTime: 60_000,
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(`kurumlar/${kurumId}/duyurular/${duyuruId}/ek-adresleri`, {
        sema: DuyuruEkAdresleriSema,
      }),
  });
}
