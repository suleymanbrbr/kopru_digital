import { EnvError, type YerTutucuAdi } from './env.js';

/**
 * Uretim yapilandirma denetimi (fail-fast): `NODE_ENV=production` iken yer tutucu/sahte/gelistirme degerleriyle
 * sessizce acilmayi engeller. Her servis kendi kural listesini verir; tum ihlaller TEK hatada listelenir.
 *
 * Iki tur ihlal vardir:
 * - Guvenlik (varsayilan): dev sirri, sahte odeme, bos platform IP listesi... `URETIM_YER_TUTUCU_IZINLI` ile ASLA atlanamaz.
 * - Yer tutucu saglayici (`yerTutucu` dolu): gercek hesap henuz yokken `log` ile acilma (SMS, e-Arsiv, push, e-posta).
 *   Adi `URETIM_YER_TUTUCU_IZINLI` icinde olan kabul edilir ama acilista yuksek sesli `warn` ve `/health` alani uretir.
 */
export interface UretimKurali {
  /** true: kural ihlal edilmis. */
  ihlal: boolean;
  /** Hata mesajinda gorunen ortam degiskeni (servis oneksiz ad). */
  degisken: string;
  /** Turkce aciklama: ne yanlis, ne yapilmali. */
  mesaj: string;
  /** Verilirse bu ihlal izin listesindeki ada gore yer tutucu olarak kabul edilebilir. */
  yerTutucu?: YerTutucuAdi;
}

export interface UretimDenetimiGirdisi {
  NODE_ENV: 'development' | 'test' | 'production';
  URETIM_YER_TUTUCU_IZINLI: readonly string[];
}

/**
 * Kurallari denetler. Uretim disinda hicbir sey yapmaz (`[]` doner). Uretimde guvenlik ihlali ya da izinsiz
 * yer tutucu varsa HEPSINI listeleyen bir `EnvError` firlatir; aksi halde izinle kabul edilen yer tutucu adlarini
 * (sirali, tekil) dondurur.
 */
export function uretimYapilandirmasiniDenetle(
  env: UretimDenetimiGirdisi,
  kurallar: readonly UretimKurali[],
): YerTutucuAdi[] {
  if (env.NODE_ENV !== 'production') return [];
  const hatalar: string[] = [];
  const kabul = new Set<YerTutucuAdi>();
  for (const kural of kurallar) {
    if (!kural.ihlal) continue;
    if (kural.yerTutucu && env.URETIM_YER_TUTUCU_IZINLI.includes(kural.yerTutucu)) {
      kabul.add(kural.yerTutucu);
      continue;
    }
    hatalar.push(
      kural.yerTutucu
        ? `${kural.degisken}: ${kural.mesaj} (bilerek kabul edilecekse URETIM_YER_TUTUCU_IZINLI=${kural.yerTutucu})`
        : `${kural.degisken}: ${kural.mesaj}`,
    );
  }
  if (hatalar.length > 0) throw new EnvError(hatalar);
  return [...kabul].sort();
}

/** Tum HTTP servisleri ve worker'lar icin ortak kurallar (AUTH_ENABLED zaten ortak semada denetlenir). */
export function ortakUretimKurallari(env: { TRUST_PROXY: readonly string[] }): UretimKurali[] {
  return [
    {
      ihlal: env.TRUST_PROXY.length === 0,
      degisken: 'TRUST_PROXY',
      mesaj:
        "üretimde Kamal ağı alt ağı (IP/CIDR) verilmeli; boşsa istemci IP'si ve hız sınırları proxy IP'sine çöker (ADR 0009)",
    },
  ];
}

const YEREL_ANA_MAKINELER = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);

/** Adres (URL) yerel makineyi gosteriyor mu? Gecersiz URL `false` (sema zaten dogrular). */
export function yerelAdresMi(adres: string | undefined): boolean {
  if (!adres) return false;
  try {
    return YEREL_ANA_MAKINELER.has(new URL(adres).hostname);
  } catch {
    return false;
  }
}

/** Izin listesiyle kabul edilen her yer tutucu icin yuksek sesli `warn` yazar. Kisisel veri icermez. */
export function yerTutucuUyarilariniYaz(
  log: { warn: (nesne: Record<string, unknown>, mesaj: string) => void },
  yerTutucular: readonly string[] | undefined,
): void {
  for (const saglayici of yerTutucular ?? []) {
    log.warn(
      { yer_tutucu: saglayici },
      `ÜRETİMDE YER TUTUCU SAĞLAYICI AKTİF (${saglayici}): gerçek gönderim yapılmıyor; URETIM_YER_TUTUCU_IZINLI ile bilerek kabul edildi`,
    );
  }
}
