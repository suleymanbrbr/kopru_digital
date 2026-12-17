import {
  createEnvSchema,
  gecerliProxyAdresi,
  loadEnv,
  ortakUretimKurallari,
  uretimYapilandirmasiniDenetle,
  yerelAdresMi,
  type UretimDurumu,
  type UretimKurali,
} from '@kopru/service-kit';
import { z } from 'zod';

import { OTP_UZUNLUK } from './otp-sabitleri.js';

export const serviceName = 'api';

const base = createEnvSchema({ defaultPort: 4000 });

const devSecret = 'dev-only-secret-change-me-0123456789abcdef';
/** `.env.example`deki gelistirme anahtari: uretimde kullanilirsa sifreli parolalar herkesce cozulur. */
const devKaynakParolaAnahtari = '3p+O6VwOWiCQLYoyrCe9w/HPIFGaYewkci2CI4WCK2c=';

/** api'ye ozel ortam degiskenleri (taban: service-kit ortak semasi). */
export const envSchema = base.safeExtend({
  // api kimlik dogrulamasinin sahibidir: varsayilan acik.
  AUTH_ENABLED: z.stringbool().default(true),
  /** `api_sistem` rolu baglantisi (BYPASSRLS). Yalnizca withSistem() kullanir. */
  DATABASE_SISTEM_URL: z.string().min(1).optional(),
  /** Herkese acik taban adres (Better Auth baseURL, JWT iss varsayilani). */
  PUBLIC_URL: z.url().default('http://localhost:4000'),
  /** Web uygulamasinin taban adresi; davet baglantilari `${WEB_URL}/davet/<belirtec>` olur. */
  WEB_URL: z.url().default('http://localhost:3000'),
  /** Better Auth imza sirri ve JWKS ozel anahtar sifreleme anahtarinin kaynagi. */
  BETTER_AUTH_SECRET: z.string().min(32).default(devSecret),
  /**
   * `log`: OTP kodu loga yazilir (yalnizca gelistirme). `demo`: SMS gonderilmez; izin listesindeki numaralar
   * icin `DEMO_GIRIS_KODU` gecerli OTP olur (`GIRIS_IZIN_LISTESI=zorunlu` ve `DEMO_GIRIS_KODU` zorunlu).
   * Gercek saglayici bildirim ile gelir.
   */
  SMS_SAGLAYICI: z.enum(['log', 'demo']).default('log'),
  /**
   * `kapali` (varsayilan): her gecerli numara OTP isteyebilir. `zorunlu`: OTP istegi ve dogrulamasi yalniz izin
   * listesindeki numaralar icin (`GIRIS_IZINLI_TELEFONLAR` ortam tohumu + `hesap.giris_izinleri` tablosu); digerleri
   * `403 giris_izinli_degil`.
   */
  GIRIS_IZIN_LISTESI: z.enum(['kapali', 'zorunlu']).default('kapali'),
  /** Virgulle ayrilmis E.164 numaralar: izin listesinin ortam tohumu (ilk acilis; sonra panelden eklenir). */
  GIRIS_IZINLI_TELEFONLAR: z
    .string()
    .default('')
    .transform((v, ctx) => {
      const sonuc: string[] = [];
      for (const ham of v.split(',')) {
        const girdi = ham.trim();
        if (girdi.length === 0) continue;
        // Yalniz kesin E.164 (+90 icin cep bicimi): panelden eklenenler gibi normallestirilmez, hata erken gorulur.
        if (
          !/^\+[1-9][0-9]{7,14}$/.test(girdi) ||
          (girdi.startsWith('+90') && !/^\+905[0-9]{9}$/.test(girdi))
        ) {
          ctx.addIssue({
            code: 'custom',
            message: 'GIRIS_IZINLI_TELEFONLAR yalnız geçerli telefon numaraları içermeli (E.164)',
          });
          return z.NEVER;
        }
        if (!sonuc.includes(girdi)) sonuc.push(girdi);
      }
      return sonuc;
    }),
  /** `SMS_SAGLAYICI=demo` iken izin listesindeki numaralarin sabit OTP'si (sir). OTP uzunlugunda rakam. */
  DEMO_GIRIS_KODU: z
    .string()
    .regex(
      new RegExp(`^[0-9]{${String(OTP_UZUNLUK)}}$`),
      `DEMO_GIRIS_KODU ${String(OTP_UZUNLUK)} haneli rakam olmalı`,
    )
    .optional(),
  /**
   * Kurumu kim acar (ADR 0012). `platform`: `POST /v1/hesap/kurumlar` 403 `kurum_acma_kapali` verir; kurumu yalniz
   * platform yoneticisi acar (admin paneli). `herkes`: giris yapmis her kullanici kendi kurumunu kurabilir.
   * Verilmezse: `NODE_ENV=production` icin `platform`, digerlerinde (gelistirme, test) `herkes`.
   */
  KURUM_ACMA: z.enum(['platform', 'herkes']).optional(),
  /** `log`: e-posta gonderilmez, yalnizca iliski kimligi loglanir. `smtp`: SMTP_HOST ile gonderir. */
  EPOSTA_SAGLAYICI: z.enum(['log', 'smtp']).default('log'),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  /** true: dogrudan TLS (465). false: STARTTLS varsa kullanilir. */
  SMTP_SECURE: z.stringbool().default(false),
  /** Gonderen adresi (From). */
  EPOSTA_GONDEREN: z.string().min(3).default('Köprü <no-reply@kopru.local>'),
  /**
   * Ders kaydi parolalarini AES-256-GCM ile sifreleyen anahtar: 32 bayt, base64
   * (`openssl rand -base64 32`). Yoksa api acilir, parola yazilirken/okunurken 503 doner.
   * Modul bunu `process.env`den okur (`API_KAYNAK_PAROLA_ANAHTARI` ya da `KAYNAK_PAROLA_ANAHTARI`).
   */
  KAYNAK_PAROLA_ANAHTARI: z.string().min(1).optional(),
  /**
   * `medya` servisinin taban adresi (ic uc `POST /ic/okuma-adresleri`, servis JWT'si). Tanimli degilse soru
   * ve mesaj ekleri adressiz doner (`adres_alinamadi: true`).
   */
  MEDYA_URL: z.url().optional(),
  /** KVKK veri disa aktarma: diger servislerin taban adresleri (`POST /ic/kvkk/veri`, servis JWT'si). */
  MOTIVASYON_URL: z.url().optional(),
  BILDIRIM_URL: z.url().optional(),
  /** `bildirim` ic cagrisinin (duyuru ek yetkisi) zaman asimi (ms). */
  BILDIRIM_ZAMAN_ASIMI_MS: z.coerce.number().int().min(100).max(30_000).default(2000),
  KVKK_SERVIS_ZAMAN_ASIMI_MS: z.coerce.number().int().min(100).max(30_000).default(3000),
  /** `medya` ic cagrisinin zaman asimi (ms); asilirsa soru yine doner, ek adresleri `null` olur. */
  MEDYA_ZAMAN_ASIMI_MS: z.coerce.number().int().min(100).max(30_000).default(2000),
  /**
   * `/platform/*` ve taklit belirteci icin izinli istemci IP/CIDR listesi (virgulle ayrilmis). Istemci IP'si
   * ADR 0009'daki `request.ip`dir. Bos: gelistirmede/testte acik, uretimde platform uclari kapali (403).
   */
  PLATFORM_IP_IZINLI: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((i) => i.trim())
        .filter((i) => i.length > 0),
    ),
  /**
   * Web odemesi (iyzico). `kapali` (varsayilan): odeme baslatma ve iyzico webhook 503 `odeme_kanali_kapali`.
   * `gercek`: IYZICO_API_KEY + IYZICO_SECRET_KEY gerekir (eksikse kanal kapali kalir, acilista uyari).
   * `sahte`: yalniz gelistirme/test (uretimde reddedilir); ag cagrisi yok, imza `x-sahte-imza` (SAHTE_ODEME_SIRRI).
   */
  ODEME_IYZICO: z.enum(['kapali', 'sahte', 'gercek']).default('kapali'),
  IYZICO_API_KEY: z.string().min(1).optional(),
  IYZICO_SECRET_KEY: z.string().min(1).optional(),
  IYZICO_BASE_URL: z.url().default('https://sandbox-api.iyzipay.com'),
  /** `{"<plan_kodu>:<aylik|yillik>": "<iyzico pricingPlanReferenceCode>"}` JSON'u. */
  IYZICO_PLAN_KODLARI: z
    .string()
    .default('{}')
    .transform((v, ctx) => {
      try {
        return z.record(z.string(), z.string()).parse(JSON.parse(v));
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'IYZICO_PLAN_KODLARI geçerli bir JSON nesnesi olmalı',
        });
        return z.NEVER;
      }
    }),
  SAHTE_ODEME_SIRRI: z.string().min(8).default('sahte-sir'),
  /** RevenueCat webhook "Authorization header value" (paylasilan sir). Yoksa magaza webhook'u kapali (503). */
  REVENUECAT_WEBHOOK_SIRRI: z.string().min(8).optional(),
  /** Magaza sandbox olaylari islensin mi? Varsayilan: uretim disinda evet. */
  REVENUECAT_SANDBOX_KABUL: z.stringbool().optional(),
  /** e-Arsiv entegratoru. `log`: gercek entegrator gelene kadar hicbir yere gonderilmez. */
  EARSIV_SAGLAYICI: z.enum(['log']).default('log'),
  /**
   * Oturum belirteci donusumunde (S1-11) bir onceki belirtecin hala kabul edildigi tolerans (sn): ayni anda
   * iki istek / yanit kaybi sonrasi yeniden deneme yanlislikla "calinti" sayilmasin. 0: tolerans yok.
   */
  OTURUM_YENILEME_TOLERANS_SN: z.coerce.number().int().min(0).max(300).default(30),
  /** Platform kullanicisinin ikinci adim dogrulamasinin oturumda gecerli kaldigi sure (sn). */
  PLATFORM_IKINCI_ADIM_OMRU_SN: z.coerce.number().int().min(60).max(86_400).default(28_800),
});

