'use client';

import { UyeListeYanitSema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { Search, Users, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { DavetBolumu } from '../davetler/davet-bolumu';
import { Bolum, DahaFazla, ListeIskeleti, tarihYaz } from '../ortak';

import { BosDurum } from '@/components/bos-durum';
import { HataDurumu } from '@/components/hata-durumu';
import { BolumKapisi } from '@/components/kabuk/bolum-yer-tutucu';
import { SayfaBasligi } from '@/components/kabuk/sayfa-basligi';
import { Dugme, dugmeStili } from '@/components/ui/button';
import { Girdi } from '@/components/ui/input';
import { Rozet } from '@/components/ui/rozet';
import { useKurum } from '@/kurum/baglam';
import { hataMesaji } from '@/lib/api';
import { useSayfaliSorgu } from '@/lib/sayfali-sorgu';
import { trSirala } from '@/lib/sirala';
import { izinli } from '@/lib/yetki';

/** `ogrenciler` ve `ogretmenler` bolumleri: uye listesi + davetler. */
export function UyeBolumu({ rolu }: { rolu: 'ogrenci' | 'ogretmen' }) {
  const kopya = rolu === 'ogrenci' ? 'ogrenciler' : 'ogretmenler';
  return (
    <BolumKapisi bolum={kopya}>
      <UyeIcerigi rolu={rolu} />
    </BolumKapisi>
  );
}

function UyeIcerigi({ rolu }: { rolu: 'ogrenci' | 'ogretmen' }) {
  const { uyelik, rol, acikModuller } = useKurum();
  const kurumId = uyelik.kurumId;
  const kopya = rolu === 'ogrenci' ? 'ogrenciler' : 'ogretmenler';
  const davetEdebilir = izinli(rol, 'davet.yaz');
  const finansAcik = acikModuller.includes('finans') && izinli(rol, 'finans.oku');
  // Her liste aranabilir; ogrenci listesi ayrica aktif/arsiv ayrilir.
  const [arama, setArama] = useState('');
  const [q, setQ] = useState('');
  const [arsiv, setArsiv] = useState(false);
  useEffect(() => {
    const z = setTimeout(() => {
      setQ(arama.trim());
    }, 300);
    return () => {
      clearTimeout(z);
    };
  }, [arama]);
  const suzulmus = q !== '' || arsiv;

  const sorgu = useSayfaliSorgu({
    anahtar: ['hesap', kurumId, 'uyelikler'],
    yol: `kurumlar/${kurumId}/uyelikler`,
    sema: UyeListeYanitSema,
    sorgu: {
      rol: rolu,
      ...(q ? { q } : {}),
      ...(rolu === 'ogrenci' ? { durum: arsiv ? 'ayrildi' : 'aktif' } : {}),
    },
  });
  const uyeler = useMemo(
    () => trSirala(sorgu.data?.pages.flatMap((s) => s.uyeler) ?? [], (u) => u.gorunen_ad),
    [sorgu.data],
  );

  // Ogretmen yalniz ogrenci davet eder; yonetici rolunu yalniz sahip davet eder.
  const roller =
    rolu === 'ogrenci'
      ? (['ogrenci'] as const)
      : rol === 'sahip'
        ? (['ogretmen', 'yonetici'] as const)
        : (['ogretmen'] as const);

  return (
    <>
      <SayfaBasligi baslik={t(`hesap.${kopya}.baslik`)} aciklama={t(`hesap.${kopya}.aciklama`)} />
      <div className="flex flex-col gap-6">
        <Bolum baslik={t(`hesap.${kopya}.uyeler`)}>
          <div className="flex flex-col gap-3 border-b border-kenar p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="uye-ara" className="sr-only">
                {t('hesap.ogrenciler.araEtiketi')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-metin-ikincil"
                aria-hidden
              />
              <Girdi
                id="uye-ara"
                type="search"
                className="pl-9"
                placeholder={t(`hesap.${kopya}.ara`)}
                value={arama}
                onChange={(e) => {
                  setArama(e.target.value);
                }}
              />
            </div>
            {rolu === 'ogrenci' ? (
              <div
                role="group"
                aria-label={t('hesap.ogrenciler.durumEtiketi')}
                className="flex gap-2"
              >
                {([false, true] as const).map((a) => (
                  <Dugme
                    key={String(a)}
                    boyut="sm"
                    gorunum="ikincil"
                    className={arsiv === a ? 'border-birincil bg-birincil-yumusak' : undefined}
                    aria-pressed={arsiv === a}
                    onClick={() => {
                      setArsiv(a);
                    }}
                  >
                    {t(a ? 'hesap.ogrenciler.durum.ayrildi' : 'hesap.ogrenciler.durum.aktif')}
                  </Dugme>
                ))}
              </div>
            ) : null}
          </div>
          {sorgu.isPending ? (
            <ListeIskeleti />
          ) : sorgu.isError ? (
            <HataDurumu
              baslik={t(`hesap.${kopya}.uyelerYuklenemedi`)}
              aciklama={hataMesaji(sorgu.error)}
              tekrarDene={() => void sorgu.refetch()}
              className="py-8"
            />
          ) : uyeler.length === 0 ? (
            <BosDurum
              className="py-10"
              ikon={Users}
              baslik={
                q !== ''
                  ? t('hesap.ogrenciler.aramaSonucuYok')
                  : arsiv
                    ? t('hesap.ogrenciler.arsivBos')
                    : t(`hesap.${kopya}.uyelerBos`)
              }
              aciklama={
                q !== ''
                  ? t('hesap.ogrenciler.aramaSonucuYokAciklama')
                  : arsiv
                    ? t('hesap.ogrenciler.arsivBosAciklama')
                    : suzulmus
                      ? undefined
                      : t(`hesap.${kopya}.uyelerBosAciklama`)
              }
            />
          ) : (
            <>
              <ul className="divide-y divide-kenar">
                {uyeler.map((u) => (
                  <li key={u.uyelik_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      {rolu === 'ogrenci' ? (
                        <Link
                          href={`/${kurumId}/ogrenciler/${u.uyelik_id}?sekme=profil`}
                          className="block truncate font-medium hover:underline"
                          aria-label={t('hesap.ogrenciler.profilEtiketi', {
                            ad: u.gorunen_ad ?? t('hesap.uye.adsiz'),
                          })}
                        >
                          {u.gorunen_ad ?? t('hesap.uye.adsiz')}
                        </Link>
                      ) : (
                        <p className="truncate font-medium">
                          {u.gorunen_ad ?? t('hesap.uye.adsiz')}
                        </p>
                      )}
                      {u.katildi_at ? (
                        <p className="text-sm text-metin-ikincil">
                          {t('hesap.uye.katildi', { tarih: tarihYaz(u.katildi_at) })}
                        </p>
                      ) : null}
                    </div>
                    {rolu === 'ogrenci' && finansAcik && u.durum === 'aktif' ? (
                      <Link
                        href={`/${kurumId}/finans/ogrenci/${u.uyelik_id}`}
                        className={dugmeStili({ gorunum: 'ikincil', boyut: 'sm' })}
                        aria-label={t('hesap.ogrenciler.finansEtiketi', {
                          ad: u.gorunen_ad ?? t('hesap.uye.adsiz'),
                        })}
                      >
                        <Wallet aria-hidden />
                        {t('hesap.ogrenciler.finansBaglanti')}
                      </Link>
                    ) : null}
                    {rolu === 'ogrenci' ? (
                      <Link
                        href={`/${kurumId}/ogrenciler/${u.uyelik_id}?sekme=kocluk`}
                        className={dugmeStili({ gorunum: 'ikincil', boyut: 'sm' })}
                        aria-label={t('kocluk.baglantiEtiketi', {
                          ad: u.gorunen_ad ?? t('hesap.uye.adsiz'),
                        })}
                      >
                        {t('kocluk.sekme')}
                      </Link>
                    ) : null}
                    {rolu === 'ogrenci' && acikModuller.includes('oyunlastirma') ? (
                      <Link
                        href={`/${kurumId}/ogrenciler/${u.uyelik_id}?sekme=ozet`}
                        className={dugmeStili({ gorunum: 'ikincil', boyut: 'sm' })}
                        aria-label={t('motivasyon.ozet.baglantiEtiketi', {
                          ad: u.gorunen_ad ?? t('hesap.uye.adsiz'),
                        })}
                      >
                        {t('motivasyon.ozet.baglanti')}
                      </Link>
                    ) : null}
                    <Rozet ton={u.durum === 'aktif' ? 'basari' : 'notr'}>
                      {t(`hesap.uye.durum.${u.durum}`)}
                    </Rozet>
                  </li>
                ))}
              </ul>
              <DahaFazla
                daha={sorgu.hasNextPage}
                yukleniyor={sorgu.isFetchingNextPage}
                yukle={() => void sorgu.fetchNextPage()}
              />
            </>
          )}
        </Bolum>

        {davetEdebilir ? (
          <DavetBolumu
            kurumId={kurumId}
            rolu={roller}
            roller={roller}
            grupSecilebilir={rolu === 'ogrenci'}
          />
        ) : null}
      </div>
    </>
  );
}
