import { isIP } from 'node:net';

import { z } from 'zod';

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const csv = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

/**
 * `TRUST_PROXY` girdisi (ADR 0009): tek IP ya da `IP/onek` CIDR. `*`, `true`, `loopback` gibi
 * etiketler ve onek 0 (her adres) reddedilir.
 */
export function gecerliProxyAdresi(giris: string): boolean {
  const [adres, onek, fazla] = giris.split('/');
  if (fazla !== undefined || adres === undefined) return false;
  const surum = isIP(adres);
  if (surum === 0) return false;
  if (onek === undefined) return true;
  if (!/^\d{1,3}$/.test(onek)) return false;
  const sayi = Number(onek);
  return sayi >= 1 && sayi <= (surum === 4 ? 32 : 128);
}

/**
 * Uretimde (`NODE_ENV=production`) gercek yerine yer tutucu (`log`) ile calismasina bilincli izin verilebilen
 * saglayicilar. `URETIM_YER_TUTUCU_IZINLI` yalniz bu adlari kabul eder; guvenlik sirlari bu listeyle atlanamaz.
 */
export const YER_TUTUCU_ADLARI = ['sms', 'eposta', 'earsiv', 'push'] as const;
export type YerTutucuAdi = (typeof YER_TUTUCU_ADLARI)[number];

/** Tum servislerin ortak ortam degiskenleri. Servise ozel alanlar `extend` ile eklenir. */
export function createEnvSchema(options: { defaultPort: number }) {
  return z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      LOG_LEVEL: z.enum(logLevels).default('info'),
      HOST: z.string().min(1).default('0.0.0.0'),
      PORT: z.coerce.number().int().min(0).max(65535).default(options.defaultPort),
      DATABASE_URL: z.string().min(1).optional(),
      DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
      NATS_URL: z.string().min(1).optional(),
      AUTH_ENABLED: z.stringbool().default(false),
      JWKS_URL: z.url().optional(),
      JWT_ISSUER: z.string().min(1).optional(),
      JWT_AUDIENCE: z.string().min(1).optional(),
      CORS_ORIGINS: z.string().default('').transform(csv),
      /** Istemci IP'sini `X-Forwarded-For`'dan okumaya guvenilen proxy adresleri (IP/CIDR). Bos = hicbiri. */
      TRUST_PROXY: z.string().default('').transform(csv),
      RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
      OPENAPI_ENABLED: z.stringbool().optional(),
      OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
      /**
       * Uretimde yer tutucu (`log`) olarak kalmasina bilincli izin verilen saglayicilar (virgullu: `sms,earsiv,push,
       * eposta`). Listede olmayan yer tutucu uretimde acilisi durdurur; listedekiler acilista `warn` ile duyurulur.
       * Guvenlik sirlari (dev secret, sahte odeme, AUTH_ENABLED) bu listeyle ATLANAMAZ. Bkz. `uretim.ts`.
       */
      URETIM_YER_TUTUCU_IZINLI: z.string().default('').transform(csv),
      /** Worker canlilik dosyasi (Docker HEALTHCHECK, `infra/docker/saglik.mjs`); tanimsizsa yazilmaz. */
      WORKER_SAGLIK_DOSYASI: z.string().min(1).optional(),
    })
    .check((ctx) => {
      const gecersiz = ctx.value.TRUST_PROXY.filter((adres) => !gecerliProxyAdresi(adres));
      if (gecersiz.length > 0) {
        ctx.issues.push({
          code: 'custom',
          message: `TRUST_PROXY yalnız IP veya CIDR listesi olabilir ("*" ve "true" kabul edilmez); geçersiz: ${gecersiz.join(', ')}`,
          path: ['TRUST_PROXY'],
          input: ctx.value.TRUST_PROXY,
        });
      }
      const bilinmeyen = ctx.value.URETIM_YER_TUTUCU_IZINLI.filter(
        (ad) => !(YER_TUTUCU_ADLARI as readonly string[]).includes(ad),
      );
      if (bilinmeyen.length > 0) {
        ctx.issues.push({
          code: 'custom',
          message: `URETIM_YER_TUTUCU_IZINLI yalnız ${YER_TUTUCU_ADLARI.join(', ')} değerlerini alır; geçersiz: ${bilinmeyen.join(', ')}`,
          path: ['URETIM_YER_TUTUCU_IZINLI'],
          input: ctx.value.URETIM_YER_TUTUCU_IZINLI,
        });
      }
      // Guvenlik denetimi S1: unutulan bayrak uretimde kimlik dogrulamasini sessizce kapatmasin.
      if (ctx.value.NODE_ENV === 'production' && !ctx.value.AUTH_ENABLED) {
        ctx.issues.push({
          code: 'custom',
          message: 'Üretimde AUTH_ENABLED=true olmalıdır',
          path: ['AUTH_ENABLED'],
          input: ctx.value.AUTH_ENABLED,
        });
      }
      if (ctx.value.AUTH_ENABLED && !ctx.value.JWKS_URL) {
        ctx.issues.push({
          code: 'custom',
          message: 'AUTH_ENABLED=true iken JWKS_URL zorunludur',
          path: ['JWKS_URL'],
          input: ctx.value.JWKS_URL,
        });
      }
    });
}

/**
 * Uretim denetiminden (`uretimYapilandirmasiniDenetle`) cikan durum: izinle kabul edilen yer tutucu
 * saglayicilar. `createService` ve `runWorker` bunu acilista `warn` ile yazar; `/health` alani gosterir.
 */
export interface UretimDurumu {
  yerTutucular?: readonly string[];
}

export type BaseEnv = z.output<ReturnType<typeof createEnvSchema>> & UretimDurumu;

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Ortam değişkenleri geçersiz:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

/**
 * Ortam degiskenlerini dogrular; gecersizse EnvError firlatir (fail fast).
 *
 * `service` verilirse `<SERVIS>_<ANAHTAR>` degiskeni `<ANAHTAR>` degiskeninden once okunur
 * (ornek: API_DATABASE_URL). Bos string "tanimsiz" sayilir.
 */
export function loadEnv<TSchema extends z.ZodType>(
  schema: TSchema,
  options: { service?: string; source?: Record<string, string | undefined> } = {},
): z.output<TSchema> {
  const source = options.source ?? process.env;
  const prefix = options.service ? `${options.service.toUpperCase()}_` : undefined;
  const merged: Record<string, string> = {};

  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === '') continue;
    if (prefix && key.startsWith(prefix)) continue;
    merged[key] = value;
  }
  if (prefix) {
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && value !== '' && key.startsWith(prefix)) {
        merged[key.slice(prefix.length)] = value;
      }
    }
  }

  const result = schema.safeParse(merged);
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(kök)'}: ${issue.message}`),
    );
  }
  return result.data;
}
