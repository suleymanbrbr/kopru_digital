import type { MotivasyonOgrenciDurumu } from '@kopru/contracts';

/** XP farki hesabi icin gereken en az durum (ogrenci durumunun alt kumesi). */
export type XpAnligi = Pick<MotivasyonOgrenciDurumu, 'toplam_xp' | 'seviye'> & {
  karakter?: { asama: number } | null;
  /** Son XP hareketleri (yeniden eskiye). Verilirse art arda kazanimlar ayri ayri gosterilir. */
  son_hareketler?: readonly { id: string; xp: number }[];
};

export interface XpFarki {
  /** Kazanilan XP (her zaman pozitif). */
  xp: number;
  seviyeAtladi: boolean;
  yeniSeviye: number;
  /** Karakter yeni asamaya gecti (evrim). */
  evrim: boolean;
  yeniAsama: number | null;
}

/**
 * Iki anlik arasindaki XP farki. Fark yoksa (ya da ters kayit yuzunden azaldiysa) ve seviye/asama
 * degismediyse `null`: o zaman kullaniciya gosterilecek bir sey yoktur.
 */
export function xpFarki(once: XpAnligi | undefined, sonra: XpAnligi): XpFarki | null {
  if (!once) return null;
  const xp = sonra.toplam_xp - once.toplam_xp;
  const seviyeAtladi = sonra.seviye > once.seviye;
  const evrim =
    once.karakter != null && sonra.karakter != null && sonra.karakter.asama > once.karakter.asama;
  if (xp <= 0 && !seviyeAtladi && !evrim) return null;
  return {
    xp: Math.max(0, xp),
    seviyeAtladi,
    yeniSeviye: sonra.seviye,
    evrim,
    yeniAsama: evrim ? (sonra.karakter?.asama ?? null) : null,
  };
}

/**
 * Iki anlik arasindaki kazanimlar, sirayla gosterilecek haliyle. Art arda iki eylemde ikinci "+N" kaybolmasin
 * diye fark, sunucunun yazdigi XP hareketlerine (`son_hareketler`, eskiden yeniye) bolunur: her yeni pozitif
 * hareket kendi "+N"sini alir; seviye atlama ve evrim sonuncuya baglanir. Hareketlerin toplami toplam farka
 * esit degilse (ters kayit, 20'den uzun pencere) bolunmez, tek fark doner. Fark yoksa bos liste.
 */
export function xpFarklari(once: XpAnligi | undefined, sonra: XpAnligi): XpFarki[] {
  const toplam = xpFarki(once, sonra);
  if (!toplam || !once) return [];
  const bilinen = new Set((once.son_hareketler ?? []).map((h) => h.id));
  const yeni = (sonra.son_hareketler ?? []).filter((h) => !bilinen.has(h.id) && h.xp > 0).reverse();
  if (yeni.length <= 1 || yeni.reduce((t, h) => t + h.xp, 0) !== toplam.xp) return [toplam];
  return yeni.map((h, i) =>
    i === yeni.length - 1
      ? { ...toplam, xp: h.xp }
      : { xp: h.xp, seviyeAtladi: false, yeniSeviye: once.seviye, evrim: false, yeniAsama: null },
  );
}

/** Sonraki seviyeye ilerleme: yuzde (0-100), kalan XP; son seviyede `tamam`. */
export function seviyeIlerlemesi(
  d: Pick<
    MotivasyonOgrenciDurumu,
    'toplam_xp' | 'seviye_baslangic_xp' | 'sonraki_seviye_xp' | 'sonraki_seviyeye_kalan'
  >,
): { yuzde: number; kalan: number | null; tamam: boolean } {
  if (d.sonraki_seviye_xp === null) return { yuzde: 100, kalan: null, tamam: true };
  const aralik = d.sonraki_seviye_xp - d.seviye_baslangic_xp;
  const ilerleme = d.toplam_xp - d.seviye_baslangic_xp;
  const yuzde = aralik > 0 ? Math.round((ilerleme / aralik) * 100) : 0;
  return {
    yuzde: Math.min(100, Math.max(0, yuzde)),
    kalan: d.sonraki_seviyeye_kalan ?? Math.max(0, d.sonraki_seviye_xp - d.toplam_xp),
    tamam: false,
  };
}

