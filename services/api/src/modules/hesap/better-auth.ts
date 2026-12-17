import { KULLANICI_DUZEYI_KURUM_ID, hesapKullaniciDegistiV1 } from '@kopru/contracts';
import { publishInTx, type Database } from '@kopru/service-kit';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { phoneNumber } from 'better-auth/plugins/phone-number';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { uuidv7 } from 'uuidv7';

import type { Env } from '../../config.js';
import { dogrulamalar, hesaplar, kullanicilar, oturumlar } from '../../db/schema.js';
import { OTP_EN_COK_DENEME, OTP_GECERLILIK_SN, OTP_UZUNLUK } from '../../otp-sabitleri.js';
import type { EpostaGonderici } from './eposta.js';
import type { GirisIzni } from './giris-izni.js';
import type { SmsGonderici } from './sms.js';
import { telefonuNormallestir } from './telefon.js';

export { OTP_EN_COK_DENEME, OTP_GECERLILIK_SN, OTP_UZUNLUK };
const OTURUM_OMRU_SN = 30 * 86_400;

/** Telefonla kayitta Better Auth zorunlu e-posta ister; bu alan veritabanina yazilmadan once bosaltilir. */
const GECICI_EPOSTA_ALANI = 'telefon.invalid';

export interface BetterAuthGirdisi {
  env: Env;
  db: Database;
  sms: SmsGonderici;
  eposta: EpostaGonderici;
  girisIzni: GirisIzni;
  log: Pick<FastifyBaseLogger, 'error'>;
}

/**
 * Better Auth yapilandirmasi (ADR 0004): telefon OTP ve e-posta kodu (OTP, 2026-12-17 notu), bearer (mobil);
 * e-posta/parola, sihirli baglanti ve sosyal giris yoktur. Better Auth'un kendi HTTP uclari disariya acilmaz
 * (yalniz `kimlik-yollari.ts`/`eposta-otp-yollari.ts` uclari vardir).
 * Tablolar `hesap` semasindaki Turkce adlara esler. Hiz siniri uygulama katmanindadir (`otp-hiz-siniri.ts`), burada kapali.
 */
