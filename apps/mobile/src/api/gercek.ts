import { createServisIstemcileri, hataGovdesiMi } from '@kopru/api-client';
import { MODUL_KODLARI, type ModulDurumu } from '@kopru/contracts';

import type { Belirtecler, BelirtecDeposu } from '../depo/belirtecDeposu';
import type { Adaptorler } from './adaptorler';
import { abonelikAdaptoru } from './gercekAbonelik';
import { bildirimAdaptoru } from './gercekBildirim';
import { degerlendirmeAdaptoru } from './gercekDegerlendirme';
import { gunlukSoruAdaptoru } from './gercekGunlukSoru';
import { kayitAdaptoru } from './gercekKayit';
import { medyaAdaptoru } from './gercekMedya';
import { motivasyonAdaptoru } from './gercekMotivasyon';
import { ogrenmeAdaptoru } from './gercekOgrenme';
import { operasyonAdaptorleri } from './gercekOperasyon';
import { soruAdaptoru } from './gercekSoru';
import {
  ApiHata,
  type GrupKatilimIstegi,
  type KatilimIstegi,
  type KatilimKodu,
  type MobilRol,
  type OturumBilgisi,
  type OturumKaydi,
  type RizaMetni,
  type Rol,
  type SilmeDurumu,
  type SilmeTalebi,
  type Uyelik,
  type UyelikBaglami,
} from './tipler';

export interface GercekAdaptorSecenekleri {
  /** Api taban adresi (ornegin http://localhost:4000). */
  apiUrl: string;
  /** Medya servisi taban adresi; canlida api ile ayni alan adi (varsayilan `apiUrl`). */
  medyaUrl?: string;
  /** Motivasyon servisi taban adresi; canlida api ile ayni alan adi (varsayilan `apiUrl`). */
  motivasyonUrl?: string;
  /** Bildirim servisi taban adresi; canlida api ile ayni alan adi (varsayilan `apiUrl`). */
  bildirimUrl?: string;
  depo: BelirtecDeposu;
  /** Test icin fetch degistirme; varsayilan `globalThis.fetch` (her cagrida okunur). */
  fetch?: typeof globalThis.fetch;
  simdi?: () => number;
  /** KVKK onayinin kaynagi (`api` `kaynak` alani). */
  kaynak?: 'ios' | 'android' | 'web';
  /** Tek istek icin zaman asimi (ms). */
  zamanAsimiMs?: number;
}

/** Erisim belirteci bitmeden bu kadar once (ms) yenilenir; saat sapmasina karsi pay. */
const YENILEME_PAYI_MS = 30_000;
/** Yenilemeye ragmen suren (kalici) 401 donen servis icin yenilemeye ara verilen sure. */
const KALICI_401_BEKLEME_MS = 60_000;
const VARSAYILAN_ZAMAN_ASIMI_MS = 15_000;

interface ApiRizaMetni {
  id: string;
  tur: string;
  baslik: string;
  govde_markdown: string;
  surum: string;
}

function rizaMetniCevir(m: ApiRizaMetni): RizaMetni {
  return {
    id: m.id,
    tur: m.tur,
    baslik: m.baslik,
    govdeMarkdown: m.govde_markdown,
    surum: m.surum,
  };
}

/**
 * Govdesiz mutasyonlar icin acik bos JSON govdesi. Bazi calisma ortamlari (React Native fetch)
 * govdesiz isteklere `content-type: application/json` ekleyebilir; api bunu bos govdeyle 400
 * reddeder. `{}` gondermek hem guvenli hem tipli istemcinin beklentisiyle uyumludur.
 */
export const BOS_GOVDE = {} as never;

interface ApiKatilimIstegi {
  id: string;
  kurum_id: string;
  kurum_ad: string | null;
  grup_id: string;
  grup_ad: string | null;
  durum: KatilimIstegi['durum'];
  created_at: string;
}

function katilimIstegiCevir(i: ApiKatilimIstegi): KatilimIstegi {
  return {
    id: i.id,
    kurumId: i.kurum_id,
    kurumAd: i.kurum_ad ?? '',
    grupId: i.grup_id,
    grupAd: i.grup_ad ?? '',
    durum: i.durum,
    olusturma: i.created_at,
  };
}

interface ApiSilmeTalebi {
  id: string;
  durum: SilmeTalebi['durum'];
  planlanan_at: string;
  talep_at: string;
}

function silmeTalebiCevir(t: ApiSilmeTalebi): SilmeTalebi {
  return { id: t.id, durum: t.durum, planlanan: t.planlanan_at, talep: t.talep_at };
}

