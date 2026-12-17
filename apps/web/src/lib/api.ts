import { t, type MessageKey } from '@kopru/i18n';
import type { z } from 'zod';

import { hataSema } from '@/oturum/tipler';

/** BFF'den veya `api`dan donen, kullaniciya gosterilebilir hata. */
export class UygulamaHatasi extends Error {
  constructor(
    public readonly durum: number,
    public readonly kod: string,
    mesaj: string,
    public readonly istekId?: string,
    /** `api` hata govdesindeki `details` (ornegin `ders_cakismasi` icin `cakisanlar`). */
    public readonly detaylar?: unknown,
  ) {
    super(mesaj);
    this.name = 'UygulamaHatasi';
  }
}

const bilinenKodlar = new Set([
  'otp_gecersiz',
  'otp_deneme_asildi',
  'telefon_gecersiz',
  'giris_izinli_degil',
  'giris_izinli_degil_eposta',
  'eposta_gecersiz',
  'eposta_girisi_kapali',
  'eposta_gonderilemedi',
  'cok_fazla_istek',
  'yetkisiz',
  'riza_gerekli',
  'modul_kapali',
  'izin_yok',
  'abonelik_gerekli',
  'kurum_askida',
  'plan_limiti',
  'plan_bulunamadi',
  'etkin_abonelik_yok',
  'magaza_uzerinden_yonetilir',
  'abonelik_baska_kanalda',
  'abonelik_zaten_aktif',
  'fatura_bilgisi_gerekli',
  'odeme_kanali_kapali',
  'ag',
  'bulunamadi',
  'davet_gecersiz',
  'davet_hedef_uyusmuyor',
  'kurum_acma_kapali',
  'davet_beklemiyor',
  'yeniden_gonderilemez',
  'gonderim_siniri_asildi',
  'zaten_uye',
  'uyelik_askida',
  'kapasite_dolu',
  'grup_arsivde',
  'atama_cakisiyor',
  'kod_gecersiz',
  'kod_kullanim_doldu',
  'grup_sinif_degil',
  'istek_beklemiyor',
  'gecersiz_telefon',
  'dogrulama_hatasi',
  'taklit_salt_okunur',
  'cakisma',
]);

const operasyonKodlari = new Set([
  'ders_cakismasi',
  'surum_cakismasi',
  'ogretmen_gerekli',
  'ogretmen_gecersiz',
  'brans_gerekli',
  'iptal_kaynagi_gecersiz',
  'ders_planli_degil',
  'ders_seride_degil',
  'tarih_degisikligi_yalniz_bu',
  'ders_henuz_baslamadi',
  'ders_iptal_edildi',
  'yoklama_kilitli',
  'ogrenci_katilimci_degil',
  'idempotency_anahtar_cakismasi',
  'tamamlanmis_ders_yalniz_bu',
  'paket_kullanilmis',
  'paket_iptal_edilmis',
  'tahsilat_iptal_edilmis',
  'istek_cakismasi',
  'makbuz_no_kullanimda',
  'tarife_cakisiyor',
  'odeme_gecersiz',
  'ogrenci_degil',
  'paket_arsivde',
  'ogrenci_modeli_paket_degil',
]);

const ogrenmeKodlari = new Set([
  'global_konu_yazilamaz',
  'konu_ust_gecersiz',
  'brans_gecersiz',
  'surum_bulunamadi',
  'surum_yayinlanmamis',
  'kapsam_gecersiz',
  'odev_taslak_degil',
  'odev_yayinda_degil',
  'odev_kapali',
  'teslim_durumu_gecersiz',
  'inceleme_durumu_gecersiz',
  'hedef_gecersiz',
  'plan_kilitli',
  'plan_zaten_var',
  'plan_dolu',
  'hafta_pazartesi_degil',
  'gun_hafta_disinda',
  'gorev_silinemez',
  'gorev_zaten_devredildi',
  'devretme_durumu_gecersiz',
  'hedef_gun_gecersiz',
  'global_kural_yazilamaz',
  'kural_kullanimda',
  'kural_kodu_var',
  'deneme_bolum_gecersiz',
  'ogrenci_deneme_girisi_kapali',
  'deneme_onay_durumu_gecersiz',
  'deneme_zaten_var',
  'toplu_giris_hatali',
  'excel_gecersiz',
  'deneme_kurali_gerekli',
]);

const kayitKodlari = new Set([
  'kaynak_url_gecersiz',
  'kaynak_alici_gecersiz',
  'kaynak_sifreleme_yapilandirilmamis',
  'kaynak_sorun_zaten_acik',
  'kaynak_ders_iptal',
  'kaynak_suresi_gecmis',
  'kaynak_konu_gecersiz',
  'geri_bildirim_ders_bitmedi',
  'geri_bildirim_yoklama_uygun_degil',
  'geri_bildirim_guncelleme_suresi_doldu',
]);

const soruKodlari = new Set([
  'kota_asildi',
  'depolama_kotasi_asildi',
  'brans_gecersiz',
  'dosya_hazir_degil',
  'dosya_gecersiz',
  'dosya_islenemedi',
  'dosya_zaten_bagli',
  'kaynak_dosya_gecersiz',
  'konu_gecersiz',
  'soru_durumu_gecersiz',
  'takip_limiti_asildi',
  'masa_ustlenildi',
  'cevap_bos',
  'ses_cok_uzun',
  'masa_var',
]);