/** Gunluk tavan ilerlemesi (kullanilan / ust sinir), 0-100. */
export function yuzde(deger: number, ust: number): number {
  return ust > 0 ? Math.min(100, Math.max(0, Math.round((deger / ust) * 100))) : 0;
}

const XP_OLASI: readonly { servis: string; yontem: string; desen: RegExp }[] = [
  // Plan gorevi gerceklesen miktar
  { servis: 'ogrenme', yontem: 'PUT', desen: /^kurumlar\/[^/]+\/gorevler\/[^/]+\/gerceklesen$/ },
  // Gunluk soru kaydi (XP; silme ters kayit yazar, kazandirmaz)
  { servis: 'ogrenme', yontem: 'POST', desen: /^kurumlar\/[^/]+\/gunluk-soru\/kayitlar$/ },
  // Odev teslim
  {
    servis: 'ogrenme',
    yontem: 'POST',
    desen: /^kurumlar\/[^/]+\/ogrenci-odevleri\/[^/]+\/teslim$/,
  },
  // Soru sor ve "anladim"
  { servis: 'ogrenme', yontem: 'POST', desen: /^kurumlar\/[^/]+\/sorular$/ },
  { servis: 'ogrenme', yontem: 'POST', desen: /^kurumlar\/[^/]+\/sorular\/[^/]+\/anladim$/ },
  // Ders sonu geri bildirim
  { servis: 'ders', yontem: 'PUT', desen: /^kurumlar\/[^/]+\/dersler\/[^/]+\/geri-bildirim$/ },
  // Kayit izleme
  { servis: 'ders', yontem: 'POST', desen: /^kurumlar\/[^/]+\/kayitlarim\/[^/]+\/izledim$/ },
  // Odak bitisi
  {
    servis: 'motivasyon',
    yontem: 'POST',
    desen: /^kurumlar\/[^/]+\/odak-oturumlari\/[^/]+\/bitir$/,
  },
];

/** Bu basarili istek ogrenciye XP kazandirmis olabilir mi? (geri bildirim tetikleyicisi) */
export function xpOlasiMi(servis: string, yontem: string, yol: string): boolean {
  const y = yontem.toUpperCase();
  return XP_OLASI.some((o) => o.servis === servis && o.yontem === y && o.desen.test(yol));
}

/** Pencere olayinin adi: `servisIstek` basarili bir XP'li eylemden sonra bunu yayar. */
export const XP_OLAYI = 'kopru:xp-olasi';
/** XP kazanimi/seviye atlama aninda karakterin sevinmesi icin (detail: `{ kutlama: boolean }`). */
export const KARAKTER_SEVINC_OLAYI = 'kopru:karakter-sevinc';

/** `benim` yeniden cekme araligi (ms): sunucu XP'yi olay isleyicisiyle gecikmeli yazabilir. */
export const XP_YENIDEN_CEKME_MS: readonly number[] = [900, 2000, 4000, 7000];

/** Ekranda sirayla gosterilmeyi bekleyebilecek en fazla ayri kazanim; fazlasi tek "+N" olur. */
export const XP_KUYRUK_SINIRI = 2;

/**
 * Bekleyen kazanimlari sinirlar: `sinir`dan fazlaysa ilk `sinir - 1` ayri kalir, geri kalani tek kazanimda
 * birlesir (XP toplanir; seviye/evrim sonuncunun degeriyle, herhangi birinde olduysa korunur). Art arda
 * cok sayida eylemde (ornegin bir haftalik plani doldurmak) kuyrugun dakikalarca surmesini onler.
 */
export function xpKuyrugunuSinirla(
  kuyruk: readonly XpFarki[],
  sinir = XP_KUYRUK_SINIRI,
): XpFarki[] {
  if (kuyruk.length <= sinir) return [...kuyruk];
  const ayri = kuyruk.slice(0, sinir - 1);
  const kalan = kuyruk.slice(sinir - 1);
  const birlesik: XpFarki = {
    xp: kalan.reduce((t, f) => t + f.xp, 0),
    seviyeAtladi: kalan.some((f) => f.seviyeAtladi),
    yeniSeviye: kalan.reduce((a, f) => Math.max(a, f.yeniSeviye), 0),
    evrim: kalan.some((f) => f.evrim),
    yeniAsama: kalan.reduce<number | null>((a, f) => f.yeniAsama ?? a, null),
  };
  return [...ayri, birlesik];
}
