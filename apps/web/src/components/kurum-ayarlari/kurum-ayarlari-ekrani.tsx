'use client';

import { t, type MessageKey } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useId, useState, type SyntheticEvent } from 'react';

import { HataDurumu } from '@/components/hata-durumu';
import {
  BildirimKutusu,
  basari,
  basarisiz,
  ListeIskeleti,
  tarihYaz,
  type Bildirim,
} from '@/components/hesap/ortak';
import { BolumKapisi } from '@/components/kabuk/bolum-yer-tutucu';
import { SayfaBasligi } from '@/components/kabuk/sayfa-basligi';
import { Alan } from '@/components/operasyon/ortak';
import { Dugme, dugmeStili } from '@/components/ui/button';
import { Girdi } from '@/components/ui/input';
import { Kart } from '@/components/ui/kart';
import { Secim } from '@/components/ui/secim';
import { useKurum } from '@/kurum/baglam';
import { hataMesaji } from '@/lib/api';
import { hesapIstek } from '@/lib/hesap-istek';
import {
  degisenAlanlar,
  formHatalari,
  formuKur,
  KurumAyarSema,
  SAAT_DILIMLERI,
  type KurumAyar,
  type KurumFormHatalari,
  type KurumFormu,
} from '@/lib/kurum-ayarlari';
import { yenidenDene } from '@/lib/sayfali-sorgu';
import { izinli } from '@/lib/yetki';
import { useOturum } from '@/oturum/saglayici';

/** Yonetici/sahip: kurum adi, saat dilimi, vurgu rengi ve (varsa) logo; kurum ozeti. */
export function KurumAyarlariEkrani() {
  return (
    <BolumKapisi bolum="kurum">
      <KurumAyarlariIcerigi />
    </BolumKapisi>
  );
}

const anahtar = (kurumId: string) => ['hesap', kurumId, 'kurum'] as const;

function KurumAyarlariIcerigi() {
  const { uyelik } = useKurum();
  const kurumId = uyelik.kurumId;
  const q = useQuery({
    queryKey: anahtar(kurumId),
    retry: yenidenDene,
    queryFn: () => hesapIstek(`kurumlar/${kurumId}`, { sema: KurumAyarSema }),
  });

  return (
    <>
      <SayfaBasligi baslik={t('kurumAyarlari.baslik')} aciklama={t('kurumAyarlari.aciklama')} />
      {q.isPending ? (
        <Kart>
          <ListeIskeleti satir={4} />
        </Kart>
      ) : q.isError ? (
        <Kart>
          <HataDurumu
            baslik={t('kurumAyarlari.yuklenemedi')}
            aciklama={hataMesaji(q.error)}
            tekrarDene={() => void q.refetch()}
          />
        </Kart>
      ) : (
        <div className="flex flex-col gap-6">
          <KurumFormuKarti kurum={q.data} />
          <OzetKarti kurum={q.data} />
        </div>
      )}
    </>
  );
}

