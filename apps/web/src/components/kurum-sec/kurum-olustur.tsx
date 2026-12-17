'use client';

import { t } from '@kopru/i18n';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { z } from 'zod';

import { Dugme, dugmeStili } from '@/components/ui/button';
import { Etiket, Girdi } from '@/components/ui/input';
import { Kart } from '@/components/ui/kart';
import { Uyari } from '@/components/ui/uyari';
import { hataMesaji } from '@/lib/api';
import { hesapIstek } from '@/lib/hesap-istek';
import { kurumAdiOnerisi, KURUM_TURU_SECENEKLERI, type CalismaBicimi } from '@/lib/kurum-olustur';
import { useOturum } from '@/oturum/saglayici';

// Mock kurumlarin kimlikleri UUID degildir; gercek api UUID doner.
const yanitSema = z.object({
  kurum: z.object({ id: z.string() }),
  uyelikler: z.array(z.object({ uyelik_id: z.string(), rol: z.string() })),
});

interface Hatalar {
  tur?: string;
  gorunenAd?: string;
  kurumAdi?: string;
}

/**
 * Kurum kurulumu (onboarding). Tek sayfa: adimlar istemcide tutulur, kurum yalniz "Kurumu olustur" ile
 * olusur; yarida birakilirsa sunucuda hicbir sey kalmaz. Olusunca yeni kurumun sahip uyeligiyle oturum
 * yenilenir ve kurumun Bugun ekranina gidilir.
 */
