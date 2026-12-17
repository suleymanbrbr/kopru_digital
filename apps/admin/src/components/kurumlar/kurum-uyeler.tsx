'use client';

import { t } from '@kopru/i18n';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserCog, UserPlus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';

import { Alan, Secim } from '../ui/alan';
import { Dugme } from '../ui/dugme';
import { BosDurum, SorguHatasi, Yukleniyor } from '../ui/durum-gosterimi';
import { Kart, KartBasligi } from '../ui/kart';
import { OnayPenceresi } from '../ui/onay-penceresi';
import { Rozet, type RozetTonu } from '../ui/rozet';
import { Tablo, Td, Th } from '../ui/tablo';
import { Uyari } from '../ui/uyari';
import { hedefGecerli, hedefGovde, KisiHedefiAlani, type HedefTuru } from './kisi-hedefi';

import { platform } from '@/lib/api';
import { sahipMetni, tarih } from '@/lib/bicim';
import { useYonetici } from '@/lib/oturum';
import type { UyeEkleGovde, UyeEkleSonuc, Uyelik, UyelikListesi } from '@/lib/tipler';

const ROLLER = ['sahip', 'yonetici', 'ogretmen', 'ogrenci', 'veli'] as const;
const DURUMLAR = ['aktif', 'davetli', 'askida', 'ayrildi'] as const;

const DURUM_TONU: Record<Uyelik['durum'], RozetTonu> = {
  aktif: 'basari',
  davetli: 'bilgi',
  askida: 'uyari',
  ayrildi: 'notr',
};

/** Platformdan eklenebilen roller; rol degistirme yalniz kadro rolleri arasinda (api kurali). */
const EKLENEBILIR_ROLLER = ['sahip', 'yonetici', 'ogretmen', 'ogrenci'] as const;
const KADRO_ROLLERI = ['sahip', 'yonetici', 'ogretmen'] as const;

type Islem =
  | { tur: 'rol'; uye: Uyelik }
  | { tur: 'durum'; uye: Uyelik; durum: 'aktif' | 'askida' | 'ayrildi' };

const uyeAdi = (u: Uyelik) => u.gorunen_ad ?? t('yonetim.uyelik.adsiz');

/** Telefonla ya da e-postayla uye ekleme (kapali kayit, ADR 0012). Kullanici yoksa api olusturur. */
function UyeEklePenceresi({ kurumId, onKapat }: { kurumId: string; onKapat: () => void }) {
  const istemci = useQueryClient();
  const [hedefTur, setHedefTur] = useState<HedefTuru>('telefon');
  const [hedef, setHedef] = useState('');
  const [rol, setRol] = useState<UyeEkleGovde['rol']>('ogretmen');
  const [gorunenAd, setGorunenAd] = useState('');
  const [sonuc, setSonuc] = useState<UyeEkleSonuc | null>(null);
  const ekle = useMutation({
    mutationFn: (neden: string) => {
      const govde: UyeEkleGovde = {
        ...hedefGovde(hedefTur, hedef),
        rol,
        neden,
        ...(gorunenAd.trim() ? { gorunen_ad: gorunenAd.trim() } : {}),
      };
      return platform.yolla<UyeEkleSonuc>(`kurumlar/${kurumId}/uyelikler`, govde);
    },
    onSuccess: async (s) => {
      setSonuc(s);
      await istemci.invalidateQueries({ queryKey: ['kurum', kurumId] });
    },
  });
  if (sonuc) {
    return (
      <OnayPenceresi
        acik
        onKapat={onKapat}
        baslik={t('yonetim.uyelik.eklendi')}
        onayEtiketi={t('yonetim.ortak.kapat')}
        onOnayla={onKapat}
      >
        {sonuc.yeniden_etkinlestirildi ? (
          <Uyari ton="bilgi">{t('yonetim.uyelik.yenidenEtkinlesti')}</Uyari>
        ) : null}
        {sonuc.yeni_kullanici ? <Uyari ton="bilgi">{t('yonetim.uyelik.yeniHesap')}</Uyari> : null}
      </OnayPenceresi>
    );
  }
  return (
    <OnayPenceresi
      acik
      onKapat={onKapat}
      baslik={t('yonetim.uyelik.ekleBaslik')}
      aciklama={t('yonetim.uyelik.ekleAciklama')}
      neden={{ min: 10 }}
      onayEtiketi={t('yonetim.uyelik.ekleEtiket')}
      bekliyor={ekle.isPending}
      hata={ekle.error}
      gecerli={hedefGecerli(hedefTur, hedef)}
      onOnayla={(neden) => {
        ekle.mutate(neden);
      }}
    >
      <KisiHedefiAlani
        tur={hedefTur}
        deger={hedef}
        turDegisti={setHedefTur}
        degerDegisti={setHedef}
        telefonEtiketi={t('yonetim.uyelik.ekleTelefon')}
        epostaEtiketi={t('yonetim.uyelik.ekleEposta')}
      />
      <Secim
        etiket={t('yonetim.uyelik.ekleRol')}
        value={rol}
        onChange={(e) => {
          setRol(e.target.value as UyeEkleGovde['rol']);
        }}
      >
        {EKLENEBILIR_ROLLER.map((r) => (
          <option key={r} value={r}>
            {t(`roller.${r}`)}
          </option>
        ))}
      </Secim>
      <Alan
        etiket={t('yonetim.uyelik.ekleGorunenAd')}
        maxLength={200}
        value={gorunenAd}
        onChange={(e) => {
          setGorunenAd(e.target.value);
        }}
      />
    </OnayPenceresi>
  );
}

