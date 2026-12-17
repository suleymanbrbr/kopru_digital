import {
  EpostaOtpDogrulaGirdiSema,
  EpostaOtpGonderGirdiSema,
  GirisYontemleriYanitSema,
  OtpGonderYanitSema,
  OturumYanitSema,
  errorCodes,
} from '@kopru/contracts';
import { AppError, type ServicePlugin } from '@kopru/service-kit';
import { and, eq, isNull } from 'drizzle-orm';

import { hesaplar, kullanicilar } from '../../db/schema.js';
import { baYaniti, webBasliklari } from './ba-yardimci.js';
import { OTP_GECERLILIK_SN } from './better-auth.js';
import { otpHizKontrolu } from './otp-hiz.js';

const genel = { public: true } as const;

/**
 * E-posta kodu (OTP) girisi (ADR 0004, 2026-12-17 notu): telefon OTP'nin yaninda ikinci yontem. Better Auth'un
 * `emailOTP` eklentisi kodu uretir/dogrular; HTTP ucu yalniz buradaki iki uctur (Better Auth isleyicisi baglanmaz).
 *
 * Hesap eslemesi (guvenlik kritik; kod girisi sahipligin kanitidir):
 *  - adres bir hesapta DOGRULANMIS durur  -> o hesaba girilir;
 *  - adres hicbir hesapta yok             -> yeni hesap, adres dogrulanmis yazilir;
 *  - adres bir hesapta DOGRULANMAMIS durur:
 *      * platform atamis (`eposta_atandi_at`, admin "uye ekle") ya da hesapta telefon yok -> o hesaba girilir,
 *        adres dogrulanir (eski parola/sosyal baglantilari silinir);
 *      * kullanici kendi yazmis ve hesabin telefonu var (Hesabim) -> adres o hesaptan birakilir (null), yeni hesap
 *        acilir: yazan kisi sahipligini kanitlamamistir, kodu giren kanitlamistir. Yanlis yazilmis adresin gercek
 *        sahibi, yazan kisinin hesabina GIRMEZ.
 */
