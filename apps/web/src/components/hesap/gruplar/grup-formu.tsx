'use client';

import type { GrupTipi } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Dugme } from '@/components/ui/button';
import { Etiket, Girdi } from '@/components/ui/input';
import { Pencere } from '@/components/ui/pencere';
import { Secim } from '@/components/ui/secim';
import { Uyari } from '@/components/ui/uyari';
import { hataMesaji } from '@/lib/api';
import { hesapIstek } from '@/lib/hesap-istek';

const TURLER = ['sinif', 'grup', 'etut', 'birebir'] as const;

export interface KademeSecenegi {
  id: string;
  ad: string;
}

/**
 * Formun sinif ekranindaki kullanimi (geriye uyumlu, ikisi de istege bagli): `sabitTur` turu kilitler
 * ve metinleri o tura uyarlar; `kademeler` verilirse "Kademe" alani cikar.
 */
export interface GrupFormuSecenekleri {
  sabitTur?: (typeof TURLER)[number];
  kademeler?: readonly KademeSecenegi[];
}

/**
 * Grup olustur / duzenle penceresi. `grup` doluysa duzenleme (tur degismez). Pencere kapaninca
 * icerik kaldirilir, bu yuzden her acilista alanlar yeniden kurulur.
 */
export function GrupFormu({
  acik,
  degisti,
  kurumId,
  grup,
  bitti,
  sabitTur,
  kademeler,
}: {
  acik: boolean;
  degisti: (acik: boolean) => void;
  kurumId: string;
  grup: GrupTipi | null;
  bitti: (metin: string) => void;
} & GrupFormuSecenekleri) {
  const sinifMi = sabitTur === 'sinif';
  return (
    <Pencere
      acik={acik}
      degisti={degisti}
      baslik={
        grup
          ? t('hesap.gruplar.form.duzenleBaslik')
          : sinifMi
            ? t('siniflar.form.olusturBaslik')
            : t('hesap.gruplar.form.olusturBaslik')
      }
    >
      <GrupFormIcerigi
        degisti={degisti}
        kurumId={kurumId}
        grup={grup}
        bitti={bitti}
        {...(sabitTur ? { sabitTur } : {})}
        {...(kademeler ? { kademeler } : {})}
      />
    </Pencere>
  );
}