interface ApiKatilimKodu {
  kod: string;
  expires_at: string | null;
  max_kullanim: number | null;
  kullanim_sayisi: number;
}

function katilimKoduCevir(k: ApiKatilimKodu): KatilimKodu {
  return {
    kod: k.kod,
    bitis: k.expires_at,
    maxKullanim: k.max_kullanim,
    kullanimSayisi: k.kullanim_sayisi,
  };
}

interface ApiUyelik {
  uyelik_id: string;
  kurum_id: string;
  kurum_ad: string | null;
  kurum_tur?: 'bireysel' | 'ekip' | 'kurum' | null;
  rol: Rol;
  durum: 'davetli' | 'aktif' | 'askida' | 'ayrildi';
}

/**
 * HTTP yanitini adaptor hata modeline cevirir (ADR 0004 hata kodlari).
 * 401 -> yetkisiz, 402 -> abonelik_gerekli | plan_limiti (detay: limit, mevcut, ust_sinir),
 * 403 kurum_askida, 409 abonelik_baska_kanalda, 403 -> riza_gerekli | modul_kapali | izin_yok,
 * 410 -> kod_gecersiz | davet_gecersiz, 409 -> zaten_uye | cakisma, 429 -> cok_istek.
 * OTP adaptorleri 429'u `otp_cok_deneme`ye (dogrulama) ya da `otp_gonderim_siniri`na (kod
 * gonderme; kalan sure `Retry-After` / `details.retry_after_sn`) cevirir.
 */
export function apiHatasiOlustur(durum: number, govde: unknown): ApiHata {
  const kod = hataGovdesiMi(govde) ? govde.error.code : undefined;
  const mesaj = hataGovdesiMi(govde) ? govde.error.message : undefined;
  const detay = hataGovdesiMi(govde) ? govde.error.details : undefined;
  const sec = {
    durum,
    ...(kod ? { ayrinti: kod } : {}),
    ...(detay !== undefined ? { detay } : {}),
  };
  if (durum === 401) return new ApiHata('yetkisiz', mesaj, sec);
  if (kod === 'plan_limiti') return new ApiHata('plan_limiti', mesaj, sec);
  if (durum === 402 || kod === 'abonelik_gerekli') {
    return new ApiHata('abonelik_gerekli', mesaj, sec);
  }
  if (durum === 403) {
    if (kod === 'giris_izinli_degil') return new ApiHata('giris_izinli_degil', mesaj, sec);
    if (kod === 'kurum_askida') return new ApiHata('kurum_askida', mesaj, sec);
    if (kod === 'davet_hedef_uyusmuyor') {
      return new ApiHata('davet_hedef_uyusmuyor', mesaj, sec);
    }
    if (kod === 'riza_gerekli') return new ApiHata('riza_gerekli', mesaj, sec);
    if (kod === 'modul_kapali') return new ApiHata('modul_kapali', mesaj, sec);
    // izin_yok, yasak, kurum_gerekli, taklit_salt_okunur ... : kullaniciya tek tip "yetkin yok"
    return new ApiHata('izin_yok', mesaj, sec);
  }
  // Sinif kodu / davet: 410 (tum "kullanilamaz" nedenleri ayni yanit).
  if (durum === 410 && kod === 'davet_gecersiz') return new ApiHata('davet_gecersiz', mesaj, sec);
  if (durum === 410) return new ApiHata('kod_gecersiz', mesaj, sec);
  if (durum === 409 && kod === 'abonelik_baska_kanalda') {
    return new ApiHata('abonelik_baska_kanalda', mesaj, sec);
  }
  if (durum === 409 && kod === 'zaten_uye') return new ApiHata('zaten_uye', mesaj, sec);
  if (durum === 409) return new ApiHata('cakisma', mesaj, sec);
  // OTP dogrulamada yanlis kod 400 kod_gecersiz doner (sinif kodunun 410'undan farkli).
  if (kod === 'kod_gecersiz') return new ApiHata('otp_gecersiz', mesaj, sec);
  if (durum === 429) return new ApiHata('cok_istek', mesaj, sec);
  if (durum === 404) return new ApiHata('bulunamadi', mesaj, sec);
  if (kod === 'eposta_girisi_kapali') return new ApiHata('eposta_girisi_kapali', mesaj, sec);
  if (durum >= 500) return new ApiHata('sunucu', mesaj, sec);
  return new ApiHata('dogrulama', mesaj, sec);
}

