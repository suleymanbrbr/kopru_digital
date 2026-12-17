'use client';

import { AtamaListeYanitSema, GrupListeYanitSema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useQuery } from '@tanstack/react-query';
import { Plus, Rows3 } from 'lucide-react';
import Link from 'next/link';
import { useId, useMemo, useState } from 'react';

import { GrupFormu } from '../gruplar/grup-formu';
import { gruplarAnahtari } from '../gruplar/gruplar-ekrani';
import { DahaFazla, ListeIskeleti, basari, BildirimKutusu, type Bildirim } from '../ortak';
import {
  atamaEtiketi,
  atamalariGrupla,
  kademeyeGoreGrupla,
  siniflariSuz,
  type SinifGrubu,
} from './siniflar-veri';

import { BosDurum } from '@/components/bos-durum';
import { HataDurumu } from '@/components/hata-durumu';
import { SayfaBasligi } from '@/components/kabuk/sayfa-basligi';
import { Dugme } from '@/components/ui/button';
import { OnayKutusu } from '@/components/ui/checkbox';
import { Etiket } from '@/components/ui/input';
import { Kart } from '@/components/ui/kart';
import { Rozet } from '@/components/ui/rozet';
import { Secim } from '@/components/ui/secim';
import { useKurum } from '@/kurum/baglam';
import { hataMesaji, UygulamaHatasi } from '@/lib/api';
import { hesapIstek, sorguDizgesi } from '@/lib/hesap-istek';
import { useKademeler } from '@/lib/operasyon-verisi';
import { useSayfaliSorgu, yenidenDene } from '@/lib/sayfali-sorgu';
import { izinli } from '@/lib/yetki';

/**
 * Yonetici "Siniflar" sayfasi: `tur=sinif` gruplari kademeye gore listeler. Uye, atama ve sinif kodu
 * yonetimi mevcut grup detay sayfasindadir (`/[kurumId]/gruplar/[grupId]`); buradan oraya gidilir.
 */
export function SiniflarEkrani() {
  const { uyelik, rol } = useKurum();
  const kurumId = uyelik.kurumId;
  const yazabilir = izinli(rol, 'grup.yaz');
  const kimlik = useId();

  const [arsivGoster, setArsivGoster] = useState(false);
  const [kademeId, setKademeId] = useState('');
  const [formAcik, setFormAcik] = useState(false);
  const [bildirim, setBildirim] = useState<Bildirim>(null);

  const kademeler = useKademeler(kurumId);

  const sorgu = useSayfaliSorgu({
    // `gruplar` onekiyle baslar: grup olustur/duzenle/arsivle sorgusu bunu da tazeler.
    anahtar: [...gruplarAnahtari(kurumId), 'siniflar'],
    yol: `kurumlar/${kurumId}/gruplar`,
    sema: GrupListeYanitSema,
    sorgu: { tur: 'sinif', durum: arsivGoster ? 'hepsi' : 'aktif' },
    sayfaBoyutu: 100,
  });

  // Etkin atamalar tek istekle (en cok 200); sinif basina ayri istek atilmaz.
  const atamaSorgusu = useQuery({
    queryKey: [...gruplarAnahtari(kurumId), 'atamalar-kurum'],
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(`kurumlar/${kurumId}/atamalar${sorguDizgesi({ durum: 'etkin', limit: 200 })}`, {
        sema: AtamaListeYanitSema,
      }),
  });
  const atamalar = useMemo(
    () => atamalariGrupla(atamaSorgusu.data?.atamalar ?? []),
    [atamaSorgusu.data],
  );

  const tumSiniflar = useMemo(
    () => siniflariSuz(sorgu.data?.pages.flatMap((s) => s.gruplar) ?? [], { arsivGoster }),
    [sorgu.data, arsivGoster],
  );
  const siniflar = useMemo(
    () => (kademeId ? tumSiniflar.filter((s) => s.kademe_id === kademeId) : tumSiniflar),
    [tumSiniflar, kademeId],
  );
  const gruplar = useMemo(
    () => kademeyeGoreGrupla(siniflar, kademeler.liste),
    [siniflar, kademeler.liste],
  );

  const olusturEylemi = (
    <Dugme
      onClick={() => {
        setFormAcik(true);
      }}
    >
      <Plus aria-hidden />
      {t('siniflar.olustur')}
    </Dugme>
  );

  return (
    <>
      <SayfaBasligi baslik={t('siniflar.baslik')} aciklama={t('siniflar.aciklama')}>
        {yazabilir ? olusturEylemi : null}
      </SayfaBasligi>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        {kademeler.liste.length > 0 ? (
          <div className="w-48">
            <Secim
              aria-label={t('siniflar.kademeSuzgeci')}
              value={kademeId}
              onChange={(e) => {
                setKademeId(e.target.value);
              }}
            >
              <option value="">{t('siniflar.tumKademeler')}</option>
              {kademeler.liste.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.ad}
                </option>
              ))}
            </Secim>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <OnayKutusu
            id={`${kimlik}-arsiv`}
            checked={arsivGoster}
            onCheckedChange={(v) => {
              setArsivGoster(v === true);
            }}
          />
          <Etiket htmlFor={`${kimlik}-arsiv`}>{t('siniflar.arsivGoster')}</Etiket>
        </div>
      </div>

      <div className="mb-4 empty:hidden">
        <BildirimKutusu bildirim={bildirim} />
      </div>

      {sorgu.isPending ? (
        <Kart>
          <ListeIskeleti />
        </Kart>
      ) : sorgu.isError ? (
        <Kart>
          <HataDurumu
            baslik={t('siniflar.yuklenemedi')}
            aciklama={hataMesaji(sorgu.error)}
            istekNo={sorgu.error instanceof UygulamaHatasi ? sorgu.error.istekId : undefined}
            tekrarDene={() => void sorgu.refetch()}
          />
        </Kart>
      ) : siniflar.length === 0 ? (
        <Kart>
          <BosDurum
            className="py-14"
            ikon={Rows3}
            baslik={
              kademeId !== '' && tumSiniflar.length > 0
                ? t('siniflar.bosKademe')
                : t('siniflar.bosBaslik')
            }
            {...(kademeId === ''
              ? { aciklama: yazabilir ? t('siniflar.bosAciklama') : t('siniflar.bosYetkisiz') }
              : {})}
          >
            {yazabilir && kademeId === '' ? olusturEylemi : null}
          </BosDurum>
        </Kart>
      ) : (
        <div className="flex flex-col gap-6">
          {gruplar.map((g) => (
            <KademeBolumu
              key={g.kademe?.id ?? 'kademesiz'}
              grup={g}
              kurumId={kurumId}
              atamalar={atamalar}
              atamaYuklendi={!atamaSorgusu.isPending}
              atamaHata={atamaSorgusu.isError}
              basliklar={gruplar.length > 1 || g.kademe !== null}
            />
          ))}
          <Kart className="empty:hidden">
            <DahaFazla
              daha={sorgu.hasNextPage}
              yukleniyor={sorgu.isFetchingNextPage}
              yukle={() => void sorgu.fetchNextPage()}
            />
          </Kart>
        </div>
      )}

      <GrupFormu
        acik={formAcik}
        degisti={setFormAcik}
        kurumId={kurumId}
        grup={null}
        sabitTur="sinif"
        kademeler={kademeler.liste}
        bitti={(metin) => {
          setBildirim(basari(metin));
        }}
      />
    </>
  );
}