export function KurumOlustur() {
  const router = useRouter();
  const { durum, yenile } = useOturum();
  const kimlik = useId();
  const kayitliAd = durum.tur === 'hazir' ? durum.oturum.kullanici.ad.trim() : '';

  const [bicim, setBicim] = useState<CalismaBicimi | null>(null);
  const [gorunenAd, setGorunenAd] = useState('');
  const [kurumAdi, setKurumAdi] = useState('');
  // Kullanici kurum adini elle degistirdiyse oneri artik ustune yazmaz.
  const elleDegisti = useRef(false);
  const [hatalar, setHatalar] = useState<Hatalar>({});
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);

  const adSoyad = kayitliAd || gorunenAd.trim();

  function oneriyiUygula(sonrakiBicim: CalismaBicimi | null, ad: string) {
    if (elleDegisti.current || sonrakiBicim === null) return;
    setKurumAdi(kurumAdiOnerisi(sonrakiBicim, ad));
  }

  async function gonder(olay: React.SyntheticEvent) {
    olay.preventDefault();
    setHata(null);
    const secenek = KURUM_TURU_SECENEKLERI.find((s) => s.bicim === bicim);
    const sonraki: Hatalar = {};
    if (!secenek) sonraki.tur = t('hesap.kurumOlustur.turHata');
    if (!kayitliAd && gorunenAd.trim().length === 0)
      sonraki.gorunenAd = t('hesap.kurumOlustur.gorunenAdHata');
    else if (gorunenAd.trim().length > 200) sonraki.gorunenAd = t('hesap.kurumOlustur.adUzun');
    if (kurumAdi.trim().length === 0) sonraki.kurumAdi = t('hesap.kurumOlustur.kurumAdiHata');
    else if (kurumAdi.trim().length > 200) sonraki.kurumAdi = t('hesap.kurumOlustur.kurumAdiUzun');
    setHatalar(sonraki);
    if (Object.keys(sonraki).length > 0 || !secenek) return;

    setGonderiliyor(true);
    let sonuc: z.output<typeof yanitSema>;
    try {
      sonuc = await hesapIstek('kurumlar', {
        govde: {
          ad: kurumAdi.trim(),
          tur: secenek.tur,
          saat_dilimi: 'Europe/Istanbul',
          ...(kayitliAd ? {} : { gorunen_ad: gorunenAd.trim() }),
        },
        sema: yanitSema,
      });
    } catch (e) {
      setHata(hataMesaji(e));
      setGonderiliyor(false);
      return;
    }
    // Bireysel kurumda hoca sahip + ogretmen uyeligi alir; sahip uyeligiyle devam edilir.
    const uyelik = sonuc.uyelikler.find((u) => u.rol === 'sahip') ?? sonuc.uyelikler[0];
    try {
      await yenile(uyelik ? { uyelikId: uyelik.uyelik_id } : { kurumId: sonuc.kurum.id });
      router.push(`/${sonuc.kurum.id}/bugun`);
    } catch {
      // Kurum olustu; oturum gecisi basarisizsa kullanici listeden devam eder.
      setHata(t('hesap.kurumOlustur.acilamadi'));
      setGonderiliyor(false);
      router.push('/kurum-sec');
    }
  }

  // Kapali kayit (ADR 0012): kurumu platform acar; dogrudan adresle gelinse de form gosterilmez.
  if (durum.tur === 'hazir' && !durum.oturum.kurumAcmaAcik) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 py-10 sm:py-16">
        <header className="mb-6">
          <h1 className="text-3xl font-semibold tracking-tight">
            {t('hesap.kurumOlustur.kapaliBaslik')}
          </h1>
          <p className="mt-2 text-base text-metin-ikincil">
            {t('hesap.kurumOlustur.kapaliAciklama')}
          </p>
        </header>
        <Link href="/kurum-sec" className={dugmeStili({ className: 'self-start' })}>
          {t('hesap.kurumOlustur.kurumlaraDon')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 py-10 sm:py-16">
      <Link
        href="/kurum-sec"
        className={dugmeStili({
          gorunum: 'hayalet',
          boyut: 'sm',
          className: '-ml-3 mb-4 self-start',
        })}
      >
        <ArrowLeft aria-hidden />
        {t('hesap.kurumOlustur.kurumlaraDon')}
      </Link>
      <header className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">{t('hesap.kurumOlustur.baslik')}</h1>
        <p className="mt-2 text-base text-metin-ikincil">{t('hesap.kurumOlustur.aciklama')}</p>
      </header>

      <Kart className="p-5">
        <form onSubmit={(e) => void gonder(e)} noValidate className="flex flex-col gap-5">
          {hata ? <Uyari>{hata}</Uyari> : null}

          <fieldset
            className="flex flex-col gap-2"
            aria-describedby={hatalar.tur ? `${kimlik}-tur-hata` : undefined}
          >
            <legend className="mb-1 text-sm font-medium">
              {t('hesap.kurumOlustur.turBaslik')}
            </legend>
            {KURUM_TURU_SECENEKLERI.map((s) => (
              <label
                key={s.bicim}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-orta border border-kenar p-3 text-sm has-[:checked]:border-birincil has-[:checked]:bg-birincil-yumusak"
              >
                <input
                  type="radio"
                  name={`${kimlik}-tur`}
                  value={s.bicim}
                  checked={bicim === s.bicim}
                  className="mt-0.5 size-5 shrink-0 accent-birincil"
                  onChange={() => {
                    setBicim(s.bicim);
                    setHatalar((h) => ({ ...h, tur: undefined }));
                    oneriyiUygula(s.bicim, adSoyad);
                  }}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{t(s.etiket)}</span>
                  <span className="text-metin-ikincil">{t(s.aciklama)}</span>
                </span>
              </label>
            ))}
            {hatalar.tur ? (
              <p id={`${kimlik}-tur-hata`} className="text-sm text-hata">
                {hatalar.tur}
              </p>
            ) : null}
          </fieldset>

          {kayitliAd ? null : (
            <div className="flex flex-col gap-1.5">
              <Etiket htmlFor={`${kimlik}-ad`}>{t('hesap.kurumOlustur.gorunenAd')}</Etiket>
              <Girdi
                id={`${kimlik}-ad`}
                value={gorunenAd}
                maxLength={200}
                autoComplete="name"
                aria-invalid={hatalar.gorunenAd ? true : undefined}
                aria-describedby={`${kimlik}-ad-yardim`}
                onChange={(e) => {
                  setGorunenAd(e.target.value);
                  oneriyiUygula(bicim, e.target.value.trim());
                }}
              />
              <p
                id={`${kimlik}-ad-yardim`}
                className={hatalar.gorunenAd ? 'text-sm text-hata' : 'text-sm text-metin-ikincil'}
              >
                {hatalar.gorunenAd ?? t('hesap.kurumOlustur.gorunenAdYardim')}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Etiket htmlFor={`${kimlik}-kurum`}>{t('hesap.kurumOlustur.kurumAdi')}</Etiket>
            <Girdi
              id={`${kimlik}-kurum`}
              value={kurumAdi}
              maxLength={200}
              autoComplete="organization"
              placeholder={t('hesap.kurumOlustur.kurumAdiYer')}
              aria-invalid={hatalar.kurumAdi ? true : undefined}
              aria-describedby={`${kimlik}-kurum-yardim`}
              onChange={(e) => {
                elleDegisti.current = true;
                setKurumAdi(e.target.value);
              }}
            />
            <p
              id={`${kimlik}-kurum-yardim`}
              className={hatalar.kurumAdi ? 'text-sm text-hata' : 'text-sm text-metin-ikincil'}
            >
              {hatalar.kurumAdi ?? t('hesap.kurumOlustur.kurumAdiYardim')}
            </p>
          </div>

          <Dugme type="submit" disabled={gonderiliyor}>
            {gonderiliyor ? t('hesap.kurumOlustur.olusturuluyor') : t('hesap.kurumOlustur.olustur')}
          </Dugme>
        </form>
      </Kart>
    </div>
  );
}