/** Test ve salt okunur gorunum icin disa acik: kapi (`BolumKapisi`) disinda dogrudan cizilebilir. */
export function KurumFormuKarti({ kurum }: { kurum: KurumAyar }) {
  const { uyelik, rol } = useKurum();
  const kurumId = uyelik.kurumId;
  const yazabilir = izinli(rol, 'kurum.ayar.yaz');
  const istemci = useQueryClient();
  const { yenile } = useOturum();
  const kimlik = useId();

  const ilk = formuKur(kurum);
  const [form, setForm] = useState<KurumFormu>(ilk);
  const [hatalar, setHatalar] = useState<KurumFormHatalari>({});
  const [bildirim, setBildirim] = useState<Bildirim>(null);

  const govde = degisenAlanlar(ilk, form);
  // Gecersiz ham metin (ornegin "mor") govdeye girmez ama kullanici degistirmistir: gonder -> hata gorur.
  const degisti = Object.keys(govde).length > 0 || Object.values(formHatalari(form)).some(Boolean);

  const kaydet = useMutation({
    mutationFn: (g: typeof govde) =>
      hesapIstek(`kurumlar/${kurumId}`, { yontem: 'PATCH', govde: g, sema: KurumAyarSema }),
    onSuccess: async (yeni) => {
      // Taban cizgisi sunucudan gelen yeni degerdir; form buna esitlenir (kaydet pasiflesir).
      istemci.setQueryData(anahtar(kurumId), yeni);
      setForm(formuKur(yeni));
      setBildirim(basari(t('kurumAyarlari.kaydedildi')));
      await Promise.all([
        istemci.invalidateQueries({ queryKey: anahtar(kurumId) }),
        // Rota kapilari ve kabuk kurum baglamindan okur.
        istemci.invalidateQueries({ queryKey: ['kurum-baglami', kurumId] }),
        // Kabuktaki kurum adi oturumdaki uyelik listesinden gelir; oturum yenilenir.
        yenile(uyelik.id ? { uyelikId: uyelik.id } : {}).catch(() => undefined),
      ]);
    },
    onError: (hata) => {
      setBildirim(basarisiz(hata));
    },
  });

  function degistir(alan: keyof KurumFormu, deger: string) {
    setForm((f) => ({ ...f, [alan]: deger }));
    setHatalar((h) => ({ ...h, [alan]: undefined }));
    setBildirim(null);
  }

  function gonder(olay: SyntheticEvent) {
    olay.preventDefault();
    if (!yazabilir || !degisti) return;
    const yeniHatalar = formHatalari(form);
    setHatalar(yeniHatalar);
    if (Object.values(yeniHatalar).some(Boolean)) return;
    setBildirim(null);
    kaydet.mutate(govde);
  }

  // Sunucudaki deger listede yoksa (ornegin baska bir IANA dilimi) kaybolmasin diye eklenir.
  const dilimler: string[] = SAAT_DILIMLERI.includes(form.saatDilimi as never)
    ? [...SAAT_DILIMLERI]
    : [form.saatDilimi, ...SAAT_DILIMLERI];
  const dilimEtiketi = (d: string) =>
    (SAAT_DILIMLERI as readonly string[]).includes(d)
      ? t(`kurumAyarlari.saatDilimleri.${d}` as MessageKey)
      : d;

  const renk = /^#[0-9A-Fa-f]{6}$/.test(form.vurguRengi) ? form.vurguRengi : '#000000';
  const logoUrl = kurum.ayarlar.logo_url;

  return (
    <Kart aria-labelledby={`${kimlik}-baslik`} className="overflow-hidden">
      <form onSubmit={gonder} noValidate>
        <div className="border-b border-kenar px-4 py-3">
          <h2 id={`${kimlik}-baslik`} className="text-base font-semibold">
            {t('kurumAyarlari.bilgilerBolumu')}
          </h2>
        </div>
        <div className="flex flex-col gap-5 p-4">
          {!yazabilir ? (
            <p role="note" className="rounded-orta bg-yuzey-ikincil px-3 py-2.5 text-sm">
              {t('kurumAyarlari.saltOkunur')}
            </p>
          ) : null}
          <BildirimKutusu bildirim={bildirim} />

          <Alan etiket={t('kurumAyarlari.ad')} hata={hatalar.ad} className="max-w-md">
            {(o) => (
              <Girdi
                {...o}
                value={form.ad}
                disabled={!yazabilir}
                maxLength={400}
                autoComplete="organization"
                onChange={(e) => {
                  degistir('ad', e.target.value);
                }}
              />
            )}
          </Alan>

          <Alan
            etiket={t('kurumAyarlari.saatDilimi')}
            yardim={t('kurumAyarlari.saatDilimiYardim')}
            hata={hatalar.saatDilimi}
            className="max-w-md"
          >
            {(o) => (
              <Secim
                {...o}
                value={form.saatDilimi}
                disabled={!yazabilir}
                onChange={(e) => {
                  degistir('saatDilimi', e.target.value);
                }}
              >
                {dilimler.map((d) => (
                  <option key={d} value={d}>
                    {dilimEtiketi(d)}
                  </option>
                ))}
              </Secim>
            )}
          </Alan>

          <div className="flex flex-col gap-1.5">
            <Alan
              etiket={t('kurumAyarlari.vurguRengi')}
              yardim={t('kurumAyarlari.vurguRengiYardim')}
              hata={hatalar.vurguRengi}
              className="max-w-md"
            >
              {(o) => (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={t('kurumAyarlari.renkSecici')}
                    value={renk}
                    disabled={!yazabilir}
                    onChange={(e) => {
                      degistir('vurguRengi', e.target.value.toUpperCase());
                    }}
                    className="h-11 w-14 shrink-0 cursor-pointer rounded-orta border border-kenar bg-yuzey p-1 disabled:opacity-50"
                  />
                  <Girdi
                    {...o}
                    value={form.vurguRengi}
                    disabled={!yazabilir}
                    placeholder="#0E9F8E"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => {
                      degistir('vurguRengi', e.target.value);
                    }}
                  />
                  {yazabilir && form.vurguRengi !== '' ? (
                    <Dugme
                      type="button"
                      gorunum="hayalet"
                      boyut="sm"
                      onClick={() => {
                        degistir('vurguRengi', '');
                      }}
                    >
                      {t('kurumAyarlari.renkTemizle')}
                    </Dugme>
                  ) : null}
                </div>
              )}
            </Alan>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('kurumAyarlari.logo')}</span>
            {logoUrl ? (
              // Logo adresi kurumun kendi ayarindan gelir; yalnizca gosterilir (yukleme ayri is).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={t('kurumAyarlari.logoAlt', { kurum: kurum.ad })}
                className="h-16 w-auto max-w-48 rounded-orta border border-kenar bg-yuzey object-contain p-1"
              />
            ) : (
              <p className="text-sm text-metin-ikincil">{t('kurumAyarlari.logoYok')}</p>
            )}
            <p className="text-xs text-metin-ikincil">{t('kurumAyarlari.logoYuklemeNotu')}</p>
          </div>
        </div>
        {yazabilir ? (
          <div className="flex items-center gap-3 border-t border-kenar px-4 py-3">
            <Dugme type="submit" disabled={!degisti || kaydet.isPending}>
              {kaydet.isPending ? t('kurumAyarlari.kaydediliyor') : t('kurumAyarlari.kaydet')}
            </Dugme>
            {!degisti && !kaydet.isPending ? (
              <span className="text-sm text-metin-ikincil">{t('kurumAyarlari.degisiklikYok')}</span>
            ) : null}
          </div>
        ) : null}
      </form>
    </Kart>
  );
}