/** 429 yanitinda `Retry-After` basligindan ya da `details.retry_after_sn`den kalan saniye. */
export function beklemeSnOku(yanit: Response, govde: unknown): number | null {
  const baslik = Number(yanit.headers.get('Retry-After'));
  if (Number.isFinite(baslik) && baslik > 0) return Math.ceil(baslik);
  const detay = hataGovdesiMi(govde) ? govde.error.details : undefined;
  const sn = (detay as { retry_after_sn?: unknown } | undefined)?.retry_after_sn;
  return typeof sn === 'number' && sn > 0 ? Math.ceil(sn) : null;
}

function mobilRolMu(rol: Rol): rol is MobilRol {
  return rol !== 'veli';
}

/**
 * `@kopru/api-client` uzerinden gercek api'ye baglanan adaptorler.
 *
 * Belirtec modeli: `Belirtecler.yenileme` = opak `oturum_belirteci` (guvenli depoda, 30 gun kayan),
 * `Belirtecler.erisim` = 15 dk'lik JWT. Erisim belirteci bitmeden ya da 401'de oturum belirteciyle
 * `POST /auth/token` cagrilarak yenilenir; ayni anda tek yenileme ucusu vardir. Yenileme 401
 * donerse belirtecler silinir ve `yetkisiz` firlatilir (oturum yoneticisi oturumu kapatir); ag
 * hatasinda belirtecler korunur.
 */
