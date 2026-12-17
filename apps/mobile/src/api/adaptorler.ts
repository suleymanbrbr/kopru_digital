import type { AbonelikAdapter } from './abonelikTipleri';
import type { BildirimAdapter } from './bildirimTipleri';
import type { DegerlendirmeAdapter } from './degerlendirmeTipleri';
import type { GunlukSoruAdapter } from './gunlukSoruTipleri';
import type { KayitAdapter } from './kayitTipleri';
import type { MedyaAdapter } from './medyaTipleri';
import type { MotivasyonAdapter } from './motivasyonTipleri';
import type { OgrenmeAdapter } from './ogrenmeTipleri';
import type { DersAdapter, FinansAdapter } from './operasyonTipleri';
import type { SoruAdapter } from './soruTipleri';
import type {
  DavetSonucu,
  KatilimIstegi,
  KatilimKodu,
  OgrenciBugun,
  OgretmenBugun,
  OturumBilgisi,
  OturumKaydi,
  RizaMetni,
  SilmeDogrulama,
  SilmeDogrulamaYontemi,
  SilmeDurumu,
  SilmeTalebi,
  SinifBekleyenleri,
  UyelikBaglami,
  VeriDosyasi,
} from './tipler';

/**
 * Kimlik dogrulama ve oturum adaptoru (ADR 0004). Belirtec saklama/yenileme adaptorun isidir;
 * gercek uygulama packages/api-client uzerinden baglanacak, simdilik mock vardir.
 */
export interface AuthAdapter {
  /** Telefona OTP yollar. `yenidenGondermeSn`: yeniden istek icin beklenecek sure. */
  otpIste: (telefon: string) => Promise<{ yenidenGondermeSn: number }>;
  /** Kodu dogrular; basariliysa belirtecleri depoya yazar. */
  otpDogrula: (telefon: string, kod: string) => Promise<void>;
  /** Bu dagitimda hangi giris yontemleri calisir (e-posta yalniz sunucuda SMTP varken). */
  girisYontemleri: () => Promise<{ eposta: boolean }>;
  /** E-postaya 6 haneli giris kodu yollar (ADR 0004, e-posta kodu). */
  epostaOtpIste: (eposta: string) => Promise<{ yenidenGondermeSn: number }>;
  /** E-posta kodunu dogrular; basariliysa belirtecleri depoya yazar. */
  epostaOtpDogrula: (eposta: string, kod: string) => Promise<void>;
  /** Mevcut oturumun kullanici, uyelikler ve KVKK durumu. Oturum yoksa `yetkisiz` firlatir. */
  oturumBilgisi: () => Promise<OturumBilgisi>;
  /** Onay bekleyen (kabul edilmemis) guncel metinleri taze okur. */
  kvkkMetinleri: () => Promise<RizaMetni[]>;
  kvkkKabulEt: (surum: string) => Promise<void>;
  /** Etkin uyelik/kurum secimi (yeni erisim belirteci alir). */
  uyelikSec: (uyelikId: string) => Promise<UyelikBaglami>;
  cikis: () => Promise<void>;
  /** Cihazda kayitli oturum (belirtec) var mi? Ag istegi yapmaz; soguk acilista anlik karari icin. */
  oturumVarMi: () => Promise<boolean>;
  /**
   * Oturum anligindan geri yuklenen etkin kurum/uyelik baglamini adaptore bildirir (ag istegi yok):
   * sonraki istekler ve belirtec yenilemesi bu kapsamla yapilir. `null`: baglam yok.
   */
  etkinBaglamiAyarla: (baglam: { kurumId: string; uyelikId: string } | null) => void;
}

/** Ekranlarin veri adaptoru (okuma). */
export interface VeriAdapter {
  ogretmenBugun: () => Promise<OgretmenBugun>;
  ogrenciBugun: () => Promise<OgrenciBugun>;
}

/**
 * Hesap modulunun sinif kodu, davet ve oturum uclari. Bu islemler cevrimdisi kuyruga GIRMEZ:
 * baglanti yoksa `cevrimdisi` hatasi alinir (bkz. `hesap/cevrimici.ts`).
 */
