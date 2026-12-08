'use client';

import { t } from '@kopru/i18n';
import { useInfiniteQuery } from '@tanstack/react-query';
import { UserCog } from 'lucide-react';
import { useDeferredValue, useState } from 'react';

import { Alan, Secim } from '../ui/alan';
import { Dugme } from '../ui/dugme';
import { BosDurum, SorguHatasi, Yukleniyor } from '../ui/durum-gosterimi';
import { Kart, KartBasligi } from '../ui/kart';
import { Rozet, type RozetTonu } from '../ui/rozet';
import { Tablo, Td, Th } from '../ui/tablo';

import { platform } from '@/lib/api';
import { tarih } from '@/lib/bicim';
import type { Uyelik, UyelikListesi } from '@/lib/tipler';

const ROLLER = ['sahip', 'yonetici', 'ogretmen', 'ogrenci', 'veli'] as const;
const DURUMLAR = ['aktif', 'davetli', 'askida', 'ayrildi'] as const;

const DURUM_TONU: Record<Uyelik['durum'], RozetTonu> = {
  aktif: 'basari',
  davetli: 'bilgi',
  askida: 'uyari',
  ayrildi: 'notr',
};

/** Kurum uyeleri (sayfali, maskeli telefon). Her aktif uye taklit hedefi olarak secilebilir. */
export function UyelerKarti({
  kurumId,
  onTaklit,
}: {
  kurumId: string;
  onTaklit: (uye: Uyelik) => void;
}) {
  const [girdi, setGirdi] = useState('');
  const [rol, setRol] = useState('');
  const [durum, setDurum] = useState('');
  // Ad aramasi en az 2 karakter (api siniri); yazarken her tusta istek atilmasin diye ertelenir.
  const ertelenen = useDeferredValue(girdi.trim());
  const ad = ertelenen.length >= 2 ? ertelenen : '';
  const kisa = girdi.trim().length === 1;
  const liste = useInfiniteQuery({
    queryKey: ['kurum', kurumId, 'uyelikler', ad, rol, durum],
    queryFn: ({ pageParam }) =>
      platform.al<UyelikListesi>(`kurumlar/${kurumId}/uyelikler`, {
        ad: ad || undefined,
        rol: rol || undefined,
        durum: durum || undefined,
        limit: 50,
        imlec: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (son) => son.sonraki_imlec ?? undefined,
  });
  const uyeler = liste.data?.pages.flatMap((s) => s.uyelikler) ?? [];

  return (
    <Kart aria-labelledby="uyelik-baslik" className="min-w-0">
      <KartBasligi
        id="uyelik-baslik"
        baslik={t('yonetim.uyelik.baslik')}
        aciklama={t('yonetim.uyelik.aciklama')}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <Alan
          etiket={t('yonetim.uyelik.adAra')}
          type="search"
          value={girdi}
          onChange={(e) => {
            setGirdi(e.target.value);
          }}
          hata={kisa ? t('yonetim.uyelik.kisaArama') : undefined}
          kapsayiciSinifi="w-full sm:w-64"
        />
        <Secim
          etiket={t('yonetim.uyelik.rolSuzgeci')}
          value={rol}
          onChange={(e) => {
            setRol(e.target.value);
          }}
          kapsayiciSinifi="w-full sm:w-48"
        >
          <option value="">{t('yonetim.uyelik.tumRoller')}</option>
          {ROLLER.map((r) => (
            <option key={r} value={r}>
              {t(`roller.${r}`)}
            </option>
          ))}
        </Secim>
        <Secim
          etiket={t('yonetim.uyelik.durumSuzgeci')}
          value={durum}
          onChange={(e) => {
            setDurum(e.target.value);
          }}
          kapsayiciSinifi="w-full sm:w-48"
        >
          <option value="">{t('yonetim.uyelik.tumDurumlar')}</option>
          {DURUMLAR.map((d) => (
            <option key={d} value={d}>
              {t(`yonetim.uyelik.durum.${d}`)}
            </option>
          ))}
        </Secim>
      </div>

      {liste.isPending ? (
        <Yukleniyor />
      ) : liste.error ? (
        <SorguHatasi
          hata={liste.error}
          onTekrar={() => {
            void liste.refetch();
          }}
        />
      ) : uyeler.length === 0 ? (
        <BosDurum>{t('yonetim.uyelik.bos')}</BosDurum>
      ) : (
        <>
          <Tablo etiket={t('yonetim.uyelik.tablo')}>
            <thead>
              <tr>
                <Th>{t('yonetim.uyelik.sutunAd')}</Th>
                <Th>{t('yonetim.uyelik.sutunRol')}</Th>
                <Th>{t('yonetim.uyelik.sutunDurum')}</Th>
                <Th>{t('yonetim.uyelik.sutunTelefon')}</Th>
                <Th>{t('yonetim.uyelik.sutunOlusturma')}</Th>
                <Th className="relative">
                  <span className="sr-only">{t('yonetim.uyelik.taklitEtKisa')}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {uyeler.map((u) => {
                const ad = u.gorunen_ad ?? t('yonetim.uyelik.adsiz');
                return (
                  <tr key={u.uyelik_id}>
                    <Td className="font-medium">{ad}</Td>
                    <Td>{t(`roller.${u.rol}`)}</Td>
                    <Td>
                      <Rozet ton={DURUM_TONU[u.durum]}>
                        {t(`yonetim.uyelik.durum.${u.durum}`)}
                      </Rozet>
                    </Td>
                    <Td className="whitespace-nowrap text-metin-ikincil">
                      {u.telefon_maskeli ?? ''}
                    </Td>
                    <Td className="whitespace-nowrap">{tarih(u.created_at)}</Td>
                    <Td className="text-right">
                      {u.durum === 'aktif' ? (
                        <Dugme
                          gorunum="ikincil"
                          boyut="sm"
                          aria-label={t('yonetim.uyelik.taklitEt', { ad })}
                          onClick={() => {
                            onTaklit(u);
                          }}
                        >
                          <UserCog aria-hidden />
                          {t('yonetim.uyelik.taklitEtKisa')}
                        </Dugme>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Tablo>
          {liste.hasNextPage ? (
            <Dugme
              gorunum="ikincil"
              className="mt-4"
              disabled={liste.isFetchingNextPage}
              onClick={() => {
                void liste.fetchNextPage();
              }}
            >
              {t('yonetim.ortak.dahaFazla')}
            </Dugme>
          ) : null}
        </>
      )}
    </Kart>
  );
}
