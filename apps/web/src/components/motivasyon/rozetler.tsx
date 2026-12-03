'use client';

import { ROZET_VITRIN_ENFAZLA, type MotivasyonOgrenciDurumu } from '@kopru/contracts';
import { t, type MessageKey } from '@kopru/i18n';
import { Award, Lock, Star } from 'lucide-react';
import { useState } from 'react';

import { Ilerleme } from './ortak';

import { BosDurum } from '@/components/bos-durum';
import { Dugme } from '@/components/ui/button';
import { Kart } from '@/components/ui/kart';
import { Uyari } from '@/components/ui/uyari';
import { cn } from '@/lib/cn';
import { motivasyonHataMesaji } from '@/lib/motivasyon/hata';
import { useVitrinYaz } from '@/lib/motivasyon/veri';

type Rozetler = MotivasyonOgrenciDurumu['rozetler'];

const KADEME_STILI: Record<string, string> = {
  bronz: 'bg-uyari-yumusak text-metin',
  gumus: 'bg-yuzey-ikincil text-metin',
  altin: 'bg-vurgu-yumusak text-metin',
};

function KademeRozeti({ kademe }: { kademe: string }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium',
        KADEME_STILI[kademe] ?? KADEME_STILI.bronz,
      )}
    >
      {t(`motivasyon.rozet.kademe.${kademe}` as MessageKey)}
    </span>
  );
}

/**
 * Rozetler: kazanilanlar ve kilitliler (ilerlemeli). Gizli rozetler kazanilana kadar sunucudan hic
 * gelmez; kademe bronz/gumus/altin metinle de yazilir (renge dayanmaz). Siralama ya da kiyaslama yoktur.
 */
export function RozetlerKarti({ rozetler, kurumId }: { rozetler: Rozetler; kurumId: string }) {
  const { kazanilan, vitrin } = rozetler;
  const [hepsi, setHepsi] = useState(false);
  const yaz = useVitrinYaz(kurumId);
  const [uyari, setUyari] = useState<string | null>(null);
  const vitrinRozetleri = vitrin.flatMap((k) => kazanilan.find((r) => r.kod === k) ?? []);
  const vitrinDegistir = (kod: string) => {
    setUyari(null);
    if (vitrin.includes(kod)) {
      yaz.mutate(
        vitrin.filter((k) => k !== kod),
        {
          onError: (h) => {
            setUyari(motivasyonHataMesaji(h));
          },
        },
      );
      return;
    }
    if (vitrin.length >= ROZET_VITRIN_ENFAZLA) {
      setUyari(t('motivasyon.rozet.vitrinDolu', { n: ROZET_VITRIN_ENFAZLA }));
      return;
    }
    yaz.mutate([...vitrin, kod], {
      onError: (h) => {
        setUyari(motivasyonHataMesaji(h));
      },
    });
  };
  // Yolda olanlar: tamamlanmaya en yakin olanlar once; varsayilan 6 tanesi.
  const siraliKilitli = [...rozetler.kilitli].sort(
    (a, b) => b.ilerleme / b.esik - a.ilerleme / a.esik,
  );
  const kilitli = hepsi ? siraliKilitli : siraliKilitli.slice(0, 6);
  return (
    <Kart aria-labelledby="rozet-baslik" className="flex flex-col gap-4 p-5">
      <div>
        <h2 id="rozet-baslik" className="text-base font-semibold">
          {t('motivasyon.rozet.baslik')}
        </h2>
        <p className="text-sm text-metin-ikincil">
          {t('motivasyon.rozet.ozet', { kazanilan: kazanilan.length })}
        </p>
      </div>

      {kazanilan.length > 0 ? (
        <section
          aria-labelledby="vitrin-baslik"
          data-testid="rozet-vitrin"
          className="flex flex-col gap-2"
        >
          <div>
            <h3 id="vitrin-baslik" className="text-sm font-semibold">
              {t('motivasyon.rozet.vitrinBaslik')}
            </h3>
            <p className="text-sm text-metin-ikincil">
              {t('motivasyon.rozet.vitrinAciklama', { n: ROZET_VITRIN_ENFAZLA })}
            </p>
          </div>
          {vitrinRozetleri.length === 0 ? (
            <p className="text-sm text-metin-ikincil">{t('motivasyon.rozet.vitrinBos')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2" data-testid="rozet-vitrin-liste">
              {vitrinRozetleri.map((r) => (
                <li
                  key={r.kod}
                  className="flex items-center gap-2 rounded-full bg-vurgu-yumusak px-3 py-1.5 text-sm font-medium"
                >
                  <Star className="size-4 shrink-0" aria-hidden />
                  {r.ad}
                  <KademeRozeti kademe={r.kademe} />
                </li>
              ))}
            </ul>
          )}
          {uyari ? <Uyari>{uyari}</Uyari> : null}
        </section>
      ) : null}

      {kazanilan.length === 0 ? (
        <BosDurum
          ikon={Award}
          baslik={t('motivasyon.rozet.bos')}
          aciklama={t('motivasyon.rozet.bosAciklama')}
          className="py-4"
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="rozet-kazanilan">
          {kazanilan.map((r) => (
            <li key={r.kod} className="flex gap-3 rounded-orta bg-basari-yumusak p-3">
              <Award className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {r.ad}
                  <KademeRozeti kademe={r.kademe} />
                </p>
                <p className="text-sm text-metin-ikincil">{r.aciklama}</p>
                <Dugme
                  gorunum="ikincil"
                  boyut="sm"
                  className="mt-2"
                  disabled={yaz.isPending}
                  aria-pressed={vitrin.includes(r.kod)}
                  aria-label={t(
                    vitrin.includes(r.kod)
                      ? 'motivasyon.rozet.vitrindenCikarEtiket'
                      : 'motivasyon.rozet.vitrineEkleEtiket',
                    { ad: r.ad },
                  )}
                  data-testid={`vitrin-${r.kod}`}
                  onClick={() => {
                    vitrinDegistir(r.kod);
                  }}
                >
                  {vitrin.includes(r.kod)
                    ? t('motivasyon.rozet.vitrinde')
                    : t('motivasyon.rozet.vitrineEkle')}
                </Dugme>
              </div>
            </li>
          ))}
        </ul>
      )}

      {kilitli.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t('motivasyon.rozet.kilitli')}</h3>
          <ul className="grid gap-3 sm:grid-cols-2" data-testid="rozet-kilitli">
            {kilitli.map((r) => (
              <li key={r.kod} className="flex gap-3 rounded-orta border border-kenar p-3">
                <Lock className="mt-0.5 size-5 shrink-0 text-metin-ikincil" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {r.ad}
                    <KademeRozeti kademe={r.kademe} />
                  </p>
                  <p className="mb-2 text-sm text-metin-ikincil">{r.aciklama}</p>
                  <Ilerleme
                    deger={r.ilerleme}
                    ust={r.esik}
                    etiket={r.ad}
                    metin={t('motivasyon.rozet.ilerleme', { ilerleme: r.ilerleme, esik: r.esik })}
                  />
                </div>
              </li>
            ))}
          </ul>
          {siraliKilitli.length > 6 ? (
            <Dugme
              gorunum="ikincil"
              boyut="sm"
              className="mt-3"
              aria-expanded={hepsi}
              onClick={() => {
                setHepsi((h) => !h);
              }}
            >
              {hepsi
                ? t('motivasyon.rozet.azGoster')
                : t('motivasyon.rozet.hepsiniGoster', { n: siraliKilitli.length })}
            </Dugme>
          ) : null}
        </div>
      ) : null}
    </Kart>
  );
}