export function gercekAdaptorler(sec: GercekAdaptorSecenekleri): Adaptorler {
  const { depo } = sec;
  const simdi = sec.simdi ?? (() => Date.now());
  const zamanAsimi = sec.zamanAsimiMs ?? VARSAYILAN_ZAMAN_ASIMI_MS;
  const kaynak = sec.kaynak ?? 'ios';

  /** Etkin kurum/uyelik; yenilemede ayni kapsamla belirtec alinir. Bellekte tutulur. */
  let aktif: { kurumId: string; uyelikId: string } | null = null;
  let uyelikOnbellek: ApiUyelik[] = [];
  let tekUcus: Promise<string> | null = null;
  /**
   * Yenilemeden hemen sonra YENI belirtecle de 401 donen servis (adres kaynagi) bu zamana kadar
   * "kalici 401" sayilir: o servise giden 401'ler oturumu yeniden yenilemez (her istek icin yenileme
   * ve oturum belirteci donusumu dongusunu keser).
   */
  const kalici401Bitis = new Map<string, number>();

  /** Ag/zaman asimi hatalarini `ApiHata`ya cevirir. Yanit durumu burada yorumlanmaz. */
  const aglaFetch: typeof globalThis.fetch = async (girdi, init) => {
    const dene = sec.fetch ?? globalThis.fetch;
    // Oturumlarim'da okunur cihaz adi icin (api `cihaz-adi.ts`): `Kopru-Mobil/1 (ios)`.
    if (girdi instanceof Request && kaynak !== 'web' && !girdi.headers.has('User-Agent')) {
      girdi.headers.set('User-Agent', `Kopru-Mobil/1 (${kaynak})`);
    }
    const kontrol = new AbortController();
    const zd = { doldu: false };
    const zamanlayici = setTimeout(() => {
      zd.doldu = true;
      kontrol.abort();
    }, zamanAsimi);
    try {
      return await dene(girdi, { ...init, signal: kontrol.signal });
    } catch (e) {
      if (zd.doldu) throw new ApiHata('zaman_asimi', undefined, { yenidenDenenebilir: true });
      throw new ApiHata('ag', e instanceof Error ? e.message : undefined);
    } finally {
      clearTimeout(zamanlayici);
    }
  };

  async function kodGecersizMi(yanit: Response): Promise<boolean> {
    try {
      const govde: unknown = await yanit.clone().json();
      return hataGovdesiMi(govde) && govde.error.code === 'kod_gecersiz';
    } catch {
      return false;
    }
  }

  /** 401'de bir kez yenileyip ayni istegi tekrarlar (govde `clone` ile korunur). */
  const yenilemeliFetch: typeof globalThis.fetch = async (girdi, init) => {
    if (!(girdi instanceof Request)) return aglaFetch(girdi, init);
    const kopya = girdi.clone();
    const kullanilan = girdi.headers.get('Authorization')?.replace(/^Bearer /, '') ?? null;
    const yanit = await aglaFetch(girdi, init);
    if (yanit.status !== 401) return yanit;
    const kaynakAnahtari = new URL(girdi.url).origin;
    if ((kalici401Bitis.get(kaynakAnahtari) ?? 0) > simdi()) return yanit;
    // Yeniden dogrulama (hesap silme) yanlis kod/parolada da 401 `kod_gecersiz` doner: oturum
    // gecerlidir, belirtec yenilemek ve istegi tekrarlamak yanlis denemeyi ikiye katlar.
    if (await kodGecersizMi(yanit)) return yanit;
    const yeni = await yenile(kullanilan);
    kopya.headers.set('Authorization', `Bearer ${yeni}`);
    const tekrar = await aglaFetch(kopya, init);
    if (tekrar.status === 401) kalici401Bitis.set(kaynakAnahtari, simdi() + KALICI_401_BEKLEME_MS);
    else kalici401Bitis.delete(kaynakAnahtari);
    return tekrar;
  };

  const { api: ham } = createServisIstemcileri({
    adresler: { api: sec.apiUrl },
    fetch: aglaFetch,
  });
  const {
    api: yetkili,
    medya: medyaIstemcisi,
    motivasyon: motivasyonIstemcisi,
    bildirim: bildirimIstemcisi,
  } = createServisIstemcileri({
    adresler: {
      api: sec.apiUrl,
      medya: sec.medyaUrl ?? sec.apiUrl,
      motivasyon: sec.motivasyonUrl ?? sec.apiUrl,
      bildirim: sec.bildirimUrl ?? sec.apiUrl,
    },
    tokenAl: erisimAl,
    fetch: yenilemeliFetch,
  });

  /** `eskiErisim`: reddedilen belirtec. Baska bir cagri zaten yeniledi ise yeniden istemez. */
  async function yenile(eskiErisim: string | null): Promise<string> {
    if (tekUcus) return tekUcus;
    const b = await depo.oku();
    if (!b) throw new ApiHata('yetkisiz', undefined, { durum: 401 });
    if (eskiErisim !== null && b.erisim && b.erisim !== eskiErisim) return b.erisim;
    tekUcus ??= yenileIs(b).finally(() => {
      tekUcus = null;
    });
    return tekUcus;
  }

  async function yenileIs(b: Belirtecler): Promise<string> {
    const { data, error, response } = await ham.POST('/auth/token', {
      headers: { Authorization: `Bearer ${b.yenileme}` },
      body: aktif ? { kurum_id: aktif.kurumId, uyelik_id: aktif.uyelikId } : {},
    });
    if (!data) {
      // Oturum belirteci gecersiz/iptal: yerel belirtecler de anlamsiz.
      if (response.status === 401) await depo.sil();
      throw apiHatasiOlustur(response.status, error);
    }
    // Oturum belirteci her yenilemede donusur (S1-11): yenisi eskinin yerine saklanir. Eski belirtec
    // tolerans suresinden sonra tekrar sunulursa api oturumu iptal eder.
    await depo.yaz({
      erisim: data.access_token,
      yenileme: data.oturum_belirteci ?? b.yenileme,
      erisimBitis: simdi() + data.expires_in * 1000,
    });
    return data.access_token;
  }

  async function erisimAl(): Promise<string | null> {
    const b = await depo.oku();
    if (!b) return null;
    if (b.erisim && b.erisimBitis - simdi() > YENILEME_PAYI_MS) return b.erisim;
    return yenile(null);
  }

  /** Basarisiz yaniti firlatir; basariliysa veriyi dondurur. */
  function veriAl<T>(sonuc: { data?: T; error?: unknown; response: Response }): T {
    if (sonuc.data === undefined) throw apiHatasiOlustur(sonuc.response.status, sonuc.error);
    return sonuc.data;
  }

  /** OTP dogrulama uclarinda 429 "cok deneme" olarak bilinir. */
  function otpAl<T>(sonuc: { data?: T; error?: unknown; response: Response }): T {
    try {
      return veriAl(sonuc);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === 'cok_istek') {
        throw new ApiHata('otp_cok_deneme', e.message, { durum: e.durum ?? 429 });
      }
      throw e;
    }
  }

  /** Kod gonderme uclarinda 429 gonderim siniridir; kalan bekleme suresi varsa tasinir. */
  function otpGonderAl<T>(sonuc: { data?: T; error?: unknown; response: Response }): T {
    try {
      return veriAl(sonuc);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === 'cok_istek') {
        throw new ApiHata('otp_gonderim_siniri', e.message, {
          durum: e.durum ?? 429,
          detay: { beklemeSn: beklemeSnOku(sonuc.response, sonuc.error) },
        });
      }
      throw e;
    }
  }

  /** E-posta yoluna ozgu hata: izin listesi mesaji telefon numarasindan soz etmemeli. */
  function epostaHatasi(e: unknown): unknown {
    if (e instanceof ApiHata && e.kod === 'giris_izinli_degil') {
      return new ApiHata('giris_izinli_degil_eposta', e.message, {
        ...(e.durum !== undefined ? { durum: e.durum } : {}),
      });
    }
    return e;
  }

  /** Etkin kurum: ogretmen/yonetici uclari yolda `kurum_id` ister. */
  function etkinKurum(): string {
    if (!aktif) throw new ApiHata('bulunamadi', undefined, { durum: 404 });
    return aktif.kurumId;
  }

  /** Kendi oturumu sonlandiginda yerel belirtec ve baglam silinir. */
  async function yerelOturumuKapat(): Promise<void> {
    aktif = null;
    uyelikOnbellek = [];
    await depo.sil();
  }

  function uyelikCevir(u: ApiUyelik): Uyelik {
    return {
      uyelikId: u.uyelik_id,
      kurumId: u.kurum_id,
      kurumAd: u.kurum_ad ?? '',
      kurumTur: u.kurum_tur ?? null,
      rol: u.rol,
    };
  }

  const operasyon = operasyonAdaptorleri({ yetkili, etkinKurum, veriAl });
  const ogrenme = ogrenmeAdaptoru({ yetkili, etkinKurum, veriAl });
  const gunlukSoru = gunlukSoruAdaptoru({ yetkili, etkinKurum, veriAl });
  const degerlendirme = degerlendirmeAdaptoru({ yetkili, etkinKurum, veriAl });
  const kayit = kayitAdaptoru({ yetkili, etkinKurum, veriAl });
  const soru = soruAdaptoru({ yetkili, etkinKurum, veriAl });
  const medya = medyaAdaptoru({ medya: medyaIstemcisi, veriAl });
  const motivasyon = motivasyonAdaptoru({
    motivasyon: motivasyonIstemcisi,
    yetkili,
    etkinKurum,
    veriAl,
  });

  const bildirim = bildirimAdaptoru({
    bildirim: bildirimIstemcisi,
    hesap: yetkili,
    etkinKurum,
    veriAl,
  });
  const abonelik = abonelikAdaptoru({ yetkili, ham, etkinKurum, veriAl });

  return {
    ...operasyon,
    ogrenme,
    gunlukSoru,
    degerlendirme,
    kayit,
    soru,
    medya,
    motivasyon,
    bildirim,
    abonelik,
    auth: {
      async otpIste(telefon) {
        otpGonderAl(await ham.POST('/auth/otp/gonder', { body: { telefon } }));
        // Api yeniden gonderme bekleme suresi dondurmez; istemci tarafi sabit bekleme.
        return { yenidenGondermeSn: 30 };
      },

      async otpDogrula(telefon, kod) {
        const d = otpAl(await ham.POST('/auth/otp/dogrula', { body: { telefon, kod } }));
        aktif = null;
        uyelikOnbellek = [];
        // Erisim belirteci tembel alinir (`erisimBitis: 0` -> ilk istekte `/auth/token`).
        await depo.yaz({ erisim: '', yenileme: d.oturum_belirteci, erisimBitis: 0 });
      },

      async girisYontemleri() {
        // Ulasilamazsa e-posta secenegi gosterilmez; telefon girisi her zaman vardir.
        try {
          const d = veriAl(await ham.GET('/auth/yontemler'));
          return { eposta: d.eposta };
        } catch {
          return { eposta: false };
        }
      },

      async epostaOtpIste(eposta) {
        try {
          otpGonderAl(await ham.POST('/auth/eposta-otp/gonder', { body: { eposta } }));
        } catch (e) {
          throw epostaHatasi(e);
        }
        return { yenidenGondermeSn: 30 };
      },

      async epostaOtpDogrula(eposta, kod) {
        let d;
        try {
          d = otpAl(await ham.POST('/auth/eposta-otp/dogrula', { body: { eposta, kod } }));
        } catch (e) {
          throw epostaHatasi(e);
        }
        aktif = null;
        uyelikOnbellek = [];
        await depo.yaz({ erisim: '', yenileme: d.oturum_belirteci, erisimBitis: 0 });
      },

      async oturumBilgisi(): Promise<OturumBilgisi> {
        if (!(await depo.oku())) throw new ApiHata('yetkisiz', undefined, { durum: 401 });
        // `/v1/hesap/ben` ve `rizalar/guncel` riza kontrolunden muaf; `uyeliklerim` degil
        // (onay oncesi 403 riza_gerekli doner), bu yuzden uyelikler `ben` yanitindan okunur.
        const [ben, riza] = await Promise.all([
          yetkili.GET('/v1/hesap/ben'),
          yetkili.GET('/v1/hesap/rizalar/guncel'),
        ]);
        const b = veriAl(ben);
        const r = veriAl(riza);
        uyelikOnbellek = b.uyelikler.filter((u) => u.durum === 'aktif');
        const metin = r.metinler.find((m) => m.tur === 'kvkk_aydinlatma') ?? r.metinler[0];
        const bekleyen = r.metinler.filter((m) => !m.kabul_edildi);
        const guncelSurum = metin?.surum ?? '';
        return {
          kullanici: {
            id: b.kullanici.id,
            adSoyad: b.kullanici.gorunen_ad ?? '',
            telefon: b.kullanici.telefon_e164 ?? '',
          },
          uyelikler: uyelikOnbellek.map(uyelikCevir),
          kvkk: {
            guncelSurum,
            kabulEdilenSurum: r.onay_gerekli ? null : guncelSurum,
            metinler: bekleyen.map(rizaMetniCevir),
          },
        };
      },

      async kvkkMetinleri() {
        const r = veriAl(await yetkili.GET('/v1/hesap/rizalar/guncel'));
        return r.metinler.filter((m) => !m.kabul_edildi).map(rizaMetniCevir);
      },

      async kvkkKabulEt() {
        // Surum parametresi bilgi amaclidir; kabul edilecek metinler sunucudan taze okunur.
        const r = veriAl(await yetkili.GET('/v1/hesap/rizalar/guncel'));
        for (const metin of r.metinler.filter((m) => !m.kabul_edildi)) {
          veriAl(
            await yetkili.POST('/v1/hesap/rizalar', {
              body: { riza_metni_id: metin.id, karar: 'kabul', kaynak },
            }),
          );
        }
      },

      async uyelikSec(uyelikId): Promise<UyelikBaglami> {
        let hedef = uyelikOnbellek.find((u) => u.uyelik_id === uyelikId);
        if (!hedef) {
          const b = veriAl(await yetkili.GET('/v1/hesap/ben'));
          uyelikOnbellek = b.uyelikler.filter((u) => u.durum === 'aktif');
          hedef = uyelikOnbellek.find((u) => u.uyelik_id === uyelikId);
        }
        if (!hedef) throw new ApiHata('bulunamadi', undefined, { durum: 404 });

        const oturum = await depo.oku();
        if (!oturum) throw new ApiHata('yetkisiz', undefined, { durum: 401 });
        const d = veriAl(
          await ham.POST('/auth/token', {
            headers: { Authorization: `Bearer ${oturum.yenileme}` },
            body: { kurum_id: hedef.kurum_id, uyelik_id: hedef.uyelik_id },
          }),
        );
        aktif = { kurumId: hedef.kurum_id, uyelikId: hedef.uyelik_id };
        await depo.yaz({
          erisim: d.access_token,
          yenileme: d.oturum_belirteci ?? oturum.yenileme,
          erisimBitis: simdi() + d.expires_in * 1000,
        });

        const rol = d.rol ?? hedef.rol;
        const uyelik = uyelikCevir({ ...hedef, rol });
        if (!mobilRolMu(rol)) return { uyelik, moduller: {}, vurgu: null };

        const tum = veriAl(await yetkili.GET('/v1/hesap/modul-ayarlari/etkin-tumu'));
        const moduller: ModulDurumu = Object.fromEntries(
          MODUL_KODLARI.map((kodu) => [kodu, tum.moduller[kodu] === true] as const),
        );
        // Kurum vurgu rengi icin api'de henuz alan yok.
        return { uyelik, moduller, vurgu: null };
      },

      async oturumVarMi() {
        return (await depo.oku()) !== null;
      },

      etkinBaglamiAyarla(baglam) {
        aktif = baglam;
      },

      async cikis() {
        try {
          const b = await depo.oku();
          if (b) {
            // En iyi caba: sunucu tarafi iptal basarisiz olsa da yerel oturum kapanir.
            await ham
              .POST('/auth/cikis', {
                headers: { Authorization: `Bearer ${b.yenileme}` },
                body: BOS_GOVDE,
              })
              .catch(() => undefined);
          }
        } finally {
          aktif = null;
          uyelikOnbellek = [];
          await depo.sil();
        }
      },
    },

    hesap: {
      async sinifKoduKatil(kod) {
        return katilimIstegiCevir(
          veriAl(await yetkili.POST('/v1/hesap/sinif-kodu/katil', { body: { kod } })),
        );
      },
      async sinifKoduIsteklerim() {
        const d = veriAl(await yetkili.GET('/v1/hesap/sinif-kodu/istekler'));
        return d.istekler.map(katilimIstegiCevir);
      },
      async sinifKoduIstegiIptal(istekId) {
        veriAl(
          await yetkili.POST('/v1/hesap/sinif-kodu/istekler/{istek_id}/iptal', {
            params: { path: { istek_id: istekId } },
            body: BOS_GOVDE,
          }),
        );
      },

      async sinifBekleyenleri() {
        const kurumId = etkinKurum();
        const gruplar: { id: string; ad: string; uyeSayisi: number }[] = [];
        let imlec: string | undefined;
        for (let sayfa = 0; sayfa < 10; sayfa++) {
          const d = veriAl(
            await yetkili.GET('/v1/hesap/kurumlar/{kurum_id}/gruplar', {
              params: {
                path: { kurum_id: kurumId },
                query: { tur: 'sinif', durum: 'aktif', ...(imlec ? { imlec } : {}) },
              },
            }),
          );
          for (const g of d.gruplar) gruplar.push({ id: g.id, ad: g.ad, uyeSayisi: g.uye_sayisi });
          if (!d.sonraki_imlec) break;
          imlec = d.sonraki_imlec;
        }
        return Promise.all(
          gruplar.map(async (grup) => {
            const d = veriAl(
              await yetkili.GET(
                '/v1/hesap/kurumlar/{kurum_id}/gruplar/{grup_id}/katilim-istekleri',
                {
                  params: {
                    path: { kurum_id: kurumId, grup_id: grup.id },
                    query: { durum: 'bekliyor', limit: 200 },
                  },
                },
              ),
            );
            const istekler: GrupKatilimIstegi[] = d.istekler.map((i) => ({
              id: i.id,
              grupId: i.grup_id,
              kullaniciId: i.kullanici_id,
              gorunenAd: i.gorunen_ad ?? '',
              olusturma: i.created_at,
            }));
            return { grup, istekler };
          }),
        );
      },
      async katilimIstegiOnayla(grupId, istekId) {
        veriAl(
          await yetkili.POST(
            '/v1/hesap/kurumlar/{kurum_id}/gruplar/{grup_id}/katilim-istekleri/{istek_id}/onayla',
            {
              params: { path: { kurum_id: etkinKurum(), grup_id: grupId, istek_id: istekId } },
              body: BOS_GOVDE,
            },
          ),
        );
      },
      async katilimIstegiReddet(grupId, istekId) {
        veriAl(
          await yetkili.POST(
            '/v1/hesap/kurumlar/{kurum_id}/gruplar/{grup_id}/katilim-istekleri/{istek_id}/reddet',
            {
              params: { path: { kurum_id: etkinKurum(), grup_id: grupId, istek_id: istekId } },
              body: BOS_GOVDE,
            },
          ),
        );
      },
      async katilimKodu(grupId) {
        const sonuc = await yetkili.GET(
          '/v1/hesap/kurumlar/{kurum_id}/gruplar/{grup_id}/katilim-kodu',
          { params: { path: { kurum_id: etkinKurum(), grup_id: grupId } } },
        );
        // Etkin kod yoksa api 200 ve null doner: hata degil, "kod yok" (eski surumdeki 404 de ayni sayilir).
        if (sonuc.response.status === 404) return null;
        const kod = veriAl(sonuc);
        return kod ? katilimKoduCevir(kod) : null;
      },
      async katilimKoduYenile(grupId) {
        return katilimKoduCevir(
          veriAl(
            await yetkili.POST('/v1/hesap/kurumlar/{kurum_id}/gruplar/{grup_id}/katilim-kodu', {
              params: { path: { kurum_id: etkinKurum(), grup_id: grupId } },
              body: {},
            }),
          ),
        );
      },

      async davetKabul(belirtec) {
        const d = veriAl(await yetkili.POST('/v1/hesap/davetler/kabul', { body: { belirtec } }));
        return { kurumId: d.kurum_id, uyelikId: d.uyelik_id, rol: d.rol };
      },

      async adGuncelle(ad) {
        const d = veriAl(await yetkili.PATCH('/v1/hesap/ben', { body: { gorunen_ad: ad } }));
        return d.gorunen_ad ?? ad;
      },

      async oturumlar() {
        const d = veriAl(await yetkili.GET('/v1/hesap/oturumlar'));
        return d.oturumlar.map((o): OturumKaydi => ({
          id: o.id,
          olusturma: o.created_at,
          sonKullanim: o.son_kullanim_at,
          cihaz: o.cihaz,
          ipMaskeli: o.ip_maskeli,
          buOturum: o.bu_oturum,
        }));
      },
      async oturumSonlandir(oturumId, buOturum) {
        veriAl(
          await yetkili.DELETE('/v1/hesap/oturumlar/{oturum_id}', {
            params: { path: { oturum_id: oturumId } },
            body: BOS_GOVDE,
          }),
        );
        if (buOturum) await yerelOturumuKapat();
        return { kendiOturumuKapandi: buOturum };
      },
      async oturumlariKapat(mevcutHaric) {
        const d = veriAl(
          await yetkili.POST('/v1/hesap/oturumlar/tumunu-kapat', {
            body: { mevcut_haric: mevcutHaric },
          }),
        );
        if (!mevcutHaric) await yerelOturumuKapat();
        return { kapatilan: d.kapatilan, kendiOturumuKapandi: !mevcutHaric };
      },

      async silmeDurumu() {
        const d = veriAl(await yetkili.GET('/v1/hesap/ben/silme-talebi'));
        return {
          talep: d.talep ? silmeTalebiCevir(d.talep) : null,
          sogumaGun: d.soguma_gun,
          engeller: d.engeller.map((e) => ({
            kurumId: e.kurum_id,
            kurumAd: e.kurum_ad,
            digerUyeSayisi: e.diger_uye_sayisi,
          })),
          dogrulamaYontemleri: d.dogrulama_yontemleri,
        } satisfies SilmeDurumu;
      },
      async silmeKoduGonder(yontem = 'otp') {
        // Adres/numara gonderilmez: kod her zaman oturumdaki kullanicinin kendi dogrulanmis adresine gider.
        // Telefon (varsayilan) akisi govdesiz kalir; yalniz e-posta yontemi govde tasir.
        const d = otpGonderAl(
          await yetkili.POST(
            '/v1/hesap/ben/silme-talebi/kod-gonder',
            // Gövde şeması null kabul eder (tip `body` zorunlu); telefon akışında gövde hiç gönderilmez.
            { body: (yontem === 'otp' ? undefined : { yontem }) as { yontem: typeof yontem } },
          ),
        );
        return { gecerlilikSn: d.gecerlilik_sn };
      },
      async silmeTalebiAc(dogrulama) {
        const sonuc = await yetkili.POST('/v1/hesap/ben/silme-talebi', {
          body: { dogrulama, kaynak },
        });
        // Yanlis kod/parola 401 `kod_gecersiz` doner; ama oturum dusmus DEGILDIR: `yetkisiz`a
        // cevrilirse uygulama kullaniciyi cikisa yollar.
        const govde: unknown = (sonuc as { error?: unknown }).error;
        if (sonuc.response.status === 401 && hataGovdesiMi(govde)) {
          if (govde.error.code === 'kod_gecersiz') {
            throw new ApiHata('otp_gecersiz', govde.error.message, {
              durum: 401,
              ayrinti: 'kod_gecersiz',
            });
          }
        }
        return silmeTalebiCevir(otpAl(sonuc).talep);
      },
      async silmeTalebiGeriAl() {
        // Govdesiz DELETE: `content-type` gonderilmez (acik bos govde de verilmez).
        const d = veriAl(await yetkili.DELETE('/v1/hesap/ben/silme-talebi'));
        return silmeTalebiCevir(d.talep);
      },
      async verilerimiIndir() {
        const d = veriAl(await yetkili.GET('/v1/hesap/ben/verilerim'));
        const gun = new Date(simdi()).toISOString().slice(0, 10);
        return {
          dosyaAdi: `kopru-verilerim-${gun}.json`,
          icerik: JSON.stringify(d, null, 2),
          eksikServisler: d.eksik_servisler,
        };
      },
    },

    // Ders/odev/motivasyon uclari henuz yok (faz 1 sonraki bloklar): bos durum doner.
    veri: {
      async ogretmenBugun() {
        if (!(await depo.oku())) throw new ApiHata('yetkisiz', undefined, { durum: 401 });
        return { dersler: [], bekleyenSorular: [] };
      },
      async ogrenciBugun() {
        if (!(await depo.oku())) throw new ApiHata('yetkisiz', undefined, { durum: 401 });
        return {
          seri: 0,
          gorevler: [],
          karakter: {
            ad: 'Közü',
            tur: 'kivilcim',
            asama: 1,
            seviye: 1,
            varyant: 0,
            beceriler: { sayisal: 0, sozel: 0, fen: 0, sosyal: 0, dil: 0 },
            uykulu: false,
          },
        };
      },
    },
  };
}
