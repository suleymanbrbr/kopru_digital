'use client';

import type { DuyuruEk } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { Paperclip, RotateCw } from 'lucide-react';

import { EkSatiri } from '@/components/ogrenme/ek/ek-bilesenleri';
import { Dugme } from '@/components/ui/button';
import { Kart } from '@/components/ui/kart';
import { useDuyuruEkAdresleri } from '@/lib/duyuru/veri';

/**
 * Duyurunun ekleri: ad, tur ve boyut duyuru yanitindan gelir; kisa omurlu (10 dk) okuma adresleri `api`
 * vekilinden alinir (yetkiyi bildirim servisi verir). Adres alinamazsa satirlar adressiz kalir ve yeniden
 * deneme dugmesi gosterilir.
 */
export function DuyuruEkleri({
  kurumId,
  duyuruId,
  ekler,
}: {
  kurumId: string;
  duyuruId: string;
  ekler: readonly DuyuruEk[];
}) {
  const adresler = useDuyuruEkAdresleri(kurumId, duyuruId, ekler.length > 0);
  if (ekler.length === 0) return null;
  const harita = new Map(adresler.data?.ekler.map((e) => [e.medya_dosya_id, e.adres]) ?? []);
  const yenidenDenenebilir = adresler.isError || adresler.data?.adresler_alinamadi === true;
  return (
    <Kart className="mt-4 p-5" aria-labelledby="duyuru-ekler-baslik" data-testid="duyuru-ekleri">
      <h3
        id="duyuru-ekler-baslik"
        className="mb-3 flex items-center gap-1.5 text-base font-semibold"
      >
        <Paperclip className="size-4" aria-hidden />
        {t('duyurular.ekler')}
      </h3>
      <ul className="flex flex-col gap-2">
        {ekler.map((e) => (
          <EkSatiri
            key={e.medya_dosya_id}
            ad={e.ad}
            ek={{
              medya_dosya_id: e.medya_dosya_id,
              sira: e.sira,
              mime_tipi: e.mime_tipi,
              boyut_bayt: e.boyut_bayt,
              adres: harita.get(e.medya_dosya_id) ?? null,
            }}
          />
        ))}
      </ul>
      {yenidenDenenebilir ? (
        <div role="alert" className="mt-3 flex flex-col items-start gap-2 text-sm text-hata">
          <span>{t('duyurular.ekYuklenemedi')}</span>
          <Dugme type="button" gorunum="ikincil" boyut="sm" onClick={() => void adresler.refetch()}>
            <RotateCw aria-hidden />
            {t('duyurular.ekYenidenDene')}
          </Dugme>
        </div>
      ) : null}
    </Kart>
  );
}