/** Rol degistirme ve durum (pasiflestir / cikar / etkinlestir) onay penceresi. */
function UyeIslemPenceresi({
  kurumId,
  islem,
  onKapat,
}: {
  kurumId: string;
  islem: Islem;
  onKapat: () => void;
}) {
  const istemci = useQueryClient();
  const { uye } = islem;
  const [rol, setRol] = useState<(typeof KADRO_ROLLERI)[number]>(
    KADRO_ROLLERI.find((r) => r !== uye.rol) ?? 'yonetici',
  );
  const uygula = useMutation({
    mutationFn: (neden: string) =>
      islem.tur === 'rol'
        ? platform.koy(`kurumlar/${kurumId}/uyelikler/${uye.uyelik_id}/rol`, { rol, neden })
        : platform.koy(`kurumlar/${kurumId}/uyelikler/${uye.uyelik_id}/durum`, {
            durum: islem.durum,
            neden,
          }),
    onSuccess: async () => {
      await istemci.invalidateQueries({ queryKey: ['kurum', kurumId] });
      onKapat();
    },
  });
  const ad = uyeAdi(uye);
  const baslik =
    islem.tur === 'rol'
      ? t('yonetim.uyelik.rolDegistirBaslik', { ad })
      : islem.durum === 'askida'
        ? t('yonetim.uyelik.pasiflestirBaslik', { ad })
        : islem.durum === 'ayrildi'
          ? t('yonetim.uyelik.cikarBaslik', { ad })
          : t('yonetim.uyelik.etkinlestirBaslik', { ad });
  const aciklama =
    islem.tur === 'durum'
      ? islem.durum === 'askida'
        ? t('yonetim.uyelik.pasiflestirAciklama')
        : islem.durum === 'ayrildi'
          ? t('yonetim.uyelik.cikarAciklama')
          : undefined
      : undefined;
  return (
    <OnayPenceresi
      acik
      onKapat={onKapat}
      baslik={baslik}
      aciklama={aciklama}
      neden={{ min: 10 }}
      tehlike={islem.tur === 'durum' && islem.durum === 'ayrildi'}
      onayEtiketi={
        islem.tur === 'rol'
          ? t('yonetim.uyelik.rolDegistirEtiket')
          : islem.durum === 'askida'
            ? t('yonetim.uyelik.pasiflestir')
            : islem.durum === 'ayrildi'
              ? t('yonetim.uyelik.cikar')
              : t('yonetim.uyelik.etkinlestir')
      }
      bekliyor={uygula.isPending}
      hata={uygula.error}
      onOnayla={(neden) => {
        uygula.mutate(neden);
      }}
    >
      {islem.tur === 'rol' ? (
        <Secim
          etiket={t('yonetim.uyelik.yeniRol')}
          value={rol}
          onChange={(e) => {
            setRol(e.target.value as (typeof KADRO_ROLLERI)[number]);
          }}
        >
          {KADRO_ROLLERI.filter((r) => r !== uye.rol).map((r) => (
            <option key={r} value={r}>
              {t(`roller.${r}`)}
            </option>
          ))}
        </Secim>
      ) : null}
    </OnayPenceresi>
  );
}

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
  const yonetici = useYonetici();
  const [ekleAcik, setEkleAcik] = useState(false);
  const [islem, setIslem] = useState<Islem | null>(null);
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
      {yonetici ? (
        <div className="mb-4">
          <Dugme
            onClick={() => {
              setEkleAcik(true);
            }}
          >
            <UserPlus aria-hidden />
            {t('yonetim.uyelik.ekle')}
          </Dugme>
        </div>
      ) : null}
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
                    <Td className="whitespace-nowrap text-metin-ikincil">{sahipMetni(u)}</Td>
                    <Td className="whitespace-nowrap">{tarih(u.created_at)}</Td>
                    <Td className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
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
                        {yonetici &&
                        (u.durum === 'aktif' || u.durum === 'askida') &&
                        (KADRO_ROLLERI as readonly string[]).includes(u.rol) ? (
                          <Dugme
                            gorunum="ikincil"
                            boyut="sm"
                            aria-label={`${t('yonetim.uyelik.rolDegistir')}: ${ad}`}
                            onClick={() => {
                              setIslem({ tur: 'rol', uye: u });
                            }}
                          >
                            {t('yonetim.uyelik.rolDegistir')}
                          </Dugme>
                        ) : null}
                        {yonetici && u.durum === 'aktif' ? (
                          <Dugme
                            gorunum="ikincil"
                            boyut="sm"
                            aria-label={`${t('yonetim.uyelik.pasiflestir')}: ${ad}`}
                            onClick={() => {
                              setIslem({ tur: 'durum', uye: u, durum: 'askida' });
                            }}
                          >
                            {t('yonetim.uyelik.pasiflestir')}
                          </Dugme>
                        ) : null}
                        {yonetici && (u.durum === 'askida' || u.durum === 'ayrildi') ? (
                          <Dugme
                            gorunum="ikincil"
                            boyut="sm"
                            aria-label={`${t('yonetim.uyelik.etkinlestir')}: ${ad}`}
                            onClick={() => {
                              setIslem({ tur: 'durum', uye: u, durum: 'aktif' });
                            }}
                          >
                            {t('yonetim.uyelik.etkinlestir')}
                          </Dugme>
                        ) : null}
                        {yonetici && (u.durum === 'aktif' || u.durum === 'askida') ? (
                          <Dugme
                            gorunum="tehlike"
                            boyut="sm"
                            aria-label={`${t('yonetim.uyelik.cikar')}: ${ad}`}
                            onClick={() => {
                              setIslem({ tur: 'durum', uye: u, durum: 'ayrildi' });
                            }}
                          >
                            {t('yonetim.uyelik.cikar')}
                          </Dugme>
                        ) : null}
                      </div>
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
      {ekleAcik ? (
        <UyeEklePenceresi
          kurumId={kurumId}
          onKapat={() => {
            setEkleAcik(false);
          }}
        />
      ) : null}
      {islem ? (
        <UyeIslemPenceresi
          kurumId={kurumId}
          islem={islem}
          onKapat={() => {
            setIslem(null);
          }}
        />
      ) : null}
    </Kart>
  );
}
