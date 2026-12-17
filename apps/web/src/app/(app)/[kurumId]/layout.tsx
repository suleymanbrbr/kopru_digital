'use client';

import { t } from '@kopru/i18n';
import { useQuery } from '@tanstack/react-query';
import { ShieldOff } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';

import { AskiEkrani } from '@/components/abonelik/aski-ekrani';
import { BosDurum } from '@/components/bos-durum';
import { HataDurumu } from '@/components/hata-durumu';
import { KurumIskeleti } from '@/components/kabuk/kurum-iskeleti';
import { UygulamaKabugu } from '@/components/kabuk/uygulama-kabugu';
import { XpSaglayici } from '@/components/motivasyon/xp-saglayici';
import { dugmeStili } from '@/components/ui/button';
import { AbonelikDurumKatmani } from '@/kurum/abonelik-durumu';
import { KurumKutusu, type KurumBaglami } from '@/kurum/baglam';
import { bffIstek, hataMesaji, UygulamaHatasi } from '@/lib/api';
import { useKurumAyari } from '@/lib/kurum-ayar-sorgusu';
import { tercihEdilenUyelik } from '@/lib/kurum-secimi';
import { faz1Roller } from '@/lib/navigasyon';
import { vurguUygula } from '@/lib/vurgu';
import { erisimBelirteciAl, useOturum } from '@/oturum/saglayici';
import { kurumBaglamiSema } from '@/oturum/tipler';

export default function KurumDuzeni({ children }: { children: ReactNode }) {
  const { kurumId } = useParams<{ kurumId: string }>();
  const { durum, yenile } = useOturum();
  const oturum = durum.tur === 'hazir' ? durum.oturum : null;
  const denenen = useRef<string | null>(null);

  const uyelikler = oturum?.uyelikler.filter((u) => faz1Roller.includes(u.rol)) ?? [];
  // Bireysel (solo hoca) kurumda sahip uyeligi tercih edilir: "ogretmen" uyeligi atama olmadigi icin
  // ogrencileri gostermez.
  const tercih = tercihEdilenUyelik(uyelikler, kurumId);
  const etkin = uyelikler.find(
    (u) =>
      u.id === oturum?.aktifUyelikId &&
      u.kurumId === kurumId &&
      (u.kurumTur !== 'bireysel' || tercih?.id === u.id),
  );
  const aday = tercih ?? uyelikler.find((u) => u.kurumId === kurumId);

  // Adres cubugundaki kurum, etkin uyelikten farkliysa belirteci o kuruma cevir.
  useEffect(() => {
    if (etkin || !aday || denenen.current === aday.id) return;
    denenen.current = aday.id;
    yenile({ uyelikId: aday.id }).catch(() => undefined);
  }, [etkin, aday, yenile]);

  // Vurgu rengi kurum ayarlarindadir; kurum sayfasi kaydedince ayni sorgu guncellenir ve kabuk aninda boyanir.
  const kurumAyari = useKurumAyari(kurumId, Boolean(etkin));
  const vurguRengi = kurumAyari.data?.ayarlar.vurgu_rengi ?? etkin?.vurguRengi ?? null;
  useEffect(() => {
    if (!etkin) return;
    return vurguUygula(document.documentElement, vurguRengi);
  }, [etkin, vurguRengi]);

  const baglam = useQuery({
    queryKey: ['kurum-baglami', kurumId, etkin?.id],
    enabled: Boolean(etkin),
    queryFn: () =>
      bffIstek(`/api/oturum/baglam?kurumId=${encodeURIComponent(kurumId)}`, {
        belirtec: erisimBelirteciAl(),
        sema: kurumBaglamiSema,
      }),
  });

  // 401: oturum gecersiz (yenileme de 401 verirse oturum kapanir, girise donulur).
  // 403 `riza_gerekli`: oturum durumu yenilenir, koruma KVKK ekranina yonlendirir.
  const baglamHatasi = baglam.error instanceof UygulamaHatasi ? baglam.error : null;
  const oturumuYenile =
    baglamHatasi?.durum === 401 ||
    (baglamHatasi?.durum === 403 && baglamHatasi.kod === 'riza_gerekli');
  useEffect(() => {
    if (oturumuYenile)
      yenile(oturum?.aktifUyelikId ? { uyelikId: oturum.aktifUyelikId } : {}).catch(
        () => undefined,
      );
  }, [oturumuYenile, yenile, oturum?.aktifUyelikId]);

  const deger = useMemo<KurumBaglami | null>(
    () =>
      etkin && baglam.data && oturum
        ? {
            uyelik: etkin,
            rol: etkin.rol,
            kullaniciAd: oturum.kullanici.ad,
            acikModuller: baglam.data.moduller,
          }
        : null,
    [etkin, baglam.data, oturum],
  );

  if (!oturum) return null;

  if (!aday) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md items-center">
        <BosDurum
          ikon={ShieldOff}
          baslik={t('kurumSec.erisimYok')}
          aciklama={t('kurumSec.erisimYokAciklama')}
        >
          <Link href="/kurum-sec" className={dugmeStili()}>
            {t('kurumSec.kurumListesi')}
          </Link>
        </BosDurum>
      </div>
    );
  }

  if (baglamHatasi?.kod === 'kurum_askida') return <AskiEkrani />;

  if (baglam.isError) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md items-center">
        <HataDurumu
          aciklama={hataMesaji(baglam.error)}
          istekNo={baglam.error instanceof UygulamaHatasi ? baglam.error.istekId : undefined}
          tekrarDene={() => void baglam.refetch()}
        />
      </div>
    );
  }

  if (!deger) return <KurumIskeleti />;

  return (
    <KurumKutusu value={deger}>
      <AbonelikDurumKatmani>
        <XpSaglayici>
          <UygulamaKabugu>{children}</UygulamaKabugu>
        </XpSaglayici>
      </AbonelikDurumKatmani>
    </KurumKutusu>
  );
}
