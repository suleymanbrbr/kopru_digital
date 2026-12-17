import type { KurumBaglami, Oturum, RizaKabul, RizaMetni } from '@/oturum/tipler';

/** Kimlik katmaninin makine okunur hatasi; BFF bunu standart hata govdesine cevirir. */
export class KimlikHatasi extends Error {
  constructor(
    public readonly durum: number,
    public readonly kod: string,
    mesaj: string,
  ) {
    super(mesaj);
    this.name = 'KimlikHatasi';
  }
}

export interface OturumSecimi {
  uyelikId?: string;
  kurumId?: string;
}

export interface OturumSonucu {
  oturum: Oturum;
  /**
   * Oturum belirteci her yenilemede donusur (S1-11): api yeni belirteci dondurdugunde cerezin yeni degeri.
   * Eski belirtec tolerans suresinden sonra tekrar sunulursa api oturumu iptal eder.
   */
  oturumBelirteci?: string;
}

/**
 * Sunucu tarafi kimlik adaptoru. Next route handler'lari yalnizca bu arayuzu bilir.
 * Gercek uygulama `api` servisindeki Better Auth'a (ADR 0004) baglanir; `NEXT_PUBLIC_API_MOCK=1`
 * iken bellek ici mock kullanilir.
 *
 * `oturumBelirteci`: httpOnly cerezde tutulan opak yenileme/oturum belirteci. Tarayici
 * bu degeri hic gormez.
 */
export interface KimlikAdaptoru {
  /** Telefona OTP gonderir. `yenidenSn`: yeniden gonderme icin beklenecek sure. */
  kodIste(telefon: string): Promise<{ yenidenSn: number }>;
  /** Kodu dogrular ve yeni oturum belirteci dondurur. */
  kodDogrula(telefon: string, kod: string): Promise<{ oturumBelirteci: string }>;
  /** Bu dagitimda hangi giris yontemleri calisir (e-posta yalniz SMTP varken). */
  yontemler(): Promise<{ eposta: boolean }>;
  /** E-postaya 6 haneli giris kodu gonderir (ADR 0004, 2026-12-17). */
  epostaKodIste(eposta: string): Promise<{ yenidenSn: number }>;
  /** E-posta kodunu dogrular ve yeni oturum belirteci dondurur. */
  epostaKodDogrula(eposta: string, kod: string): Promise<{ oturumBelirteci: string }>;
  /** Oturum belirtecini kisa omurlu erisim belirtecine cevirir (`POST /auth/token`). */
  oturumAl(oturumBelirteci: string, secim?: OturumSecimi): Promise<OturumSonucu>;
  /** Etkin kurum icin cozulmus modul listesi. */
  kurumBaglami(
    oturumBelirteci: string,
    erisimBelirteci: string,
    kurumId: string,
  ): Promise<KurumBaglami>;
  /** `oturumBelirteci`: donusturulmus oturum belirteci varsa cerezin yeni degeri (S1-11). */
  rizaMetni(oturumBelirteci: string): Promise<{ metin: RizaMetni; oturumBelirteci?: string }>;
  /** Rizayi kaydeder; belirtec degisir (donusum, S1-11). */
  rizaKabul(oturumBelirteci: string, kabul: RizaKabul): Promise<{ oturumBelirteci: string }>;
  cikis(oturumBelirteci: string): Promise<void>;
  /**
   * Taklit aktarim kodunu (tek kullanimlik, 60 sn) taklit belirtecine cevirir (ADR 0013).
   * Gecersiz/kullanilmis/suresi dolmus kod `KimlikHatasi(401)`.
   */
  taklitDegistir(kod: string): Promise<{ token: string; bitisAt: string }>;
  /** Taklit belirtecinden salt okunur web oturumu ozeti (kullanici adi, tek uyelik). */
  taklitOturumu(
    token: string,
    secim: { kurumId: string; uyelikId: string | null },
  ): Promise<Oturum>;
  /** `POST /v1/hesap/taklit/cikis`: taklit kaydini sonlandirir, belirtec hemen gecersiz olur. */
  taklitCik(token: string): Promise<void>;
}
