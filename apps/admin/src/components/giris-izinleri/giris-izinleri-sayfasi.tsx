'use client';

import { t } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alan } from '../ui/alan';
import { Dugme } from '../ui/dugme';
import { BosDurum, SorguHatasi, Yukleniyor } from '../ui/durum-gosterimi';
import { Kart, KartBasligi, SayfaBasligi } from '../ui/kart';
import { OnayPenceresi } from '../ui/onay-penceresi';
import { Tablo, Td, Th } from '../ui/tablo';
import { Uyari } from '../ui/uyari';

import { platform } from '@/lib/api';
import { tarihSaat } from '@/lib/bicim';
import { hataMetni } from '@/lib/hata';
import { useYonetici } from '@/lib/oturum';
import type { GirisIzni, GirisIzniGovde, GirisIzniListesi } from '@/lib/tipler';

const ANAHTAR = ['giris-izinleri'] as const;

function YeniNumara() {
  const istemci = useQueryClient();
  const [telefon, setTelefon] = useState('');
  const [not, setNot] = useState('');
  const [basari, setBasari] = useState(false);

  const ekle = useMutation({
    mutationFn: () => {
      const govde: GirisIzniGovde = {
        telefon: telefon.trim(),
        ...(not.trim() ? { not: not.trim() } : {}),
      };
      return platform.yolla('giris-izinleri', govde);
    },
    onSuccess: async () => {
      setBasari(true);
      setTelefon('');
      setNot('');
      await istemci.invalidateQueries({ queryKey: ANAHTAR });
    },
  });

  const gonder = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (telefon.trim().length < 7) return;
    setBasari(false);
    ekle.mutate();
  };

  return (
    <Kart aria-labelledby="yeni-numara">
      <KartBasligi id="yeni-numara" baslik={t('yonetim.girisIzinleri.yeni')} />
      {basari ? (
        <Uyari ton="basari" className="mb-3">
          {t('yonetim.girisIzinleri.eklendi')}
        </Uyari>
      ) : null}
      {ekle.error ? (
        <Uyari ton="hata" className="mb-3">
          {hataMetni(ekle.error)}
        </Uyari>
      ) : null}
      <form onSubmit={gonder} className="grid gap-4 sm:grid-cols-2">
        <Alan
          etiket={t('yonetim.girisIzinleri.telefon')}
          yardim={t('yonetim.girisIzinleri.telefonIpucu')}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={20}
          value={telefon}
          onChange={(e) => {
            setTelefon(e.target.value);
          }}
          required
        />
        <Alan
          etiket={t('yonetim.girisIzinleri.not')}
          yardim={t('yonetim.girisIzinleri.notIpucu')}
          maxLength={60}
          value={not}
          onChange={(e) => {
            setNot(e.target.value);
          }}
        />
        <div className="sm:col-span-2">
          <Dugme type="submit" disabled={telefon.trim().length < 7 || ekle.isPending}>
            {t('yonetim.girisIzinleri.ekle')}
          </Dugme>
        </div>
      </form>
    </Kart>
  );
}

export function GirisIzinleriSayfasi() {
  const yonetici = useYonetici();
  const istemci = useQueryClient();
  const [silinecek, setSilinecek] = useState<GirisIzni | null>(null);
  const [silindi, setSilindi] = useState(false);

  const sorgu = useQuery({
    queryKey: ANAHTAR,
    queryFn: () => platform.al<GirisIzniListesi>('giris-izinleri'),
    enabled: yonetici,
  });
  const sil = useMutation({
    mutationFn: (id: string) => platform.yolla(`giris-izinleri/${id}/sil`),
    onSuccess: async () => {
      setSilinecek(null);
      setSilindi(true);
      await istemci.invalidateQueries({ queryKey: ANAHTAR });
    },
  });

  if (!yonetici) {
    return (
      <>
        <SayfaBasligi baslik={t('yonetim.girisIzinleri.baslik')} />
        <Uyari ton="uyari">{t('yonetim.ortak.yalnizYonetici')}</Uyari>
      </>
    );
  }

  return (
    <>
      <SayfaBasligi
        baslik={t('yonetim.girisIzinleri.baslik')}
        aciklama={t('yonetim.girisIzinleri.aciklama')}
      />
      <div className="flex flex-col gap-4">
        {sorgu.data ? (
          <Uyari ton={sorgu.data.mod === 'zorunlu' ? 'bilgi' : 'uyari'}>
            {sorgu.data.mod === 'zorunlu'
              ? t('yonetim.girisIzinleri.modZorunlu')
              : t('yonetim.girisIzinleri.modKapali')}
            {sorgu.data.env_tohum_sayisi > 0
              ? ` ${t('yonetim.girisIzinleri.envTohum', { n: sorgu.data.env_tohum_sayisi })}`
              : ''}
          </Uyari>
        ) : null}

        <YeniNumara />

        <Kart aria-labelledby="izin-liste">
          <KartBasligi id="izin-liste" baslik={t('yonetim.girisIzinleri.liste')} />
          {silindi ? (
            <Uyari ton="basari" className="mb-3">
              {t('yonetim.girisIzinleri.silindi')}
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
          ) : sorgu.data.izinler.length === 0 ? (
            <BosDurum>{t('yonetim.girisIzinleri.bos')}</BosDurum>
          ) : (
            <Tablo etiket={t('yonetim.girisIzinleri.listeTablo')}>
              <thead>
                <tr>
                  <Th>{t('yonetim.girisIzinleri.sutunTelefon')}</Th>
                  <Th>{t('yonetim.girisIzinleri.sutunNot')}</Th>
                  <Th>{t('yonetim.girisIzinleri.sutunEklenme')}</Th>
                  <Th className="text-right">{t('yonetim.ortak.islem')}</Th>
                </tr>
              </thead>
              <tbody>
                {sorgu.data.izinler.map((i) => (
                  <tr key={i.id}>
                    <Td className="font-mono text-xs whitespace-nowrap">{i.telefon_maskeli}</Td>
                    <Td>{i.not ?? '—'}</Td>
                    <Td className="text-xs whitespace-nowrap">{tarihSaat(i.created_at)}</Td>
                    <Td className="text-right">
                      <Dugme
                        gorunum="ikincil"
                        boyut="sm"
                        aria-label={`${t('yonetim.girisIzinleri.sil')}: ${i.not ?? i.telefon_maskeli}`}
                        onClick={() => {
                          sil.reset();
                          setSilindi(false);
                          setSilinecek(i);
                        }}
                      >
                        {t('yonetim.girisIzinleri.sil')}
                      </Dugme>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Tablo>
          )}
        </Kart>
      </div>

      <OnayPenceresi
        acik={silinecek !== null}
        onKapat={() => {
          sil.reset();
          setSilinecek(null);
        }}
        baslik={t('yonetim.girisIzinleri.silOnayBaslik')}
        aciklama={t('yonetim.girisIzinleri.silOnayMetin', {
          telefon: silinecek ? (silinecek.not ?? silinecek.telefon_maskeli) : '',
        })}
        onayEtiketi={t('yonetim.girisIzinleri.sil')}
        tehlike
        bekliyor={sil.isPending}
        hata={sil.error}
        onOnayla={() => {
          if (silinecek) sil.mutate(silinecek.id);
        }}
      />
    </>
  );
}
