'use client';

import { type DersDetaySema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import type { z } from 'zod';

import { GeriBildirimOgesi, type Oge } from './bugun-karti';

import { HataDurumu } from '@/components/hata-durumu';
import { Iskelet } from '@/components/ui/kart';
import { hataMesaji } from '@/lib/api';
import { useGeriBildirimYenile, useKendiGeriBildirimim } from '@/lib/kayit/veri';

const PENCERE_MS = 24 * 3_600_000;

/**
 * Ogrenci takvimindeki ders ayrintisinda "Ders nasildi?" formu: bitmis ve iptal olmamis ders icin ayni
 * tek dokunusluk form (Bugun kartiyla ayni bilesen). Bildirimden (`kopru://ders/<id>/geri-bildirim`) buraya gelinir.
 * Derse katilmayan ogrenci icin api 422 doner; mesaj formun altinda gosterilir.
 */
export function OgrenciDersGeriBildirimi({
  kurumId,
  ders,
}: {
  kurumId: string;
  ders: z.infer<typeof DersDetaySema>;
}) {
  const q = useKendiGeriBildirimim(kurumId, ders.id, true);
  const yenile = useGeriBildirimYenile(kurumId);

  if (q.isPending) return <Iskelet className="h-24 w-full" />;
  if (q.isError) {
    return (
      <HataDurumu
        baslik={t('kayitGeriBildirim.geriBildirim.kartBaslik')}
        aciklama={hataMesaji(q.error)}
        tekrarDene={() => void q.refetch()}
        className="py-4"
      />
    );
  }
  const verilen = q.data.geri_bildirim;
  const oge: Oge = {
    ders_id: ders.id,
    grup_id: ders.grup_id,
    ogretmen_id: ders.ogretmen_id,
    brans_kodu: ders.brans_kodu,
    baslik: ders.baslik,
    konu_id: null,
    baslangic_at: ders.baslangic_at,
    bitis_at: ders.bitis_at,
    son_verme_at: new Date(Date.parse(ders.bitis_at) + PENCERE_MS).toISOString(),
    verilen: verilen ? { deger: verilen.deger, konu_id: verilen.konu_id, not: verilen.not } : null,
  };
  return (
    <section
      aria-label={t('kayitGeriBildirim.geriBildirim.kartBaslik')}
      className="rounded-orta border border-kenar bg-birincil-yumusak"
      data-testid="ders-geri-bildirim-formu"
    >
      <ul>
        <GeriBildirimOgesi
          kurumId={kurumId}
          ders={oge}
          cevaplandi={() => {
            void yenile();
          }}
        />
      </ul>
    </section>
  );
}
