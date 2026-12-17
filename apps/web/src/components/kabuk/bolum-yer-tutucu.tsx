'use client';

import { t } from '@kopru/i18n';
import { Lock, PuzzleIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { SayfaBasligi } from './sayfa-basligi';

import { BosDurum } from '@/components/bos-durum';
import { dugmeStili } from '@/components/ui/button';
import { Kart } from '@/components/ui/kart';
import { useKurum } from '@/kurum/baglam';
import { bolumDurumu } from '@/lib/navigasyon';

/**
 * Yazilmis bolumleri rol ve modul durumuna gore korur: izin yoksa ya da modul kapaliysa
 * yer tutucudaki ayni aciklayici ekran gosterilir, aksi halde cocuk cizilir.
 */
export function BolumKapisi({ bolum, children }: { bolum: string; children: ReactNode }) {
  const { rol, acikModuller, uyelik } = useKurum();
  const { durum } = bolumDurumu(bolum, { rol, acikModuller, kurumTur: uyelik.kurumTur });
  if (durum === 'acik') return <>{children}</>;
  return <BolumYerTutucu bolum={bolum} notFound={notFound} />;
}

/** Rol ya da modul nedeniyle acilamayan bolumlerin ortak ekrani; bilinmeyen bolum 404 verir. */
export function BolumYerTutucu({ bolum, notFound }: { bolum: string; notFound: () => never }) {
  const { rol, acikModuller, uyelik } = useKurum();
  const sonuc = bolumDurumu(bolum, { rol, acikModuller, kurumTur: uyelik.kurumTur });
  if (sonuc.durum === 'yok' || sonuc.durum === 'acik' || !sonuc.oge) return notFound();

  const baslik = t(sonuc.oge.baslik);
  const bugunDon = (
    <Link href={`/${uyelik.kurumId}/bugun`} className={dugmeStili({ gorunum: 'ikincil' })}>
      {t('yerTutucu.bugunDon')}
    </Link>
  );

  return (
    <>
      <SayfaBasligi baslik={baslik} />
      <Kart>
        {sonuc.durum === 'modul-kapali' ? (
          <BosDurum
            className="py-16"
            ikon={PuzzleIcon}
            baslik={t('yerTutucu.modulKapali')}
            aciklama={t('yerTutucu.modulKapaliAciklama')}
          >
            {bugunDon}
          </BosDurum>
        ) : (
          <BosDurum
            className="py-16"
            ikon={Lock}
            baslik={t('yerTutucu.yetkisiz')}
            aciklama={t('yerTutucu.yetkisizAciklama')}
          >
            {bugunDon}
          </BosDurum>
        )}
      </Kart>
    </>
  );
}
