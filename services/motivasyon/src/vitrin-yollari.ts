import {
  RozetVitriniYanitiSema,
  RozetVitriniYazIstegiSema,
  motivasyonKurumParamSema,
} from '@kopru/contracts';
import { withTenant, type ServicePlugin } from '@kopru/service-kit';

import { kimlikAl, ogrenciYazabilir } from './odak-ortak.js';
import { vitrinYaz } from './vitrin.js';

export interface VitrinYolSecenekleri {
  simdi: () => Date;
}

/** Rozet vitrini ucu (yalniz ogrenci, kendi vitrini; okuma `benim` yanitinin `rozetler.vitrin` alanindadir). */
export function vitrinYollari({ simdi }: VitrinYolSecenekleri): ServicePlugin {
  return (app) => {
    const { db } = app;
    if (!db) return Promise.resolve();

    app.put(
      '/v1/motivasyon/kurumlar/:kurum_id/benim/rozet-vitrini',
      {
        schema: {
          tags: ['motivasyon'],
          summary:
            'Rozet vitrinini ayarla (ogrenci; `oyunlastirma.yaz`). Govde vitrinin tamami (sira onemli, en cok 3, bos dizi vitrini bosaltir). Kazanilmamis rozet 422 rozet_kazanilmamis; modul kapaliysa 403 modul_kapali.',
          params: motivasyonKurumParamSema,
          body: RozetVitriniYazIstegiSema,
          response: { 200: RozetVitriniYanitiSema },
        },
      },
      async (request) => {
        const k = kimlikAl(request, request.params.kurum_id);
        ogrenciYazabilir(k);
        const vitrin = await withTenant(
          db,
          { kurumId: k.kurumId, kullaniciId: k.kullaniciId, roller: ['ogrenci' as const] },
          (tx) => vitrinYaz(tx, k, request.body.rozet_kodlari, simdi()),
        );
        return { vitrin };
      },
    );

    return Promise.resolve();
  };
}
