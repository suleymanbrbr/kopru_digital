'use client';

import type { DenemeKuraliTipi } from '@kopru/contracts';
import { DenemeKuraliListeYanitSema } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { BosDurum } from '@/components/bos-durum';
import { BransSecenekleri } from '@/components/brans-secenekleri';
import { HataDurumu } from '@/components/hata-durumu';
import { ListeIskeleti, basari, basarisiz, type Bildirim } from '@/components/hesap/ortak';
import { Alan } from '@/components/operasyon/ortak';
import { Dugme } from '@/components/ui/button';
import { Pencere } from '@/components/ui/pencere';
import { Rozet } from '@/components/ui/rozet';
import { Secim } from '@/components/ui/secim';
import { hataMesaji } from '@/lib/api';
import { ogrenmeIstek } from '@/lib/hesap-istek';
import { ogrenmeAnahtari, useOgrenmeYenile } from '@/lib/ogrenme/veri';

/** Ad -> `ozel_` kodu (Turkce harfler ASCII'ye, en cok 59 karakter). */
export function ozelTurKodu(ad: string): string {
  const slug = ad
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ç', 'c')
    .replaceAll('ğ', 'g')
    .replaceAll('ı', 'i')
    .replaceAll('ö', 'o')
    .replaceAll('ş', 's')
    .replaceAll('ü', 'u')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `ozel_${slug || 'tur'}`;
}

interface BolumTaslagi {
  brans: string;
  ad: string;
  soru: string;
}

/**
 * Kurum ozel sinav turleri (sartname: "Kurum kendi deneme turunu tanimlar"): liste, ekleme, pasife alma.
 * Global turler (LGS/TYT/AYT/YDT) yalniz okunur; yazma `deneme.yaz` kurum kapsami ister (sahip/yonetici).
 */
export function OzelTurYonetimi({
  kurumId,
  bildirim,
}: {
  kurumId: string;
  bildirim: (b: Bildirim) => void;
}) {
  const yenile = useOgrenmeYenile(kurumId);
  const [formAcik, setFormAcik] = useState(false);
  const liste = useQuery({
    queryKey: [...ogrenmeAnahtari(kurumId), 'deneme-kurallari', 'kurum-tumu'],
    queryFn: () =>
      ogrenmeIstek(`kurumlar/${kurumId}/deneme-kurallari`, { sema: DenemeKuraliListeYanitSema }),
  });
  const pasif = useMutation({
    mutationFn: (k: DenemeKuraliTipi) =>
      ogrenmeIstek(`kurumlar/${kurumId}/deneme-kurallari/${k.id}`, {
        yontem: 'PATCH',
        govde: { surum: k.surum, aktif: !k.aktif },
      }),
    onSuccess: async () => {
      await yenile();
      bildirim(basari(t('ogrenme.deneme.ozelTur.guncellendi')));
    },
    onError: (h) => {
      bildirim(basarisiz(h));
    },
  });
  const ozeller = (liste.data?.kurallar ?? []).filter((k) => !k.global);

  return (
    <section
      aria-label={t('ogrenme.deneme.ozelTur.baslik')}
      className="mt-4 rounded-buyuk border border-kenar bg-yuzey p-4"
      data-testid="ozel-tur-yonetimi"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{t('ogrenme.deneme.ozelTur.baslik')}</h2>
          <p className="text-sm text-metin-ikincil">{t('ogrenme.deneme.ozelTur.aciklama')}</p>
        </div>
        <Dugme
          onClick={() => {
            setFormAcik(true);
          }}
        >
          <Plus aria-hidden />
          {t('ogrenme.deneme.ozelTur.yeni')}
        </Dugme>
      </div>
      <div className="mt-3">
        {liste.isPending ? (
          <ListeIskeleti satir={2} />
        ) : liste.isError ? (
          <HataDurumu
            baslik={t('ogrenme.deneme.ozelTur.yuklenemedi')}
            aciklama={hataMesaji(liste.error)}
            tekrarDene={() => void liste.refetch()}
          />
        ) : ozeller.length === 0 ? (
          <BosDurum
            ikon={ClipboardList}
            baslik={t('ogrenme.deneme.ozelTur.bos')}
            aciklama={t('ogrenme.deneme.ozelTur.bosAciklama')}
          />
        ) : (
          <ul className="divide-y divide-kenar">
            {ozeller.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {k.ad}{' '}
                    {!k.aktif ? (
                      <Rozet ton="notr">{t('ogrenme.deneme.ozelTur.pasif')}</Rozet>
                    ) : null}
                  </p>
                  <p className="text-sm text-metin-ikincil">
                    {t('ogrenme.deneme.ozelTur.ozet', {
                      bolum: k.bolumler.length,
                      soru: k.toplam_soru_sayisi,
                      katsayi: String(k.yanlis_katsayisi).replace('.', ','),
                    })}
                  </p>
                </div>
                <Dugme
                  gorunum="ikincil"
                  boyut="sm"
                  disabled={pasif.isPending}
                  onClick={() => {
                    pasif.mutate(k);
                  }}
                >
                  {k.aktif
                    ? t('ogrenme.deneme.ozelTur.pasifeAl')
                    : t('ogrenme.deneme.ozelTur.etkinlestir')}
                </Dugme>
              </li>
            ))}
          </ul>
        )}
      </div>
      {formAcik ? (
        <OzelTurFormu
          kurumId={kurumId}
          kapat={() => {
            setFormAcik(false);
          }}
          bitti={() => {
            setFormAcik(false);
            bildirim(basari(t('ogrenme.deneme.ozelTur.eklendi')));
          }}
        />
      ) : null}
    </section>
  );
}