/**
 * `KURUM_ACMA` cozulmus hali (ADR 0012). Sema alani verilmeyebilir (varsayilan ortama baglidir), bu yuzden
 * `Env` tipinde zorunlu ve cozulmus olarak yeniden tanimlanir.
 */
export type KurumAcma = 'platform' | 'herkes';
export type Env = Omit<z.output<typeof envSchema>, 'KURUM_ACMA'> &
  UretimDurumu & { KURUM_ACMA: KurumAcma };

/**
 * Uretim kurallari (`NODE_ENV=production`). Guvenlik kurallari izin listesiyle atlanamaz; `yerTutucu` dolu olanlar
 * `URETIM_YER_TUTUCU_IZINLI` ile bilerek kabul edilebilir (acilista `warn` + `/health` alani).
 */
export function uretimKurallari(env: z.output<typeof envSchema>): UretimKurali[] {
  const iyzicoSandbox = env.ODEME_IYZICO === 'gercek' && /sandbox/i.test(env.IYZICO_BASE_URL);
  return [
    ...ortakUretimKurallari(env),
    {
      ihlal: env.BETTER_AUTH_SECRET === devSecret,
      degisken: 'BETTER_AUTH_SECRET',
      mesaj:
        'geliştirme sırrıyla açılamaz; gizli yöneticiden en az 32 karakterlik bir sır verilmeli',
    },
    {
      ihlal: env.KAYNAK_PAROLA_ANAHTARI === devKaynakParolaAnahtari,
      degisken: 'KAYNAK_PAROLA_ANAHTARI',
      mesaj:
        '.env.example geliştirme anahtarı kullanılamaz; `openssl rand -base64 32` ile yenisi üretilmeli',
    },
    {
      ihlal: env.ODEME_IYZICO === 'sahte',
      degisken: 'ODEME_IYZICO',
      mesaj: 'sahte ödeme kanalı üretimde kullanılamaz (kapali | gercek)',
    },
    {
      ihlal: iyzicoSandbox,
      degisken: 'IYZICO_BASE_URL',
      mesaj: 'ODEME_IYZICO=gercek iken sandbox adresi kullanılamaz (https://api.iyzipay.com)',
    },
    {
      ihlal: env.PLATFORM_IP_IZINLI.length === 0,
      degisken: 'PLATFORM_IP_IZINLI',
      mesaj:
        'üretimde /platform/* için izinli yönetim IP/CIDR listesi verilmeli (boşsa uçlar kapalı kalır, ADR 0009)',
    },
    {
      ihlal: env.PUBLIC_URL === 'http://localhost:4000',
      degisken: 'PUBLIC_URL',
      mesaj:
        'geliştirme varsayılanı (http://localhost:4000); herkese açık api adresi verilmeli (JWT iss, Better Auth)',
    },
    {
      ihlal: env.WEB_URL === 'http://localhost:3000',
      degisken: 'WEB_URL',
      mesaj:
        'geliştirme varsayılanı (http://localhost:3000); davet ve doğrulama bağlantıları için web adresi verilmeli',
    },
    {
      ihlal: env.EPOSTA_SAGLAYICI === 'smtp' && yerelAdres(env.SMTP_HOST),
      degisken: 'SMTP_HOST',
      mesaj: 'yerel/Mailpit adresi üretimde kullanılamaz',
    },
    {
      ihlal: env.SMS_SAGLAYICI === 'log',
      degisken: 'SMS_SAGLAYICI',
      mesaj: 'log sağlayıcısı OTP kodunu loga yazar ve SMS göndermez',
      yerTutucu: 'sms',
    },
    {
      ihlal: env.SMS_SAGLAYICI === 'demo' && env.GIRIS_IZIN_LISTESI !== 'zorunlu',
      degisken: 'SMS_SAGLAYICI',
      mesaj:
        'demo modu üretimde yalnız GIRIS_IZIN_LISTESI=zorunlu ile kullanılabilir (aksi halde herkes sabit kodla girer)',
    },
    {
      ihlal: env.SMS_SAGLAYICI === 'demo' && zayifDemoKodu(env.DEMO_GIRIS_KODU),
      degisken: 'DEMO_GIRIS_KODU',
      mesaj: 'zayıf kod kabul edilmez (tüm haneler aynı ya da ardışık, ör. 111111, 123456, 654321)',
    },
    {
      ihlal: env.EPOSTA_SAGLAYICI === 'log',
      degisken: 'EPOSTA_SAGLAYICI',
      mesaj: 'log sağlayıcısı e-posta göndermez; gerçek gönderim için smtp kullanılmalı',
      yerTutucu: 'eposta',
    },
    {
      ihlal: (env.EARSIV_SAGLAYICI as string) === 'log',
      degisken: 'EARSIV_SAGLAYICI',
      mesaj: 'log sağlayıcısı e-Arşiv faturasını hiçbir yere göndermez',
      yerTutucu: 'earsiv',
    },
  ];
}