export const epostaOtpYollari: ServicePlugin = (app) => {
  const { kimlik } = app;
  const { auth, db } = kimlik;
  const epostaAcik = kimlik.env.EPOSTA_SAGLAYICI === 'smtp';

  const kapi = (): void => {
    if (!epostaAcik) {
      throw new AppError(
        503,
        errorCodes.epostaGirisiKapali,
        'E-posta ile giriş bu ortamda kapalı. Telefon numaranızla giriş yapın.',
      );
    }
  };

  app.get(
    '/auth/yontemler',
    {
      config: genel,
      schema: {
        tags: ['kimlik'],
        summary:
          'Bu dağıtımda çalışan giriş yöntemleri (telefon her zaman, e-posta yalnız SMTP ile)',
        response: { 200: GirisYontemleriYanitSema },
      },
    },
    () => ({ telefon: true as const, eposta: epostaAcik }),
  );

  app.post(
    '/auth/eposta-otp/gonder',
    {
      config: genel,
      schema: {
        tags: ['kimlik'],
        summary: 'E-postaya giriş/kayıt kodu (6 haneli OTP) gönder',
        description:
          'Kayıtlı/kayıtsız her adres için aynı yanıt (numaralandırma yok). `GIRIS_IZIN_LISTESI=zorunlu` iken izin yoksa 403 `giris_izinli_degil`. `EPOSTA_SAGLAYICI=smtp` değilse 503 `eposta_girisi_kapali`. Adres başına saatte 5, IP başına saatte 20 istek.',
        body: EpostaOtpGonderGirdiSema,
        response: { 200: OtpGonderYanitSema },
      },
    },
    async (request) => {
      kapi();
      const adres = request.body.eposta.toLowerCase();
      await kimlik.girisIzni.epostaKontrolEt(adres);
      await otpHizKontrolu(db, { tur: 'eposta', tanimlayici: adres }, request.ip);
      try {
        await auth.api.sendVerificationOTP({ body: { email: adres, type: 'sign-in' } });
      } catch (err) {
        // Adres ve kod loga yazilmaz.
        request.log.error(
          { hata: err instanceof Error ? err.name : 'bilinmiyor' },
          'giriş kodu e-postası gönderilemedi',
        );
        throw new AppError(
          502,
          errorCodes.epostaGonderilemedi,
          'Kod e-postayla gönderilemedi. Birazdan tekrar deneyin.',
        );
      }
      return { gonderildi: true as const, gecerlilik_sn: OTP_GECERLILIK_SN };
    },
  );

  app.post(
    '/auth/eposta-otp/dogrula',
    {
      config: { ...genel, rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['kimlik'],
        summary:
          'E-posta kodunu doğrula; oturum aç (hesap yoksa oluşturur, adres doğrulanmış yazılır)',
        description:
          'En çok 5 yanlış deneme (sonra 429 `rate_limited`). Hesap eşleme kuralları için ADR 0004 (2026-12-17).',
        body: EpostaOtpDogrulaGirdiSema,
        response: { 200: OturumYanitSema },
      },
    },
    async (request, reply) => {
      kapi();
      const adres = request.body.eposta.toLowerCase();
      const { kod } = request.body;
      await kimlik.girisIzni.epostaKontrolEt(adres);
      const [sahip] = await db.orm
        .select({
          id: kullanicilar.id,
          dogrulandi: kullanicilar.eposta_dogrulandi_at,
          atandi: kullanicilar.eposta_atandi_at,
          telefon: kullanicilar.telefon_e164,
        })
        .from(kullanicilar)
        .where(eq(kullanicilar.eposta, adres));
      // Adres bir hesapta DOGRULANMAMIS duruyorsa Better Auth'un kendi terfi yolu (kayit kimligi gerektirir) yerine
      // burada karar verilir. Once kodun gecerliligi sinanir (kod korunur, yanlis denemeler sayilir); gecersizse
      // hesaba dokunulmaz.
      const dogrulanmamisSahip = sahip && !sahip.dogrulandi ? sahip : undefined;
      // Kullanicinin kendi yazdigi adres + hesabin telefonu var: adres kodu girene gider.
      const birakilacak =
        dogrulanmamisSahip !== undefined &&
        !dogrulanmamisSahip.atandi &&
        dogrulanmamisSahip.telefon !== null;
      if (dogrulanmamisSahip) {
        const sinama = await auth.api.checkVerificationOTP({
          body: { email: adres, type: 'sign-in', otp: kod },
          asResponse: true,
        });
        await baYaniti(sinama, reply);
        if (birakilacak) {
          await db.orm
            .update(kullanicilar)
            .set({ eposta: null, eposta_dogrulandi_at: false })
            .where(
              and(
                eq(kullanicilar.id, dogrulanmamisSahip.id),
                eq(kullanicilar.eposta, adres),
                isNull(kullanicilar.eposta_atandi_at),
              ),
            );
        } else {
          // Platform atamis (ya da telefonsuz eski hesap): hesap kodu girene aittir, adres dogrulanir. Eski
          // parola/sosyal baglantilari (varsa) silinir (Better Auth'un terfi davranisiyla ayni).
          await db.orm.delete(hesaplar).where(eq(hesaplar.kullanici_id, dogrulanmamisSahip.id));
          await db.orm
            .update(kullanicilar)
            .set({ eposta_dogrulandi_at: true })
            .where(
              and(
                eq(kullanicilar.id, dogrulanmamisSahip.id),
                eq(kullanicilar.eposta, adres),
                isNull(kullanicilar.eposta_dogrulandi_at),
              ),
            );
        }
      }
      const yanit = await auth.api.signInEmailOTP({
        body: { email: adres, otp: kod },
        headers: webBasliklari(request),
        asResponse: true,
      });
      const { govde, oturumBelirteci } = await baYaniti(yanit, reply);
      const user = (govde as { user?: Record<string, unknown> } | null)?.user;
      if (!user || !oturumBelirteci) {
        throw new AppError(401, errorCodes.unauthorized, 'Oturum açılamadı.');
      }
      // Atama isareti kod girisiyle kullanilmis olur (adres artik dogrulanmis); giris zamani yazilir.
      await db.orm
        .update(kullanicilar)
        .set({ son_giris_at: new Date(), eposta_atandi_at: null })
        .where(eq(kullanicilar.id, String(user.id)));
      return {
        oturum_belirteci: oturumBelirteci,
        kullanici: {
          id: String(user.id),
          gorunen_ad: typeof user.name === 'string' && user.name.length > 0 ? user.name : null,
          telefon_e164: typeof user.phoneNumber === 'string' ? user.phoneNumber : null,
          eposta: typeof user.email === 'string' ? user.email : null,
          dil: 'tr',
        },
        yeni_kullanici: !sahip || birakilacak,
      };
    },
  );

  return Promise.resolve();
};