function OzelTurFormu({
  kurumId,
  kapat,
  bitti,
}: {
  kurumId: string;
  kapat: () => void;
  bitti: () => void;
}) {
  const yenile = useOgrenmeYenile(kurumId);
  const [ad, setAd] = useState('');
  const [katsayi, setKatsayi] = useState('0.25');
  const [sure, setSure] = useState('');
  const [bolumler, setBolumler] = useState<BolumTaslagi[]>([{ brans: '', ad: '', soru: '20' }]);
  const [hata, setHata] = useState<string | null>(null);

  const kaydet = useMutation({
    mutationFn: () =>
      ogrenmeIstek(`kurumlar/${kurumId}/deneme-kurallari`, {
        govde: {
          kod: ozelTurKodu(ad),
          ad: ad.trim(),
          yanlis_katsayisi: Number(katsayi.replace(',', '.')),
          ...(sure.trim() ? { toplam_sure_dk: Number(sure) } : {}),
          bolumler: bolumler.map((b, i) => ({
            bolum_kodu: `${b.brans}_${String(i + 1)}`,
            brans_kodu: b.brans,
            ad: b.ad.trim(),
            soru_sayisi: Number(b.soru),
          })),
        },
      }),
    onSuccess: async () => {
      await yenile();
      bitti();
    },
    onError: (h) => {
      setHata(hataMesaji(h));
    },
  });

  const guncelle = (i: number, ek: Partial<BolumTaslagi>) => {
    setBolumler((o) => o.map((b, j) => (j === i ? { ...b, ...ek } : b)));
  };

  const dogrula = (): string | null => {
    if (!ad.trim()) return t('ogrenme.deneme.ozelTur.hata.ad');
    const k = Number(katsayi.replace(',', '.'));
    if (!Number.isFinite(k) || k < 0 || k > 1) return t('ogrenme.deneme.ozelTur.hata.katsayi');
    if (
      sure.trim() &&
      !(Number.isInteger(Number(sure)) && Number(sure) >= 1 && Number(sure) <= 1000)
    ) {
      return t('ogrenme.deneme.ozelTur.hata.sure');
    }
    for (const b of bolumler) {
      const n = Number(b.soru);
      if (!b.brans || !b.ad.trim() || !Number.isInteger(n) || n < 1 || n > 200) {
        return t('ogrenme.deneme.ozelTur.hata.bolum');
      }
    }
    return null;
  };

  return (
    <Pencere
      acik
      degisti={(a) => {
        if (!a) kapat();
      }}
      baslik={t('ogrenme.deneme.ozelTur.yeni')}
      aciklama={t('ogrenme.deneme.ozelTur.formAciklama')}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const h = dogrula();
          setHata(h);
          if (!h) kaydet.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <Alan etiket={t('ogrenme.deneme.ozelTur.ad')}>
          {(o) => (
            <input
              {...o}
              value={ad}
              maxLength={200}
              onChange={(e) => {
                setAd(e.target.value);
              }}
              className="h-11 w-full rounded-orta border border-kenar bg-yuzey px-3 text-base"
            />
          )}
        </Alan>
        <div className="grid grid-cols-2 gap-3">
          <Alan
            etiket={t('ogrenme.deneme.ozelTur.katsayi')}
            yardim={t('ogrenme.deneme.ozelTur.katsayiYardim')}
          >
            {(o) => (
              <input
                {...o}
                inputMode="decimal"
                value={katsayi}
                onChange={(e) => {
                  setKatsayi(e.target.value);
                }}
                className="h-11 w-full rounded-orta border border-kenar bg-yuzey px-3 text-base"
              />
            )}
          </Alan>
          <Alan etiket={t('ogrenme.deneme.ozelTur.sure')}>
            {(o) => (
              <input
                {...o}
                inputMode="numeric"
                value={sure}
                onChange={(e) => {
                  setSure(e.target.value);
                }}
                className="h-11 w-full rounded-orta border border-kenar bg-yuzey px-3 text-base"
              />
            )}
          </Alan>
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium">
            {t('ogrenme.deneme.ozelTur.bolumler')}
          </legend>
          {bolumler.map((b, i) => (
            <div
              key={i}
              className="grid grid-cols-[1fr_1fr_5rem_auto] items-end gap-2"
              data-testid="ozel-tur-bolum"
            >
              <Alan etiket={t('ogrenme.deneme.ozelTur.bolumAdi', { n: i + 1 })}>
                {(o) => (
                  <input
                    {...o}
                    value={b.ad}
                    maxLength={200}
                    onChange={(e) => {
                      guncelle(i, { ad: e.target.value });
                    }}
                    className="h-11 w-full rounded-orta border border-kenar bg-yuzey px-3 text-base"
                  />
                )}
              </Alan>
              <Alan etiket={t('ogrenme.deneme.ozelTur.brans')}>
                {(o) => (
                  <Secim
                    {...o}
                    value={b.brans}
                    onChange={(e) => {
                      guncelle(i, { brans: e.target.value });
                    }}
                  >
                    <option value="">{t('ogrenme.deneme.ozelTur.bransSec')}</option>
                    <BransSecenekleri kurumId={kurumId} />
                  </Secim>
                )}
              </Alan>
              <Alan etiket={t('ogrenme.deneme.ozelTur.soru')}>
                {(o) => (
                  <input
                    {...o}
                    inputMode="numeric"
                    value={b.soru}
                    onChange={(e) => {
                      guncelle(i, { soru: e.target.value });
                    }}
                    className="h-11 w-full rounded-orta border border-kenar bg-yuzey px-3 text-base"
                  />
                )}
              </Alan>
              <Dugme
                type="button"
                gorunum="ikincil"
                disabled={bolumler.length === 1}
                aria-label={t('ogrenme.deneme.ozelTur.bolumSil', { n: i + 1 })}
                onClick={() => {
                  setBolumler((o) => o.filter((_, j) => j !== i));
                }}
              >
                <Trash2 aria-hidden />
              </Dugme>
            </div>
          ))}
          <Dugme
            type="button"
            gorunum="ikincil"
            className="self-start"
            disabled={bolumler.length >= 40}
            onClick={() => {
              setBolumler((o) => [...o, { brans: '', ad: '', soru: '20' }]);
            }}
          >
            <Plus aria-hidden />
            {t('ogrenme.deneme.ozelTur.bolumEkle')}
          </Dugme>
        </fieldset>
        {hata ? (
          <p role="alert" className="text-sm text-hata">
            {hata}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Dugme type="button" gorunum="ikincil" onClick={kapat}>
            {t('ortak.vazgec')}
          </Dugme>
          <Dugme type="submit" disabled={kaydet.isPending}>
            {kaydet.isPending ? t('ortak.yukleniyor') : t('ogrenme.deneme.ozelTur.kaydet')}
          </Dugme>
        </div>
      </form>
    </Pencere>
  );
}