function KademeBolumu({
  grup,
  kurumId,
  atamalar,
  atamaYuklendi,
  atamaHata,
  basliklar,
}: {
  grup: SinifGrubu;
  kurumId: string;
  atamalar: ReturnType<typeof atamalariGrupla>;
  atamaYuklendi: boolean;
  atamaHata: boolean;
  basliklar: boolean;
}) {
  const baslikKimlik = useId();
  const baslik = grup.kademe?.ad ?? t('siniflar.kademesiz');
  return (
    <section aria-labelledby={basliklar ? baslikKimlik : undefined}>
      {basliklar ? (
        <h2
          id={baslikKimlik}
          className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-metin-ikincil"
        >
          {baslik}
          <span className="font-normal normal-case tracking-normal">({grup.siniflar.length})</span>
        </h2>
      ) : null}
      <Kart>
        <ul className="divide-y divide-kenar">
          {grup.siniflar.map((s) => {
            const sinifAtamalari = atamalar.get(s.id) ?? [];
            return (
              <li key={s.id}>
                <Link
                  href={`/${kurumId}/gruplar/${s.id}`}
                  className="block rounded-orta px-4 py-3 hover:bg-yuzey-ikincil"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold">{s.ad}</span>
                    {s.durum === 'arsiv' ? <Rozet>{t('hesap.gruplar.arsivde')}</Rozet> : null}
                  </span>
                  <span className="mt-0.5 block text-sm text-metin-ikincil">
                    {s.kapasite !== null
                      ? t('hesap.gruplar.uyeKapasite', { n: s.uye_sayisi, kapasite: s.kapasite })
                      : t('hesap.gruplar.uyeSayisi', { n: s.uye_sayisi })}
                  </span>
                  <span className="mt-1 block text-sm">
                    {atamaHata ? (
                      <span className="text-metin-ikincil">
                        {t('siniflar.atamalarYuklenemedi')}
                      </span>
                    ) : !atamaYuklendi ? (
                      <span className="text-metin-ikincil">{t('ortak.yukleniyor')}</span>
                    ) : sinifAtamalari.length === 0 ? (
                      <span className="text-metin-ikincil">{t('siniflar.ogretmenYok')}</span>
                    ) : (
                      <span className="flex flex-wrap gap-1.5">
                        {sinifAtamalari.map((a) => (
                          <Rozet key={a.id} ton="bilgi">
                            {atamaEtiketi(a, t('hesap.uye.adsiz'))}
                          </Rozet>
                        ))}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Kart>
    </section>
  );
}
