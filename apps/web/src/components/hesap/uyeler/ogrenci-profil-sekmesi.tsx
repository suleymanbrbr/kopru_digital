'use client';

import {
  HEDEF_SINAVLAR,
  OgrenciProfilSema,
  OGRENCI_NOTU_EN_FAZLA,
  type HedefSinavSema,
} from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import type { z } from 'zod';

import {
  basari,
  basarisiz,
  BildirimKutusu,
  Bolum,
  ListeIskeleti,
  tarihYaz,
  type Bildirim,
} from '../ortak';

import { HataDurumu } from '@/components/hata-durumu';
import { Alan } from '@/components/operasyon/ortak';
import { Dugme } from '@/components/ui/button';
import { OnayKutusu } from '@/components/ui/checkbox';
import { MetinAlani } from '@/components/ui/metin-alani';
import { OnayPenceresi } from '@/components/ui/pencere';
import { Rozet } from '@/components/ui/rozet';
import { Secim } from '@/components/ui/secim';
import { Uyari } from '@/components/ui/uyari';
import { UygulamaHatasi, hataMesaji } from '@/lib/api';
import { hesapIstek } from '@/lib/hesap-istek';
import { useKademeler } from '@/lib/operasyon-verisi';
import { yenidenDene } from '@/lib/sayfali-sorgu';

type Profil = z.output<typeof OgrenciProfilSema>;
type HedefSinav = z.output<typeof HedefSinavSema>;

export const ogrenciProfilAnahtari = (kurumId: string, ogrenciId: string) =>
  ['hesap', kurumId, 'ogrenci-profil', ogrenciId] as const;

export function useOgrenciProfili(kurumId: string, ogrenciId: string) {
  return useQuery({
    queryKey: ogrenciProfilAnahtari(kurumId, ogrenciId),
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(`kurumlar/${kurumId}/ogrenciler/${ogrenciId}/profil`, { sema: OgrenciProfilSema }),
  });
}

/** Ogrenci karti "Profil" sekmesi: hedef sinav, notlar, 18 yas alti, kademe, maskeli telefon, arsiv. */
export function OgrenciProfilSekmesi({
  kurumId,
  ogrenciId,
}: {
  kurumId: string;
  ogrenciId: string;
}) {
  const qc = useQueryClient();
  const anahtar = ogrenciProfilAnahtari(kurumId, ogrenciId);
  const [duzenle, setDuzenle] = useState(false);
  const [arsivOnay, setArsivOnay] = useState(false);
  const [bildirim, setBildirim] = useState<Bildirim>(null);

  const q = useOgrenciProfili(kurumId, ogrenciId);

  const yasamDongusu = useMutation({
    mutationFn: (eylem: 'arsivle' | 'arsivden-cikar') =>
      hesapIstek(`kurumlar/${kurumId}/ogrenciler/${ogrenciId}/${eylem}`, {
        yontem: 'POST',
        sema: OgrenciProfilSema,
      }),
    onSuccess: (yeni, eylem) => {
      qc.setQueryData(anahtar, yeni);
      void qc.invalidateQueries({ queryKey: ['hesap', kurumId, 'uyelikler'] });
      void qc.invalidateQueries({ queryKey: ['hesap', kurumId, 'gruplar'] });
      setBildirim(
        basari(
          t(
            eylem === 'arsivle'
              ? 'hesap.ogrenciProfil.arsiv.arsivlendi'
              : 'hesap.ogrenciProfil.arsiv.geriAlindi',
          ),
        ),
      );
    },
    onError: (e) => {
      setBildirim(basarisiz(e));
    },
    onSettled: () => {
      setArsivOnay(false);
    },
  });

  if (q.isPending) return <ListeIskeleti satir={4} />;
  if (q.isError) {
    const yok =
      q.error instanceof UygulamaHatasi && (q.error.durum === 404 || q.error.durum === 403);
    return (
      <HataDurumu
        baslik={t('hesap.ogrenciProfil.yuklenemedi')}
        aciklama={yok ? t('hesap.ogrenciProfil.bulunamadi') : hataMesaji(q.error)}
        tekrarDene={yok ? undefined : () => void q.refetch()}
      />
    );
  }

  const p = q.data;
  const arsivde = p.durum === 'ayrildi';
  return (
    <div className="flex flex-col gap-4" data-testid="ogrenci-profili">
      <BildirimKutusu bildirim={bildirim} />
      <Bolum
        baslik={t('hesap.ogrenciProfil.bolum.ozet')}
        eylemler={
          !arsivde && !duzenle ? (
            <Dugme
              gorunum="ikincil"
              boyut="sm"
              onClick={() => {
                setBildirim(null);
                setDuzenle(true);
              }}
            >
              <Pencil aria-hidden />
              {t('hesap.ogrenciProfil.bolum.duzenle')}
            </Dugme>
          ) : undefined
        }
      >
        {duzenle ? (
          <ProfilFormu
            kurumId={kurumId}
            ogrenciId={ogrenciId}
            profil={p}
            kapat={(kaydedildi) => {
              setDuzenle(false);
              if (kaydedildi) setBildirim(basari(t('hesap.ogrenciProfil.bolum.kaydedildi')));
            }}
          />
        ) : (
          <Ozet profil={p} />
        )}
      </Bolum>

      {p.yapi_duzenlenebilir ? (
        <Bolum baslik={t('hesap.ogrenciProfil.arsiv.baslik')}>
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-metin-ikincil">
              {arsivde
                ? t('hesap.ogrenciProfil.arsiv.arsivde')
                : t('hesap.ogrenciProfil.arsiv.arsivleAciklama')}
            </p>
            {arsivde ? (
              <Dugme
                gorunum="ikincil"
                disabled={yasamDongusu.isPending}
                onClick={() => {
                  yasamDongusu.mutate('arsivden-cikar');
                }}
              >
                <ArchiveRestore aria-hidden />
                {t('hesap.ogrenciProfil.arsiv.geriAl')}
              </Dugme>
            ) : (
              <Dugme
                gorunum="ikincil"
                onClick={() => {
                  setArsivOnay(true);
                }}
              >
                <Archive aria-hidden />
                {t('hesap.ogrenciProfil.arsiv.arsivle')}
              </Dugme>
            )}
          </div>
        </Bolum>
      ) : null}

      <OnayPenceresi
        acik={arsivOnay}
        degisti={setArsivOnay}
        baslik={t('hesap.ogrenciProfil.arsiv.arsivleBaslik')}
        aciklama={t('hesap.ogrenciProfil.arsiv.arsivleAciklama')}
        onayEtiketi={t('hesap.ogrenciProfil.arsiv.arsivleOnay')}
        tehlikeli
        bekliyor={yasamDongusu.isPending}
        onay={() => {
          yasamDongusu.mutate('arsivle');
        }}
      />
    </div>
  );
}

