import {
  PlatformGirisIzniEkleGirdiSema,
  PlatformGirisIzniListeYanitSema,
  PlatformGirisIzniSema,
  PlatformGirisIzniSilYanitSema,
  errorCodes,
} from '@kopru/contracts';
import { AppError, type ServicePlugin } from '@kopru/service-kit';
import { z } from 'zod';

import {
  girisIzinleriniListele,
  girisIzniEkle,
  girisIzniSil,
  type GirisIzniSatiri,
} from '../../../sistem/platform-giris-izni.js';
import { telefonuNormallestir } from '../telefon.js';
import { telefonuMaskele, telefonuSonDortHaneyleMaskele } from './maskele.js';
import { denetimAlanlari, platformIslem, sistemDbAl } from './ortak.js';

const tag = ['platform'];
const YONETICI = 'yonetici' as const;

const izinYaniti = (s: GirisIzniSatiri) => ({
  id: s.id,
  telefon_maskeli: telefonuSonDortHaneyleMaskele(s.telefon_e164) ?? '',
  not: s.not,
  created_at: s.created_at,
});

/**
 * Giris izin listesi yonetimi (`/platform/giris-izinleri`): yalniz `yonetici`. Telefon yalniz maskeli doner ve
 * denetim kaydina ham yazilmaz (hedef = izin kaydinin kimligi). Etkin izin = ortam tohumu + bu tablo.
 */
export const platformGirisIzniYollari: ServicePlugin = (app) => {
  const { kimlik } = app;

  app.get(
    '/giris-izinleri',
    {
      config: { platformEylem: 'platform.giris_izni_listele', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Giriş izin listesi (telefonlar maskeli)',
        response: { 200: PlatformGirisIzniListeYanitSema },
      },
    },
    async (request) => {
      const satirlar = await platformIslem(request, (baglam) =>
        girisIzinleriniListele(sistemDbAl(kimlik), baglam),
      );
      return {
        izinler: satirlar.map(izinYaniti),
        mod: kimlik.env.GIRIS_IZIN_LISTESI,
        env_tohum_sayisi: kimlik.env.GIRIS_IZINLI_TELEFONLAR.length,
      };
    },
  );

  app.post(
    '/giris-izinleri',
    {
      config: { platformEylem: 'platform.giris_izni_ekle', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Giriş izin listesine numara ekle',
        description:
          'Numara E.164’e normalleştirilir. Zaten listedeyse `409`. `GIRIS_IZIN_LISTESI=zorunlu` değilse liste etkisizdir (kayıt yine de tutulur).',
        body: PlatformGirisIzniEkleGirdiSema,
        response: { 200: PlatformGirisIzniSema },
      },
    },
    async (request) => {
      const telefon = telefonuNormallestir(request.body.telefon);
      if (!telefon) {
        throw new AppError(400, errorCodes.gecersizTelefon, 'Geçerli bir telefon numarası girin.');
      }
      denetimAlanlari(request, {
        hedefTuru: 'giris_izni',
        ayrinti: { telefon_maskeli: telefonuMaskele(telefon), not_var: Boolean(request.body.not) },
      });
      const satir = await platformIslem(request, (baglam) =>
        girisIzniEkle(sistemDbAl(kimlik), baglam, {
          telefonE164: telefon,
          not: request.body.not ?? null,
        }),
      );
      if (!satir) throw new AppError(409, errorCodes.conflict, 'Bu numara zaten listede.');
      return izinYaniti(satir);
    },
  );

  app.post(
    '/giris-izinleri/:izin_id/sil',
    {
      config: { platformEylem: 'platform.giris_izni_sil', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Giriş izin listesinden numara sil',
        description:
          'Yeni OTP isteği/doğrulaması artık reddedilir; açık oturumlar bu uçla sonlandırılmaz. Ortam tohumundaki numaralar buradan silinemez.',
        params: z.object({ izin_id: z.uuid() }),
        response: { 200: PlatformGirisIzniSilYanitSema },
      },
    },
    async (request) => {
      const { izin_id: id } = request.params;
      denetimAlanlari(request, { hedefTuru: 'giris_izni', hedefId: id });
      const silindi = await platformIslem(request, (baglam) =>
        girisIzniSil(sistemDbAl(kimlik), baglam, id),
      );
      if (!silindi) throw new AppError(404, errorCodes.notFound, 'İzin kaydı bulunamadı.');
      return { id, silindi: true as const };
    },
  );

  return Promise.resolve();
};
