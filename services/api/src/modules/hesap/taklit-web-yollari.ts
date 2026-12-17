import {
  TaklitDegistirGirdiSema,
  TaklitDegistirYanitSema,
  TaklitSonlandirYanitSema,
  errorCodes,
} from '@kopru/contracts';
import { AppError, type ServicePlugin } from '@kopru/service-kit';

import { platformTaklitAktarimDegistir, platformTaklitCik } from '../../sistem/platform-taklit.js';
import { erisimBelirteciUret } from './erisim-belirteci.js';
import { ipKontrolcusuOlustur } from './platform/kapi.js';
import { sistemDbAl, uuidMi } from './platform/ortak.js';

/**
 * Taklit oturumunun web uygulamasina aktarimi (ADR 0013). Admin panelinin urettigi tek kullanimlik kod (60 sn)
 * burada taklit belirtecine cevrilir; belirtec yalniz web BFF'sinin httpOnly cerezinde yasar.
 */
export const taklitAktarimKokYollari: ServicePlugin = (app) => {
  const { kimlik } = app;
  const ipKontrol = ipKontrolcusuOlustur(kimlik);

  app.post(
    '/auth/taklit/degistir',
    {
      config: { public: true, rizaMuaf: true, rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['kimlik'],
        summary: 'Taklit aktarım kodunu salt okunur taklit belirtecine çevir (kod tek kullanımlık)',
        description:
          'Kod 256 bit rastgele, 60 sn geçerli ve tek kullanımlıktır; ikinci denemede, süre dolunca ya da taklit sona erince 401. Taklit belirteci yenilenemez, 15 dk kalan süreyi aşmaz. IP izin listesi geçerlidir.',
        body: TaklitDegistirGirdiSema,
        response: { 200: TaklitDegistirYanitSema },
      },
    },
    async (request, reply) => {
      ipKontrol(request);
      const sonuc = await platformTaklitAktarimDegistir(
        sistemDbAl(kimlik),
        { ip: request.ip, ...(uuidMi(request.id) ? { istekId: request.id } : {}) },
        request.body.kod,
      );
      if (sonuc.durum !== 'tamam') {
        throw new AppError(
          401,
          errorCodes.unauthorized,
          'Taklit bağlantısı geçersiz, süresi dolmuş ya da daha önce kullanılmış.',
        );
      }
      const token = await erisimBelirteciUret(kimlik.anahtarlar, kimlik.issuer, kimlik.audience, {
        kullaniciId: sonuc.hedefKullaniciId,
        sessionId: sonuc.taklitId,
        kurumId: sonuc.kurumId,
        uyelikId: sonuc.uyelikId,
        rol: sonuc.rol,
        roller: sonuc.roller,
        taklit: { taklitId: sonuc.taklitId, aktorId: sonuc.aktorId, bitis: sonuc.bitisAt },
      });
      void reply.header('cache-control', 'no-store');
      return {
        taklit_id: sonuc.taklitId,
        access_token: token,
        token_type: 'Bearer' as const,
        expires_in: Math.max(0, Math.floor((sonuc.bitisAt.getTime() - Date.now()) / 1000)),
        bitis_at: sonuc.bitisAt.toISOString(),
        kurum_id: sonuc.kurumId,
        hedef_kullanici_id: sonuc.hedefKullaniciId,
        uyelik_id: sonuc.uyelikId,
        rol: sonuc.rol,
      };
    },
  );
  return Promise.resolve();
};

/**
 * `POST /v1/hesap/taklit/cikis`: taklit belirteciyle "Taklitten cik". Salt okunur kuralinin TEK istisnasi
 * (`taklitCikis`): tenant verisi yazmaz, yalniz bu taklidin kaydini sonlandirir ve belirteci iptal eder.
 */
export const taklitCikisYolu: ServicePlugin = (app) => {
  const { kimlik } = app;

  app.post(
    '/taklit/cikis',
    {
      config: { rizaMuaf: true, taklitCikis: true },
      schema: {
        tags: ['hesap'],
        summary: 'Taklit oturumundan çık (yalnız taklit belirteciyle; belirteç hemen 401 olur)',
        response: { 200: TaklitSonlandirYanitSema },
      },
    },
    async (request) => {
      const t = request.taklit;
      if (!t || !t.aktorId || !uuidMi(t.taklitId)) {
        throw new AppError(
          403,
          errorCodes.forbidden,
          'Bu işlem yalnızca taklit oturumunda kullanılabilir.',
        );
      }
      await platformTaklitCik(
        sistemDbAl(kimlik),
        {
          eylem: 'taklit.cikis',
          neden: 'Taklit oturumundan web uygulamasında çıkıldı',
          aktorKullaniciId: t.aktorId,
          ...(t.kurumId ? { kurumId: t.kurumId } : {}),
          ip: request.ip,
          ...(uuidMi(request.id) ? { istekId: request.id } : {}),
        },
        t.taklitId,
      );
      try {
        await app.iptal.iptalEt(t.taklitId);
      } catch (err) {
        request.log.error(
          { err, taklitId: t.taklitId },
          'taklit iptali iptal listesine yazılamadı',
        );
      }
      return { taklit_id: t.taklitId, sonlandirildi: true as const };
    },
  );
  return Promise.resolve();
};
