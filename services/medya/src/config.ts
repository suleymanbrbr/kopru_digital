import {
  createEnvSchema,
  loadEnv,
  ortakUretimKurallari,
  uretimYapilandirmasiniDenetle,
  yerelAdresMi,
  type UretimDurumu,
  type UretimKurali,
} from '@kopru/service-kit';
import { z } from 'zod';

export const serviceName = 'medya';

const base = createEnvSchema({ defaultPort: 4003 });

const GIB = 1024 * 1024 * 1024;

/** Gelistirme altyapisinin (MinIO/RustFS, `.env.example`) bilinen varsayilan S3 kimlikleri. */
const DEV_S3_ERISIM_ANAHTARLARI = new Set(['kopru', 'minioadmin', 'rustfsadmin']);
const DEV_S3_GIZLI_ANAHTARLAR = new Set(['kopru-dev-secret', 'minioadmin', 'rustfsadmin']);

/**
 * medya'ya ozel ortam degiskenleri (taban: service-kit ortak semasi). `MEDYA_<ANAHTAR>` oneki ile de
 * okunur (ornek `MEDYA_S3_ENDPOINT`).
 */
export const envSchema = base.safeExtend({
  /** `medya_sistem` rolu baglantisi (BYPASSRLS): isleme, silme, zamanlanmis isler ve outbox relay. */
  DATABASE_SISTEM_URL: z.string().min(1).optional(),
  /** S3 uyumlu nesne depolamanin SERVIS ICI adresi (HEAD/GET/PUT/DELETE). Yoksa yukleme uclari 503 doner. */
  S3_ENDPOINT: z.url().optional(),
  /**
   * Istemciye verilen presigned adreslerin ana makinesi (simulator/tarayici icin, ornek
   * `http://localhost:9000`). Yoksa `S3_ENDPOINT` kullanilir.
   */
  S3_GENEL_ENDPOINT: z.url().optional(),
  S3_BUCKET: z.string().min(3).default('medya'),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  /**
   * Acilista kovanin varligini ve CORS kuralini (`CORS_ORIGINS`) idempotent ayarlar. Gelistirmede
   * varsayilan acik; uretimde kapali (kova ve CORS altyapi tarafindan yonetilir).
   */
  S3_KOVA_YAPILANDIR: z.stringbool().optional(),
  /** Abonelik olayi gelene kadar kurum basina varsayilan depolama kotasi (bayt). */
  VARSAYILAN_KOTA_BAYT: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * GIB),
  /** Ayni anda islenen dosya sayisi (worker). */
  ISLEME_ESZAMANLILIK: z.coerce.number().int().min(1).max(16).default(2),
  /** Isleme kuyrugu bos iken yoklama araligi (ms). */
  ISLEME_ARALIK_MS: z.coerce.number().int().min(50).default(1000),
  /** Bakim turu (silme, yukleme zaman asimi, yetim kurali) araligi (ms); varsayilan 5 dakika. */
  BAKIM_ARALIK_MS: z.coerce
    .number()
    .int()
    .min(500)
    .default(5 * 60_000),
});

export type Env = z.output<typeof envSchema> & UretimDurumu;

/** Uretim kurallari (`NODE_ENV=production`); yer tutucu saglayici yok, hicbir kural izin listesiyle atlanamaz. */
export function uretimKurallari(env: z.output<typeof envSchema>): UretimKurali[] {
  return [
    ...ortakUretimKurallari(env),
    {
      ihlal: !env.S3_ENDPOINT,
      degisken: 'S3_ENDPOINT',
      mesaj: 'üretimde servis içi S3 adresi tanımlanmalı (yoksa yükleme uçları 503 döner)',
    },
    {
      ihlal: yerelAdresMi(env.S3_ENDPOINT),
      degisken: 'S3_ENDPOINT',
      mesaj: 'yerel (localhost) S3 adresi üretimde kullanılamaz',
    },
    {
      ihlal: !env.S3_GENEL_ENDPOINT,
      degisken: 'S3_GENEL_ENDPOINT',
      mesaj: 'istemciye verilen presigned adreslerin genel S3 adresi tanımlanmalı',
    },
    {
      ihlal:
        (env.S3_ACCESS_KEY_ID !== undefined &&
          DEV_S3_ERISIM_ANAHTARLARI.has(env.S3_ACCESS_KEY_ID)) ||
        (env.S3_SECRET_ACCESS_KEY !== undefined &&
          DEV_S3_GIZLI_ANAHTARLAR.has(env.S3_SECRET_ACCESS_KEY)),
      degisken: 'S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY',
      mesaj: 'MinIO/RustFS geliştirme varsayılan kimlikleri üretimde kullanılamaz',
    },
  ];
}

/** Ortam degiskenlerini dogrular; gecersizse surec acik bir hata ile durur. */
export function loadServiceEnv(source?: Record<string, string | undefined>): Env {
  const env = loadEnv(envSchema, { service: serviceName, ...(source ? { source } : {}) });
  if (env.S3_ENDPOINT && (!env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) {
    throw new Error('S3_ENDPOINT iken S3_ACCESS_KEY_ID ve S3_SECRET_ACCESS_KEY tanımlanmalı.');
  }
  const yerTutucular = uretimYapilandirmasiniDenetle(env, uretimKurallari(env));
  return { ...env, yerTutucular };
}