function OzetKarti({ kurum }: { kurum: KurumAyar }) {
  const { uyelik, rol } = useKurum();
  const kimlik = useId();
  const satirlar: [string, string][] = [
    [t('kurumAyarlari.tur'), t(`kurumAyarlari.turler.${kurum.tur}`)],
    [t('kurumAyarlari.durum'), t(`kurumAyarlari.durumlar.${kurum.durum}`)],
    [t('kurumAyarlari.olusturma'), tarihYaz(kurum.created_at)],
  ];
  return (
    <Kart aria-labelledby={`${kimlik}-baslik`} className="overflow-hidden">
      <div className="border-b border-kenar px-4 py-3">
        <h2 id={`${kimlik}-baslik`} className="text-base font-semibold">
          {t('kurumAyarlari.ozetBolumu')}
        </h2>
      </div>
      <dl className="divide-y divide-kenar">
        {satirlar.map(([etiket, deger]) => (
          <div key={etiket} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
            <dt className="text-metin-ikincil">{etiket}</dt>
            <dd className="font-medium">{deger}</dd>
          </div>
        ))}
      </dl>
      {rol === 'sahip' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kenar px-4 py-3">
          <p className="text-sm text-metin-ikincil">{t('kurumAyarlari.abonelikNotu')}</p>
          <Link
            href={`/${uyelik.kurumId}/abonelik`}
            className={dugmeStili({ gorunum: 'ikincil', boyut: 'sm' })}
          >
            {t('kurumAyarlari.abonelikGit')}
          </Link>
        </div>
      ) : null}
    </Kart>
  );
}
