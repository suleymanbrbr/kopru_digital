'use client';

import { kurusBicimle, t } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alan } from '../ui/alan';
import { Dugme } from '../ui/dugme';
import { BosDurum, SorguHatasi, Yukleniyor } from '../ui/durum-gosterimi';
import { SayfaBasligi } from '../ui/kart';
import { OnayPenceresi } from '../ui/onay-penceresi';
import { Rozet } from '../ui/rozet';
import { Tablo, Td, Th } from '../ui/tablo';
import { Uyari } from '../ui/uyari';

import { platform } from '@/lib/api';
import { useYonetici } from '@/lib/oturum';
import type { MagazaKodlariGovde, Plan, PlanListesi } from '@/lib/tipler';

export const PLANLAR_ANAHTARI = ['planlar'] as const;

const URUN_KODU = /^[A-Za-z0-9._:-]{3,200}$/;

/** Plan listesi (tum surumler) — yalniz okuma; diger ekranlar (abonelik plan secimi) da kullanir. */
export function usePlanlar() {
  return useQuery({
    queryKey: PLANLAR_ANAHTARI,
    queryFn: () => platform.al<PlanListesi>('planlar'),
    staleTime: 60_000,
  });
}

function UrunKoduPenceresi({ plan, onKapat }: { plan: Plan | null; onKapat: () => void }) {
  const istemci = useQueryClient();
  const [apple, setApple] = useState(plan?.magaza_urun_kodlari?.apple ?? '');
  const [google, setGoogle] = useState(plan?.magaza_urun_kodlari?.google ?? '');

  const kaydet = useMutation({
    mutationFn: (neden: string) => {
      const onceki = plan?.magaza_urun_kodlari;
      const govde: MagazaKodlariGovde = { neden };
      // Yalniz degisen magaza gonderilir; bos alan kodu siler (`null`).
      if (apple.trim() !== (onceki?.apple ?? '')) govde.apple = apple.trim() || null;
      if (google.trim() !== (onceki?.google ?? '')) govde.google = google.trim() || null;
      return platform.degistir(`planlar/${plan?.kod ?? ''}/magaza-urun-kodlari`, govde);
    },
    onSuccess: async () => {
      await istemci.invalidateQueries({ queryKey: PLANLAR_ANAHTARI });
      onKapat();
    },
  });

  const gecersiz = (d: string) => d.trim() !== '' && !URUN_KODU.test(d.trim());
  const degisti =
    apple.trim() !== (plan?.magaza_urun_kodlari?.apple ?? '') ||
    google.trim() !== (plan?.magaza_urun_kodlari?.google ?? '');

  return (
    <OnayPenceresi
      acik={plan !== null}
      onKapat={() => {
        kaydet.reset();
        onKapat();
      }}
      baslik={t('yonetim.planlar.formBaslik', { ad: plan?.ad ?? '' })}
      aciklama={t('yonetim.planlar.formAciklama')}
      neden={{ min: 10 }}
      onayEtiketi={t('yonetim.planlar.kaydet')}
      bekliyor={kaydet.isPending}
      hata={kaydet.error}
      gecerli={degisti && !gecersiz(apple) && !gecersiz(google)}
      onOnayla={(neden) => {
        kaydet.mutate(neden);
      }}
    >
      <Alan
        etiket={t('yonetim.planlar.apple')}
        yardim={t('yonetim.planlar.kodYardim')}
        hata={gecersiz(apple) ? t('yonetim.planlar.kodGecersiz') : undefined}
        value={apple}
        onChange={(e) => {
          setApple(e.target.value);
        }}
        spellCheck={false}
      />
      <Alan
        etiket={t('yonetim.planlar.google')}
        yardim={t('yonetim.planlar.kodYardim')}
        hata={gecersiz(google) ? t('yonetim.planlar.kodGecersiz') : undefined}
        value={google}
        onChange={(e) => {
          setGoogle(e.target.value);
        }}
        spellCheck={false}
      />
    </OnayPenceresi>
  );
}

export function PlanlarSayfasi() {
  const yonetici = useYonetici();
  const sorgu = usePlanlar();
  const [duzenlenen, setDuzenlenen] = useState<Plan | null>(null);

  return (
    <>
      <SayfaBasligi baslik={t('yonetim.planlar.baslik')} aciklama={t('yonetim.planlar.aciklama')} />
      {!yonetici ? (
        <Uyari ton="bilgi" className="mb-4">
          {t('yonetim.planlar.yazmaYok')}
        </Uyari>
      ) : null}

      {sorgu.isPending ? (
        <Yukleniyor />
      ) : sorgu.error ? (
        <SorguHatasi
          hata={sorgu.error}
          onTekrar={() => {
            void sorgu.refetch();
          }}
        />
      ) : sorgu.data.planlar.length === 0 ? (
        <BosDurum>{t('yonetim.planlar.bos')}</BosDurum>
      ) : (
        <Tablo etiket={t('yonetim.planlar.tablo')}>
          <thead>
            <tr>
              <Th>{t('yonetim.planlar.sutunPlan')}</Th>
              <Th>{t('yonetim.planlar.sutunSurum')}</Th>
              <Th>{t('yonetim.planlar.sutunTur')}</Th>
              <Th>{t('yonetim.planlar.sutunFiyat')}</Th>
              <Th>{t('yonetim.planlar.sutunApple')}</Th>
              <Th>{t('yonetim.planlar.sutunGoogle')}</Th>
              <Th>{t('yonetim.planlar.sutunDurum')}</Th>
              <Th className="relative">
                <span className="sr-only">{t('yonetim.planlar.duzenleKisa')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {sorgu.data.planlar.map((p) => (
              <tr key={p.id}>
                <Td>
                  <div className="font-medium">{p.ad}</div>
                  <div className="font-mono text-xs text-metin-ikincil">{p.kod}</div>
                </Td>
                <Td>{p.surum}</Td>
                <Td>{t(`yonetim.tur.${p.kurum_turu}`)}</Td>
                <Td className="whitespace-nowrap">{kurusBicimle(p.aylik_fiyat_kurus)}</Td>
                <Td className="font-mono text-xs break-all">
                  {p.magaza_urun_kodlari?.apple ?? (
                    <span className="font-sans text-metin-ikincil">
                      {t('yonetim.planlar.kodYok')}
                    </span>
                  )}
                </Td>
                <Td className="font-mono text-xs break-all">
                  {p.magaza_urun_kodlari?.google ?? (
                    <span className="font-sans text-metin-ikincil">
                      {t('yonetim.planlar.kodYok')}
                    </span>
                  )}
                </Td>
                <Td>
                  <Rozet ton={p.aktif ? 'basari' : 'notr'}>
                    {p.aktif ? t('yonetim.planlar.aktif') : t('yonetim.planlar.pasif')}
                  </Rozet>
                </Td>
                <Td className="text-right">
                  {yonetici ? (
                    <Dugme
                      gorunum="ikincil"
                      boyut="sm"
                      aria-label={t('yonetim.planlar.duzenle', { ad: `${p.ad} v${p.surum}` })}
                      onClick={() => {
                        setDuzenlenen(p);
                      }}
                    >
                      {t('yonetim.planlar.duzenleKisa')}
                    </Dugme>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Tablo>
      )}

      <UrunKoduPenceresi
        key={duzenlenen?.id ?? 'kapali'}
        plan={duzenlenen}
        onKapat={() => {
          setDuzenlenen(null);
        }}
      />
    </>
  );
}