/** Tum haneler ayni ya da ardisik (+1/-1, 9->0 sarmali): 111111, 123456, 654321, 345678, 901234. */
export function zayifDemoKodu(kod: string | undefined): boolean {
  if (!kod) return false;
  const h = Array.from(kod, Number);
  const adim = ((h[1] ?? 0) - (h[0] ?? 0) + 10) % 10;
  if (adim !== 0 && adim !== 1 && adim !== 9) return false;
  return h.every((d, i) => i === 0 || (d - (h[i - 1] ?? 0) + 10) % 10 === adim);
}

const yerelAdres = (ana: string | undefined) => yerelAdresMi(ana ? `http://${ana}` : undefined);

/** Ortam degiskenlerini dogrular; gecersizse surec acik bir hata ile durur. */
export function loadServiceEnv(source?: Record<string, string | undefined>): Env {
  const env = loadEnv(envSchema, {
    service: serviceName,
    // api kendi anahtarlarini yerinde dogruladigi icin JWKS_URL zorunlu degil; tabandaki kontrolu karsilar.
    source: { JWKS_URL: 'http://localhost/.well-known/jwks.json', ...(source ?? process.env) },
  });
  if (
    env.KAYNAK_PAROLA_ANAHTARI &&
    Buffer.from(env.KAYNAK_PAROLA_ANAHTARI, 'base64').length !== 32
  ) {
    throw new Error('KAYNAK_PAROLA_ANAHTARI 32 bayt olmalı (base64: openssl rand -base64 32).');
  }
  const gecersizIp = env.PLATFORM_IP_IZINLI.filter((a) => !gecerliProxyAdresi(a));
  if (gecersizIp.length > 0) {
    throw new Error(
      `PLATFORM_IP_IZINLI yalnız IP veya CIDR listesi olabilir (/0 kabul edilmez); geçersiz: ${gecersizIp.join(', ')}`,
    );
  }
  if (env.EPOSTA_SAGLAYICI === 'smtp' && !env.SMTP_HOST) {
    throw new Error('EPOSTA_SAGLAYICI=smtp iken SMTP_HOST tanımlanmalı.');
  }
  if (env.SMS_SAGLAYICI === 'demo') {
    if (!env.DEMO_GIRIS_KODU) {
      throw new Error('SMS_SAGLAYICI=demo iken DEMO_GIRIS_KODU (6 haneli rakam) tanımlanmalı.');
    }
    if (env.GIRIS_IZIN_LISTESI !== 'zorunlu') {
      throw new Error('SMS_SAGLAYICI=demo iken GIRIS_IZIN_LISTESI=zorunlu olmalı.');
    }
  }
  const yerTutucular = uretimYapilandirmasiniDenetle(env, uretimKurallari(env));
  // Demo SMS de gercek gonderim yapmaz: uretimde (kosullari saglanip kabul edildiginde) `sms` yer tutucusu gibi
  // uyari, `/health` alani ve metrik uretir. `URETIM_YER_TUTUCU_IZINLI=sms` gerekmez (demo kendi guvenceleriyle gelir).
  if (
    env.NODE_ENV === 'production' &&
    env.SMS_SAGLAYICI === 'demo' &&
    !yerTutucular.includes('sms')
  ) {
    yerTutucular.push('sms');
    yerTutucular.sort();
  }
  const kurumAcma: KurumAcma =
    env.KURUM_ACMA ?? (env.NODE_ENV === 'production' ? 'platform' : 'herkes');
  return { ...env, KURUM_ACMA: kurumAcma, yerTutucular };
}
