import {
  DUYURU_EK_OKUMA_SCOPE,
  DuyuruEkAdresleriSema,
  DuyuruEkYetkiYanitiSema,
  errorCodes,
  type DuyuruEkYetkiYaniti,
} from '@kopru/contracts';
import { AppError, type ServicePlugin } from '@kopru/service-kit';
import { z } from 'zod';

import { okumaAdresleriAl } from './medya-okuma.js';
import { servisBelirteciUret } from './servis-belirteci.js';
import { requirePermission } from './yetki.js';

const yolParam = z.object({ kurum_id: z.uuid(), duyuru_id: z.uuid() });

/**
 * Duyuru ek dosyalarinin okuma adresleri (`GET /v1/hesap/kurumlar/:kurum_id/duyurular/:duyuru_id/ek-adresleri`).
 * Duyuru ve ek listesi `bildirim` servisindedir; dosya baytlari `medya`dadir. Servis JWT'sini yalniz `api`
 * imzalayabildigi icin (ADR 0004) adres vekilligi burada yapilir: `api` once `bildirim` ic ucundan kullanicinin
 * duyuruyu gorup goremeyecegini sorar (alici, yazar ya da yonetici), sonra `medya` ic ucundan kisa omurlu
 * presigned GET adreslerini alir. Gorunmeyen duyuru 404; `bildirim` ya da `medya` yanit vermezse
 * `adresler_alinamadi` (bos/adressiz liste).
 */
export const duyuruEkYollari: ServicePlugin = (app) => {
  const { kimlik } = app;
  const { env } = kimlik;

  app.get(
    '/kurumlar/:kurum_id/duyurular/:duyuru_id/ek-adresleri',
    {
      preHandler: requirePermission('duyuru.oku'),
      schema: {
        tags: ['hesap'],
        summary:
          'Duyuru eklerinin okuma adresleri (10 dk). Yetki bildirim servisinden sorulur: duyuruyu goremeyen 404. Bildirim ya da medya yanit vermezse `adresler_alinamadi`.',
        params: yolParam,
        response: { 200: DuyuruEkAdresleriSema },
      },
    },
    async (request) => {
      const y = request.yetki;
      if (!y) throw new AppError(403, errorCodes.izinYok, 'Bu işlem için yetkiniz yok.');
      // Yetki bildirimden sorulamazsa (yapilandirilmamis/ulasilamaz) adres verilmez: bos liste + `adresler_alinamadi`
      // (medya ile ayni anlam; istemci yeniden dener). Hata firlatilmaz, ek verisi sizmaz.
      const adressiz = { ekler: [], adresler_alinamadi: true };
      if (!env.BILDIRIM_URL) {
        app.log.warn('BILDIRIM_URL tanımlı değil: duyuru ek adresleri alınamadı');
        return adressiz;
      }
      let yetkiYaniti: DuyuruEkYetkiYaniti;
      try {
        const token = await servisBelirteciUret(kimlik, {
          hedef: 'bildirim',
          scope: [DUYURU_EK_OKUMA_SCOPE],
        });
        const res = await fetch(new URL('/ic/duyuru-ekleri/yetki', env.BILDIRIM_URL), {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            kurum_id: y.kurumId,
            duyuru_id: request.params.duyuru_id,
            kullanici_id: y.kullaniciId,
            uyelik_id: y.uyelikId,
            rol: y.rol,
          }),
          signal: AbortSignal.timeout(env.BILDIRIM_ZAMAN_ASIMI_MS),
        });
        if (res.status === 404) {
          throw new AppError(404, errorCodes.notFound, 'Duyuru bulunamadı.');
        }
        if (!res.ok) throw new Error(`bildirim yanıtı ${String(res.status)}`);
        yetkiYaniti = DuyuruEkYetkiYanitiSema.parse(await res.json());
      } catch (err) {
        if (err instanceof AppError) throw err;
        app.log.warn({ err }, 'duyuru ek yetkisi alınamadı');
        return adressiz;
      }
      if (yetkiYaniti.ekler.length === 0) return { ekler: [], adresler_alinamadi: false };
      const { adresler, alinamadi } = await okumaAdresleriAl(
        app,
        y.kurumId,
        yetkiYaniti.ekler.map((e) => e.medya_dosya_id),
      );
      return {
        ekler: yetkiYaniti.ekler.map((e) => ({
          ...e,
          adres: adresler.get(e.medya_dosya_id) ?? null,
        })),
        adresler_alinamadi: alinamadi,
      };
    },
  );
  return Promise.resolve();
};