function Satir({ etiket, children }: { etiket: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm text-metin-ikincil">{etiket}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Ozet({ profil: p }: { profil: Profil }) {
  const yok = (m: string) => <span className="text-metin-ikincil">{m}</span>;
  return (
    <dl className="divide-y divide-kenar">
      <Satir etiket={t('hesap.ogrenciProfil.kademe')}>
        {p.kademe_ad ?? yok(t('hesap.ogrenciProfil.kademeYok'))}
      </Satir>
      <Satir etiket={t('hesap.ogrenciProfil.hedefSinav')}>
        {p.hedef_sinav
          ? t(`hesap.ogrenciProfil.hedef.${p.hedef_sinav}`)
          : yok(t('hesap.ogrenciProfil.hedefYok'))}
      </Satir>
      <Satir etiket={t('hesap.ogrenciProfil.yasAlti18')}>
        {p.yas_alti_18 ? (
          <Rozet ton="uyari">{t('hesap.ogrenciProfil.yasAlti18Evet')}</Rozet>
        ) : (
          t('hesap.ogrenciProfil.yasAlti18Hayir')
        )}
      </Satir>
      <Satir etiket={t('hesap.ogrenciProfil.telefon')}>
        {p.telefon_maskeli ? (
          <span>
            <span data-testid="telefon-maskeli">{p.telefon_maskeli}</span>
            <span className="block text-xs text-metin-ikincil">
              {t('hesap.ogrenciProfil.telefonAciklama')}
            </span>
          </span>
        ) : (
          yok(t('hesap.ogrenciProfil.telefonYok'))
        )}
      </Satir>
      <Satir etiket={t('hesap.ogrenciProfil.notlar')}>
        {p.notlar ? (
          <span className="whitespace-pre-wrap">{p.notlar}</span>
        ) : (
          yok(t('hesap.ogrenciProfil.notlarYok'))
        )}
      </Satir>
      {p.katildi_at ? (
        <Satir etiket={t('hesap.ogrenciProfil.katildi')}>{tarihYaz(p.katildi_at)}</Satir>
      ) : null}
    </dl>
  );
}

function ProfilFormu({
  kurumId,
  ogrenciId,
  profil,
  kapat,
}: {
  kurumId: string;
  ogrenciId: string;
  profil: Profil;
  kapat: (kaydedildi: boolean) => void;
}) {
  const qc = useQueryClient();
  const kademeler = useKademeler(kurumId, profil.yapi_duzenlenebilir);
  const [kademe, setKademe] = useState(profil.kademe_id ?? '');
  const [hedef, setHedef] = useState<HedefSinav | ''>(profil.hedef_sinav ?? '');
  const [yas, setYas] = useState(profil.yas_alti_18);
  const [notlar, setNotlar] = useState(profil.notlar ?? '');

  const kaydet = useMutation({
    mutationFn: () =>
      hesapIstek(`kurumlar/${kurumId}/ogrenciler/${ogrenciId}/profil`, {
        yontem: 'PATCH',
        sema: OgrenciProfilSema,
        govde: {
          hedef_sinav: hedef === '' ? null : hedef,
          notlar: notlar.trim() === '' ? null : notlar.trim(),
          yas_alti_18: yas,
          ...(profil.yapi_duzenlenebilir && (kademe || null) !== profil.kademe_id
            ? { kademe_id: kademe === '' ? null : kademe }
            : {}),
        },
      }),
    onSuccess: (yeni) => {
      qc.setQueryData(ogrenciProfilAnahtari(kurumId, ogrenciId), yeni);
      void qc.invalidateQueries({ queryKey: ['hesap', kurumId, 'uyelikler'] });
      kapat(true);
    },
  });

  const gonder = (e: SyntheticEvent) => {
    e.preventDefault();
    kaydet.mutate();
  };

  return (
    <form onSubmit={gonder} className="flex flex-col gap-4 p-4">
      {profil.yapi_duzenlenebilir ? (
        <Alan etiket={t('hesap.ogrenciProfil.kademe')}>
          {(o) => (
            <Secim
              {...o}
              value={kademe}
              onChange={(e) => {
                setKademe(e.target.value);
              }}
            >
              <option value="">{t('hesap.ogrenciProfil.kademeYok')}</option>
              {kademeler.liste.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.ad}
                </option>
              ))}
            </Secim>
          )}
        </Alan>
      ) : null}
      <Alan etiket={t('hesap.ogrenciProfil.hedefSinav')}>
        {(o) => (
          <Secim
            {...o}
            value={hedef}
            onChange={(e) => {
              setHedef(e.target.value as HedefSinav | '');
            }}
          >
            <option value="">{t('hesap.ogrenciProfil.hedefYok')}</option>
            {HEDEF_SINAVLAR.map((h) => (
              <option key={h} value={h}>
                {t(`hesap.ogrenciProfil.hedef.${h}`)}
              </option>
            ))}
          </Secim>
        )}
      </Alan>
      <div className="flex items-start gap-3">
        <OnayKutusu
          id="yas-alti-18"
          checked={yas}
          onCheckedChange={(c) => {
            setYas(c === true);
          }}
        />
        <label htmlFor="yas-alti-18" className="flex flex-col text-sm">
          <span className="font-medium">{t('hesap.ogrenciProfil.yasAlti18')}</span>
          <span className="text-metin-ikincil">{t('hesap.ogrenciProfil.yasAlti18Aciklama')}</span>
        </label>
      </div>
      <Alan
        etiket={t('hesap.ogrenciProfil.notlar')}
        yardim={t('hesap.ogrenciProfil.notlarAciklama')}
      >
        {(o) => (
          <MetinAlani
            {...o}
            maxLength={OGRENCI_NOTU_EN_FAZLA}
            placeholder={t('hesap.ogrenciProfil.notlarYer')}
            value={notlar}
            onChange={(e) => {
              setNotlar(e.target.value);
            }}
          />
        )}
      </Alan>
      {kaydet.isError ? <Uyari>{hataMesaji(kaydet.error)}</Uyari> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Dugme
          type="button"
          gorunum="ikincil"
          disabled={kaydet.isPending}
          onClick={() => {
            kapat(false);
          }}
        >
          {t('hesap.ogrenciProfil.bolum.iptal')}
        </Dugme>
        <Dugme type="submit" disabled={kaydet.isPending}>
          {t('hesap.ogrenciProfil.bolum.kaydet')}
        </Dugme>
      </div>
    </form>
  );
}