/** Gunluk soru takibi: bu koda ozgu mesajlar `gunlukSoru.hata.*` altindadir. */
const gunlukSoruKodlari = new Set([
  'kayit_duzenlenemez',
  'soru_toplami_gecersiz',
  'gun_gecersiz',
  'kaynak_testi_gecersiz',
  'plan_gorevi_gecersiz',
  'kaynak_testi_kullanimda',
  'gorev_hedefi_gecersiz',
]);

/** Ogretmen degerlendirmeleri ve onerilen kaynaklar: bu koda ozgu mesajlar `degerlendirme.hata.*` altindadir. */
const degerlendirmeKodlari = new Set([
  'degerlendirme_duzenlenemez',
  'degerlendirme_geri_cekildi',
  'donem_gecersiz',
  'kaynak_gecersiz',
]);

/** Hata kodunu Turkce, eyleme yonelik metne cevirir; bilinmeyen kodda genel mesaj. */
export function hataMesaji(hata: unknown): string {
  if (hata instanceof UygulamaHatasi && hata.kod === 'hizmet_kullanilamiyor') return t('hata.ag');
  if (hata instanceof UygulamaHatasi && gunlukSoruKodlari.has(hata.kod)) {
    return t(`gunlukSoru.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && degerlendirmeKodlari.has(hata.kod)) {
    return t(`degerlendirme.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && operasyonKodlari.has(hata.kod)) {
    return t(`operasyon.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && kayitKodlari.has(hata.kod)) {
    return t(`kayitGeriBildirim.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && soruKodlari.has(hata.kod)) {
    return t(`soruSor.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && ogrenmeKodlari.has(hata.kod)) {
    return t(`ogrenme.hata.${hata.kod}` as MessageKey);
  }
  if (hata instanceof UygulamaHatasi && bilinenKodlar.has(hata.kod)) {
    return t(`hata.${hata.kod}` as MessageKey);
  }
  return t('ortak.hataGenel');
}

/** Abonelik/askı hatası geldiğinde `window`a yayılan olay (kurum geneli afiş ve pencereler dinler). */
export const ABONELIK_HATA_OLAYI = 'kopru:abonelik-hatasi';
export const ABONELIK_HATA_KODLARI = ['plan_limiti', 'abonelik_gerekli', 'kurum_askida'] as const;
export interface AbonelikHataOlayi {
  kod: (typeof ABONELIK_HATA_KODLARI)[number];
  detaylar: unknown;
}

function abonelikHatasiniYay(kod: string, detaylar: unknown): void {
  if (typeof window === 'undefined') return;
  if (!(ABONELIK_HATA_KODLARI as readonly string[]).includes(kod)) return;
  window.dispatchEvent(
    new CustomEvent<AbonelikHataOlayi>(ABONELIK_HATA_OLAYI, {
      detail: { kod: kod as AbonelikHataOlayi['kod'], detaylar },
    }),
  );
}

/**
 * Taklit modunda (ADR 0013) durum degistiren BFF istekleri sunucuya gitmeden reddedilir. Esas guvence `api`dedir
 * (taklit belirteciyle GET disi her istek 403); bu, kullaniciya hizli ve anlasilir geri bildirim verir.
 */
let taklitModu = false;
export function taklitModunuAyarla(acik: boolean): void {
  taklitModu = acik;
}
const TAKLITTE_SERBEST_YOLLAR = ['/api/oturum/yenile', '/api/taklit/', '/api/oturum/cikis'];

/** Same-origin BFF istegi. Hata govdesini `UygulamaHatasi`na cevirir. */
export async function bffIstek<S extends z.ZodType>(
  yol: string,
  secenekler: {
    yontem?: string;
    govde?: unknown;
    belirtec?: string | null;
    sema?: S;
    basliklar?: Record<string, string>;
  } = {},
): Promise<S extends z.ZodType ? z.output<S> : undefined> {
  const yontem = secenekler.yontem ?? (secenekler.govde === undefined ? 'GET' : 'POST');
  if (taklitModu && yontem !== 'GET' && !TAKLITTE_SERBEST_YOLLAR.some((o) => yol.startsWith(o))) {
    throw new UygulamaHatasi(403, 'taklit_salt_okunur', t('hata.taklit_salt_okunur'));
  }
  let yanit: Response;
  try {
    yanit = await fetch(yol, {
      method: yontem,
      headers: {
        ...(secenekler.basliklar ?? {}),
        ...(secenekler.govde === undefined ? {} : { 'content-type': 'application/json' }),
        ...(secenekler.belirtec ? { authorization: `Bearer ${secenekler.belirtec}` } : {}),
      },
      ...(secenekler.govde === undefined ? {} : { body: JSON.stringify(secenekler.govde) }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new UygulamaHatasi(0, 'ag', t('hata.ag'));
  }

  if (!yanit.ok) {
    const ham: unknown = await yanit.json().catch(() => null);
    const govde = hataSema.safeParse(ham);
    if (govde.success) {
      const { code, message, requestId, details } = govde.data.error;
      abonelikHatasiniYay(code, details);
      throw new UygulamaHatasi(yanit.status, code, message, requestId, details);
    }
    throw new UygulamaHatasi(yanit.status, 'sunucu_hatasi', t('ortak.hataGenel'));
  }

  if (!secenekler.sema) return undefined as never;
  return secenekler.sema.parse(await yanit.json()) as never;
}