export function createBetterAuth({ env, db, sms, eposta, girisIzni, log }: BetterAuthGirdisi) {
  return betterAuth({
    appName: 'kopru',
    baseURL: env.PUBLIC_URL,
    basePath: '/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.CORS_ORIGINS,
    telemetry: { enabled: false },
    database: drizzleAdapter(db.orm, {
      provider: 'pg',
      schema: { kullanicilar, oturumlar, hesaplar, dogrulamalar },
    }),
    user: {
      modelName: 'kullanicilar',
      fields: {
        name: 'gorunen_ad',
        email: 'eposta',
        emailVerified: 'eposta_dogrulandi_at',
        image: 'avatar_url',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    session: {
      modelName: 'oturumlar',
      expiresIn: OTURUM_OMRU_SN,
      updateAge: 86_400,
      fields: {
        userId: 'kullanici_id',
        token: 'belirtec',
        expiresAt: 'expires_at',
        ipAddress: 'ip',
        userAgent: 'user_agent',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    account: {
      modelName: 'hesaplar',
      encryptOAuthTokens: true,
      fields: {
        userId: 'kullanici_id',
        accountId: 'saglayici_hesap_id',
        providerId: 'saglayici',
        accessToken: 'erisim_belirteci',
        refreshToken: 'yenileme_belirteci',
        idToken: 'kimlik_belirteci',
        accessTokenExpiresAt: 'erisim_belirteci_expires_at',
        refreshTokenExpiresAt: 'yenileme_belirteci_expires_at',
        scope: 'kapsam',
        password: 'parola_hash',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    verification: {
      modelName: 'dogrulamalar',
      fields: {
        identifier: 'tanimlayici',
        value: 'deger',
        expiresAt: 'expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    emailVerification: {
      autoSignInAfterVerification: false,
      // Dogrulama ayri `GET /auth/eposta/dogrula?belirtec=` ucundadir; BA'nin `url`i kullanilmaz.
      // E-postadaki baglanti web sayfasina gider (`${WEB_URL}/eposta-dogrula`); sayfa bu ucu cagirir.
      // Gonderim hatasi kaydi/istegi bozmaz; kisisel veri ve belirtec loga yazilmaz.
      sendVerificationEmail: async ({ user, token }) => {
        if (user.email.endsWith(`@${GECICI_EPOSTA_ALANI}`)) return;
        const baglanti = `${env.WEB_URL.replace(/\/+$/, '')}/eposta-dogrula?belirtec=${encodeURIComponent(token)}`;
        try {
          await eposta.gonder({
            alici: user.email,
            konu: 'Köprü e-posta adresinizi doğrulayın',
            metin: `Köprü hesabınızın e-posta adresini doğrulamak için bağlantıya tıklayın: ${baglanti}\n\nBağlantı 1 saat geçerlidir. Bu işlemi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.`,
            baglamId: user.id,
          });
        } catch (err) {
          log.error(
            { kullanici_id: user.id, hata: err instanceof Error ? err.name : 'bilinmiyor' },
            'doğrulama e-postası gönderilemedi',
          );
        }
      },
    },
    rateLimit: { enabled: false },
    advanced: {
      database: { generateId: () => uuidv7() },
      useSecureCookies: env.NODE_ENV === 'production',
    },
    databaseHooks: {
      user: {
        create: {
          // Yeni kullanici: `hesap.kullanici.degisti.v1` (bildirim kopyasi icin). Olay yazimi basarisiz
          // olursa kayit/giris bozulmaz; bildirim varsayilanlari (tr, aktif) uygular.
          after: async (user) => {
            try {
              await publishInTx(
                db.orm,
                hesapKullaniciDegistiV1.create({
                  kurumId: KULLANICI_DUZEYI_KURUM_ID,
                  actor: { tur: 'sistem', id: 'kimlik' },
                  correlationId: user.id,
                  data: {
                    kullanici_id: user.id,
                    dil: 'tr',
                    durum: 'aktif',
                    degisen_alanlar: ['olusturuldu'],
                  },
                }),
                { table: 'ortak.outbox' },
              );
            } catch (err) {
              log.error(
                { kullanici_id: user.id, hata: err instanceof Error ? err.name : 'bilinmiyor' },
                'kullanıcı oluşturuldu olayı yazılamadı',
              );
            }
          },
          before: (user) => {
            const eposta = user.email;
            return Promise.resolve({
              data: {
                ...user,
                email: eposta.endsWith(`@${GECICI_EPOSTA_ALANI}`) ? undefined : eposta,
                // gorunen_ad bos birakilir: telefon numarasi ad olarak yazilmasin
                // (e-posta koduyla acilan hesapta Better Auth bos ad verir; o da bos birakilir)
                name: user.name.startsWith('+') || user.name === '' ? undefined : user.name,
              },
            });
          },
        },
      },
    },
    plugins: [
      phoneNumber({
        otpLength: OTP_UZUNLUK,
        expiresIn: OTP_GECERLILIK_SN,
        allowedAttempts: OTP_EN_COK_DENEME,
        phoneNumberValidator: (numara) => telefonuNormallestir(numara) === numara,
        sendOTP: async ({ phoneNumber: telefon, code }) => {
          // Demo (SMS yok): Better Auth'un urettigi rastgele kod, izin listesindeki numara icin sabit demo koduyla
          // degistirilir; boylece deneme sayaci, sure ve tek kullanim dogrulamasi Better Auth'ta aynen kalir.
          // Listede olmayan numaraya dokunulmaz (rastgele kod kalir; rota katmani zaten 403 verir).
          if (env.SMS_SAGLAYICI === 'demo') {
            if (env.DEMO_GIRIS_KODU && (await girisIzni.izinliMi(telefon))) {
              await db.orm
                .update(dogrulamalar)
                .set({ deger: `${env.DEMO_GIRIS_KODU}:0` })
                .where(eq(dogrulamalar.tanimlayici, `phone-number-otp-${telefon}`));
            }
            return;
          }
          await sms.gonder({
            telefon,
            kod: code,
            metin: `Köprü doğrulama kodunuz: ${code}. 5 dakika geçerlidir, kimseyle paylaşmayın.`,
          });
        },
        signUpOnVerification: {
          getTempEmail: (telefon) => `${telefon.replace('+', '')}@${GECICI_EPOSTA_ALANI}`,
          getTempName: (telefon) => telefon,
        },
        schema: {
          user: {
            fields: {
              phoneNumber: 'telefon_e164',
              phoneNumberVerified: 'telefon_dogrulandi_at',
            },
          },
        },
      }),
      emailOTP({
        otpLength: OTP_UZUNLUK,
        expiresIn: OTP_GECERLILIK_SN,
        allowedAttempts: OTP_EN_COK_DENEME,
        // Kod veritabaninda yalniz ozet olarak tutulur (telefon kodunun aksine: e-posta yolu yeni, ozet ucuz).
        storeOTP: 'hashed',
        // `sign-in`: giris/kayit kodu. `email-verification`: yalniz KVKK hesap silme yeniden dogrulamasi (sunucu
        // tarafindan kullanilir; Better Auth'un HTTP uclari acik degildir). Diger tipler kullanilmaz.
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type === 'email-verification') {
            await eposta.gonder({
              alici: email,
              konu: 'Köprü hesap silme doğrulama kodunuz',
              metin: `Köprü hesap silme doğrulama kodunuz: ${otp}\n\nKod 5 dakika geçerlidir. Kodu kimseyle paylaşmayın. Bu işlemi siz başlatmadıysanız bu e-postayı yok sayın ve hesabınızın güvenliğini kontrol edin.`,
              baglamId: 'eposta-silme-kodu',
            });
            return;
          }
          if (type !== 'sign-in') return;
          // Kod loga/olaya YAZILMAZ; gonderim hatasi cagirana (rota `502 eposta_gonderilemedi`) iletilir.
          await eposta.gonder({
            alici: email,
            konu: 'Köprü giriş kodunuz',
            metin: `Köprü giriş kodunuz: ${otp}\n\nKod 5 dakika geçerlidir. Kodu kimseyle paylaşmayın. Bu girişi siz istemediyseniz bu e-postayı yok sayabilirsiniz.`,
            baglamId: 'eposta-giris-kodu',
          });
        },
      }),
      bearer(),
    ],
  });
}

export type KimlikDogrulama = ReturnType<typeof createBetterAuth>;
