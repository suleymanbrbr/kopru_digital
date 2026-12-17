'use client';

import { BenGuncelleYanitSema, DavetOnizleYanitSema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Dugme } from '@/components/ui/button';
import { Etiket, Girdi } from '@/components/ui/input';
import { Uyari } from '@/components/ui/uyari';
import { hataMesaji } from '@/lib/api';
import { devamOku } from '@/lib/devam';
import { hesapIstek } from '@/lib/hesap-istek';
import { useOturum } from '@/oturum/saglayici';

const DAVET_YOLU = /^\/davet\/([A-Za-z0-9_-]{20,})$/;

/** Bekleyen davetin belirteci (devam yolundan); davette ad verilmisse alan onceden dolu gelir. */
function bekleyenDavetBelirteci(): string | null {
  const yol = devamOku();
  return yol ? (DAVET_YOLU.exec(yol)?.[1] ?? null) : null;
}

/**
 * Ilk giris adimi: adi olmayan kullanicidan (KVKK onayindan sonra, kurum seciminden once) gorunen adini
 * ister. Tek seferliktir; ad kaydedilince bir daha sorulmaz. Davet bu telefona bir ad vermisse alan dolu gelir.
 */
export function AdEkrani({ sonra }: { sonra: () => void }) {
  const { adiIsle, cikis } = useOturum();
  const alanId = useId();
  const [ad, setAd] = useState('');
  const [dokunuldu, setDokunuldu] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const belirtec = bekleyenDavetBelirteci();
  const onizleme = useQuery({
    queryKey: ['davet-onizle', 'ad-adimi'],
    enabled: belirtec !== null,
    retry: false,
    queryFn: () =>
      hesapIstek('davetler/onizle', {
        govde: { belirtec },
        sema: DavetOnizleYanitSema,
      }),
  });
  const onerilen = onizleme.data?.hedef_ad ?? null;
  // Kullanici yazmaya baslayana kadar davetin tasidigi ad onerilir (turetilmis deger, effect yok).
  const deger = dokunuldu ? ad : (onerilen ?? ad);

  const kaydet = useMutation({
    mutationFn: (yeni: string) =>
      hesapIstek('ben', {
        yontem: 'PATCH',
        govde: { gorunen_ad: yeni },
        sema: BenGuncelleYanitSema,
      }),
    onSuccess: (yanit, yeni) => {
      adiIsle(yanit.gorunen_ad ?? yeni);
      sonra();
    },
    onError: (e) => {
      setHata(hataMesaji(e));
    },
  });

  function gonder(olay: React.SyntheticEvent) {
    olay.preventDefault();
    const temiz = deger.trim();
    if (temiz.length < 2) {
      setHata(t('adAdimi.kisa'));
      return;
    }
    if (temiz.length > 100) {
      setHata(t('adAdimi.uzun'));
      return;
    }
    setHata(null);
    kaydet.mutate(temiz);
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">{t('adAdimi.baslik')}</h1>
        <p className="mt-2 text-base text-metin-ikincil">{t('adAdimi.aciklama')}</p>
      </header>
      <form onSubmit={gonder} noValidate className="flex flex-col gap-4">
        {hata ? <Uyari>{hata}</Uyari> : null}
        <div className="flex flex-col gap-1.5">
          <Etiket htmlFor={alanId}>{t('adAdimi.etiket')}</Etiket>
          <Girdi
            id={alanId}
            value={deger}
            maxLength={100}
            autoComplete="name"
            autoFocus
            placeholder={t('adAdimi.ipucu')}
            aria-invalid={hata !== null}
            onChange={(e) => {
              setDokunuldu(true);
              setAd(e.target.value);
              setHata(null);
            }}
          />
        </div>
        <Dugme type="submit" boyut="lg" disabled={kaydet.isPending}>
          {kaydet.isPending ? t('adAdimi.kaydediliyor') : t('adAdimi.devam')}
        </Dugme>
        <Dugme
          type="button"
          gorunum="ikincil"
          onClick={() => {
            void cikis();
          }}
        >
          {t('adAdimi.cikis')}
        </Dugme>
      </form>
    </div>
  );
}