export interface HesapAdapter {
  /** Sinif koduyla katilim istegi gonderir (kod buyuk harfe cevrilmis olmali). */
  sinifKoduKatil: (kod: string) => Promise<KatilimIstegi>;
  /** Kendi bekleyen katilim isteklerim (tum kurumlar). */
  sinifKoduIsteklerim: () => Promise<KatilimIstegi[]>;
  sinifKoduIstegiIptal: (istekId: string) => Promise<void>;

  /** Ogretmen/yonetici: etkin kurumdaki sinif gruplari ve bekleyen katilim istekleri. */
  sinifBekleyenleri: () => Promise<SinifBekleyenleri[]>;
  katilimIstegiOnayla: (grupId: string, istekId: string) => Promise<void>;
  katilimIstegiReddet: (grupId: string, istekId: string) => Promise<void>;
  /** Etkin katilim kodu; yoksa null. */
  katilimKodu: (grupId: string) => Promise<KatilimKodu | null>;
  /** Olusturur ya da yeniler (eski kod gecersizlesir). */
  katilimKoduYenile: (grupId: string) => Promise<KatilimKodu>;

  /** Daveti kabul eder (giris + KVKK sonrasi). */
  davetKabul: (belirtec: string) => Promise<DavetSonucu>;

  /** Kendi gorunen adini girer/degistirir (OTP ile acilan hesaplarda ad bostur). */
  adGuncelle: (ad: string) => Promise<string>;

  oturumlar: () => Promise<OturumKaydi[]>;
  /** `buOturum`: sonlandirilan oturum bu cihazinki ise yerel belirtecler de silinir. */
  oturumSonlandir: (
    oturumId: string,
    buOturum: boolean,
  ) => Promise<{ kendiOturumuKapandi: boolean }>;
  /** `mevcutHaric`: true ise bu cihazin oturumu acik kalir. */
  oturumlariKapat: (
    mevcutHaric: boolean,
  ) => Promise<{ kapatilan: number; kendiOturumuKapandi: boolean }>;

  /** Hesap silme durumu: bekleyen talep, engeller, dogrulama yontemleri (KVKK, App Store 5.1.1(v)). */
  silmeDurumu: () => Promise<SilmeDurumu>;
  /** Kendi telefonuna (`otp`, varsayilan) ya da dogrulanmis e-postasina (`eposta_otp`) silme dogrulama kodu yollar. */
  silmeKoduGonder: (yontem?: SilmeDogrulamaYontemi) => Promise<{ gecerlilikSn: number }>;
  /** Yeniden dogrulamayla silme talebi acar (30 gun sonra kalici). Yanlis kod `otp_gecersiz`. */
  silmeTalebiAc: (dogrulama: SilmeDogrulama) => Promise<SilmeTalebi>;
  /** Bekleyen talebi geri alir. */
  silmeTalebiGeriAl: () => Promise<SilmeTalebi>;
  /** Kisisel verilerimi JSON olarak indirir (KVKK m.11). */
  verilerimiIndir: () => Promise<VeriDosyasi>;
}

export interface Adaptorler {
  auth: AuthAdapter;
  veri: VeriAdapter;
  hesap: HesapAdapter;
  ders: DersAdapter;
  finans: FinansAdapter;
  ogrenme: OgrenmeAdapter;
  /** Gunluk soru takibi, kaynak kitap ve konu analizi. */
  gunlukSoru: GunlukSoruAdapter;
  /** Ogretmen degerlendirmeleri, kaynak onerileri ve ogrenci koclugu. */
  degerlendirme: DegerlendirmeAdapter;
  kayit: KayitAdapter;
  soru: SoruAdapter;
  /** Dosya yukleme (medya servisi); soru/cevap fotograf ve ses ekleri icin. */
  medya: MedyaAdapter;
  /** XP, seri, odak, karakter (motivasyon servisi). */
  motivasyon: MotivasyonAdapter;
  /** Push cihaz kaydi, gelen kutusu, tercihler (bildirim servisi). */
  bildirim: BildirimAdapter;
  /** Abonelik durumu, planlar ve platform mesaji. */
  abonelik: AbonelikAdapter;
}