function GrupFormIcerigi({
  degisti,
  kurumId,
  grup,
  bitti,
  sabitTur,
  kademeler,
}: {
  degisti: (acik: boolean) => void;
  kurumId: string;
  grup: GrupTipi | null;
  bitti: (metin: string) => void;
} & GrupFormuSecenekleri) {
  const sinifMi = sabitTur === 'sinif';
  const qc = useQueryClient();
  const kimlik = useId();
  const [ad, setAd] = useState(grup?.ad ?? '');
  const [tur, setTur] = useState<(typeof TURLER)[number]>(
    TURLER.find((x) => x === grup?.tur) ?? sabitTur ?? 'sinif',
  );
  const [kademeId, setKademeId] = useState(grup?.kademe_id ?? '');
  const [kapasite, setKapasite] = useState(grup?.kapasite != null ? String(grup.kapasite) : '');
  const [hata, setHata] = useState<{ ad?: string; kapasite?: string; genel?: string }>({});

  const kaydet = useMutation({
    mutationFn: (govde: Record<string, unknown>) =>
      grup
        ? hesapIstek(`kurumlar/${kurumId}/gruplar/${grup.id}`, { yontem: 'PATCH', govde })
        : hesapIstek(`kurumlar/${kurumId}/gruplar`, { yontem: 'POST', govde }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hesap', kurumId, 'gruplar'] });
      degisti(false);
      bitti(
        grup
          ? t('hesap.gruplar.guncellendi')
          : sinifMi
            ? t('siniflar.olusturuldu', { ad: ad.trim() })
            : t('hesap.gruplar.olusturuldu', { ad: ad.trim() }),
      );
    },
    onError: (e) => {
      setHata({ genel: hataMesaji(e) });
    },
  });

  function gonder(olay: React.SyntheticEvent) {
    olay.preventDefault();
    const yeni: typeof hata = {};
    const temizAd = ad.trim();
    if (!temizAd) yeni.ad = t('hesap.gruplar.form.adGerekli');
    let kap: number | null = null;
    if (kapasite.trim() !== '') {
      kap = Number(kapasite);
      if (!Number.isInteger(kap) || kap < 1 || kap > 500) {
        yeni.kapasite = t('hesap.gruplar.form.kapasiteHata');
      }
    }
    setHata(yeni);
    if (Object.keys(yeni).length > 0) return;

    if (grup) {
      kaydet.mutate({
        ad: temizAd,
        kapasite: kap,
        ...(kademeler ? { kademe_id: kademeId || null } : {}),
      });
    } else {
      kaydet.mutate({
        tur,
        ad: temizAd,
        ...(tur === 'birebir' ? { kapasite: 1 } : kap !== null ? { kapasite: kap } : {}),
        ...(kademeler && kademeId ? { kademe_id: kademeId } : {}),
      });
    }
  }

  return (
    <form onSubmit={gonder} noValidate className="flex flex-col gap-4">
      {hata.genel ? <Uyari>{hata.genel}</Uyari> : null}

      <div className="flex flex-col gap-1.5">
        <Etiket htmlFor={`${kimlik}-ad`}>
          {sinifMi ? t('siniflar.form.ad') : t('hesap.gruplar.form.ad')}
        </Etiket>
        <Girdi
          id={`${kimlik}-ad`}
          value={ad}
          maxLength={200}
          placeholder={sinifMi ? t('siniflar.form.adYer') : t('hesap.gruplar.form.adYer')}
          aria-invalid={hata.ad ? true : undefined}
          aria-describedby={hata.ad ? `${kimlik}-ad-hata` : undefined}
          onChange={(e) => {
            setAd(e.target.value);
          }}
        />
        {hata.ad ? (
          <p id={`${kimlik}-ad-hata`} className="text-sm text-hata">
            {hata.ad}
          </p>
        ) : null}
      </div>

      {sabitTur ? null : (
        <div className="flex flex-col gap-1.5">
          <Etiket htmlFor={`${kimlik}-tur`}>{t('hesap.gruplar.form.tur')}</Etiket>
          <Secim
            id={`${kimlik}-tur`}
            value={tur}
            disabled={grup !== null}
            aria-describedby={grup ? `${kimlik}-tur-yardim` : undefined}
            onChange={(e) => {
              setTur(e.target.value as (typeof TURLER)[number]);
            }}
          >
            {TURLER.map((k) => (
              <option key={k} value={k}>
                {t(`hesap.gruplar.tur.${k}`)}
              </option>
            ))}
          </Secim>
          {grup ? (
            <p id={`${kimlik}-tur-yardim`} className="text-sm text-metin-ikincil">
              {t('hesap.gruplar.form.turDegismez')}
            </p>
          ) : null}
        </div>
      )}

      {kademeler ? (
        <div className="flex flex-col gap-1.5">
          <Etiket htmlFor={`${kimlik}-kademe`}>{t('siniflar.form.kademe')}</Etiket>
          <Secim
            id={`${kimlik}-kademe`}
            value={kademeId}
            onChange={(e) => {
              setKademeId(e.target.value);
            }}
          >
            <option value="">{t('siniflar.form.kademeYok')}</option>
            {kademeler.map((k) => (
              <option key={k.id} value={k.id}>
                {k.ad}
              </option>
            ))}
          </Secim>
        </div>
      ) : null}

      {tur !== 'birebir' ? (
        <div className="flex flex-col gap-1.5">
          <Etiket htmlFor={`${kimlik}-kap`}>{t('hesap.gruplar.form.kapasite')}</Etiket>
          <Girdi
            id={`${kimlik}-kap`}
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            value={kapasite}
            aria-invalid={hata.kapasite ? true : undefined}
            aria-describedby={hata.kapasite ? `${kimlik}-kap-hata` : undefined}
            onChange={(e) => {
              setKapasite(e.target.value);
            }}
          />
          {hata.kapasite ? (
            <p id={`${kimlik}-kap-hata`} className="text-sm text-hata">
              {hata.kapasite}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-metin-ikincil">{t('hesap.gruplar.form.kapasiteYardim')}</p>
      )}

      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Dugme
          type="button"
          gorunum="ikincil"
          onClick={() => {
            degisti(false);
          }}
        >
          {t('hesap.ortak.vazgec')}
        </Dugme>
        <Dugme type="submit" disabled={kaydet.isPending}>
          {kaydet.isPending
            ? grup
              ? t('hesap.ortak.kaydediliyor')
              : t('hesap.gruplar.form.olusturuluyor')
            : grup
              ? t('hesap.ortak.kaydet')
              : sinifMi
                ? t('siniflar.olustur')
                : t('hesap.gruplar.olustur')}
        </Dugme>
      </div>
    </form>
  );
}
