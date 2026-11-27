import {
  MEDYA_OKUMA_EN_FAZLA_DOSYA,
  MEDYA_OKUMA_SCOPE,
  medyaOkumaAdresleriYanitiSema,
  type MedyaOkumaAdresi,
} from '@kopru/contracts';
import type { FastifyInstance } from 'fastify';

import { servisBelirteciUret } from './servis-belirteci.js';

export interface AdresSonucu {
  adresler: Map<string, MedyaOkumaAdresi>;
  /** `true`: medya yapilandirilmamis ya da yanit vermedi (adresler eksik). */
  alinamadi: boolean;
}

/**
 * Ek dosyalarinin okuma adreslerini medya ic ucundan (`POST /ic/okuma-adresleri`, servis JWT'si) tek
 * toplu istekle (50'lik parcalar) alir. Yetki karari cagiranda verilmistir. `MEDYA_URL` yoksa ya da medya
 * kisa zaman asimi icinde yanit vermezse hata firlatilmaz: bos sonuc + `alinamadi` (uyari logu).
 */
export async function okumaAdresleriAl(
  app: FastifyInstance,
  kurumId: string,
  dosyaIdleri: readonly string[],
): Promise<AdresSonucu> {
  const adresler = new Map<string, MedyaOkumaAdresi>();
  const idler = [...new Set(dosyaIdleri)];
  if (idler.length === 0) return { adresler, alinamadi: false };
  const { env } = app.kimlik;
  if (!env.MEDYA_URL) {
    app.log.warn('MEDYA_URL tanımlı değil: ek adresleri alınamadı');
    return { adresler, alinamadi: true };
  }
  const url = new URL('/ic/okuma-adresleri', env.MEDYA_URL);
  let alinamadi = false;
  try {
    const token = await servisBelirteciUret(app.kimlik, {
      hedef: 'medya',
      scope: [MEDYA_OKUMA_SCOPE],
    });
    const parcalar: string[][] = [];
    for (let i = 0; i < idler.length; i += MEDYA_OKUMA_EN_FAZLA_DOSYA) {
      parcalar.push(idler.slice(i, i + MEDYA_OKUMA_EN_FAZLA_DOSYA));
    }
    await Promise.all(
      parcalar.map(async (parca) => {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ kurum_id: kurumId, dosya_idleri: parca }),
            signal: AbortSignal.timeout(env.MEDYA_ZAMAN_ASIMI_MS),
          });
          if (!res.ok) throw new Error(`medya yanıtı ${String(res.status)}`);
          const g = medyaOkumaAdresleriYanitiSema.parse(await res.json());
          for (const a of g.adresler) adresler.set(a.dosya_id, a);
        } catch (err) {
          alinamadi = true;
          app.log.warn({ err }, 'medya okuma adresleri alınamadı');
        }
      }),
    );
  } catch (err) {
    alinamadi = true;
    app.log.warn({ err }, 'medya servis belirteci üretilemedi');
  }
  return { adresler, alinamadi };
}
