import { t } from '@kopru/i18n';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { AnalizDonemi, SinifKonuAnalizi } from '../../api/gunlukSoruTipleri';
import { basariSinifi, yuzdeMetni } from '../../gunluk/kurallar';
import { tarihGoster } from '../../lib/zaman';
import { bransListesi } from '../../ogrenme/konu';
import { Cip } from '../../ui/Cip';
import { BosDurum, HataDurumu, Yukleniyor } from '../../ui/Durumlar';
import { Ekran } from '../../ui/Ekran';
import { Ikon } from '../../ui/Ikon';
import { Kart } from '../../ui/Kart';
import { Metin } from '../../ui/Metin';
import { useSinifAnalizi } from '../../uygulama/gunluk';
import { hataMesaji } from '../../uygulama/hatalar';
import { useKonular } from '../../uygulama/ogrenme';
import { grupEtiketi, useGruplar } from '../../uygulama/operasyon';
import { CevrimdisiSerit } from '../CevrimdisiSerit';
import { SINIF_ADI } from './KonuSatiri';

const DONEMLER: { deger: AnalizDonemi; anahtar: 'gun7' | 'gun30' | 'yariyil' }[] = [
  { deger: '7', anahtar: 'gun7' },
  { deger: '30', anahtar: 'gun30' },
  { deger: 'donem', anahtar: 'yariyil' },
];

const IKON = {
  iyi: 'checkmark-circle',
  orta: 'alert-circle',
  zayif: 'close-circle',
  yok: 'remove-circle-outline',
} as const;

function KonuKarti({ konu, vurgu }: { konu: SinifKonuAnalizi; vurgu: boolean }) {
  const ad = konu.konuAd ?? t('mobil.gunluk.analiz.konuAdsiz');
  const sinif = basariSinifi(konu.toplam.basari);
  const yuzde = yuzdeMetni(konu.toplam.basari);
  return (
    <View
      className={`gap-1 rounded-buyuk border bg-yuzey p-3 ${vurgu ? 'border-hata' : 'border-kenar'}`}
      accessible
      accessibilityLabel={t('mobil.gunluk.sinif.konuEtiketi', {
        konu: ad,
        yuzde,
        n: konu.toplam.cozulen,
        zorlanan: konu.zorlananOgrenciSayisi,
      })}
      testID={`${vurgu ? 'sinif-zayif' : 'sinif-konu'}-${konu.konuId}`}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Metin varyant="altBaslik" className="flex-1">
          {ad}
        </Metin>
        <View className="flex-row items-center gap-1">
          <Ikon ad={IKON[sinif]} boyut={18} />
          <Metin varyant="altBaslik">{yuzde}</Metin>
        </View>
      </View>
      <Metin varyant="kucuk">
        {t('mobil.gunluk.analiz.konuToplam', { n: konu.toplam.cozulen, yuzde })} ·{' '}
        {t(SINIF_ADI[sinif] as 'mobil.gunluk.analiz.sinifYok')}
      </Metin>
      <Metin varyant="ikincil">
        {t('mobil.gunluk.sinif.konuSatiri', {
          dogru: konu.toplam.dogru,
          yanlis: konu.toplam.yanlis,
          bos: konu.toplam.bos,
        })}
      </Metin>
      <Metin varyant="ikincil">
        {t('mobil.gunluk.sinif.konuOgrenci', {
          n: konu.ogrenciSayisi,
          zorlanan: konu.zorlananOgrenciSayisi,
        })}
      </Metin>
    </View>
  );
}

/**
 * Ogretmen: grup/sinif toplu konu analizi. Grup + ders + tarih araligi secilir; konu bazinda
 * dogru/yanlis/bos, konuda zorlanan ogrenci sayisi ve en cok zorlanilan konular gosterilir. Bireysel
 * ad ya da kayit yoktur (web `GrupAnalizi` ile ayni veri: `GET .../gunluk-soru/sinif-analizi`).
 */
export function SinifAnaliziEkrani({ grupId: baslangicGrup }: { grupId?: string }) {
  const gruplar = useGruplar();
  const liste = useMemo(
    () => (gruplar.data ?? []).filter((g) => g.tur !== 'birebir'),
    [gruplar.data],
  );
  const [secilenGrup, setGrup] = useState<string | null>(baslangicGrup ?? null);
  // Gelen grup listede yoksa (ör. birebir ya da artik erisilemeyen grup) ilk sinif grubuna dusulur;
  // aksi halde hicbir grup secili gorunmez ve bos analiz cizilir.
  const grup =
    (secilenGrup && liste.some((g) => g.id === secilenGrup) ? secilenGrup : null) ??
    liste[0]?.id ??
    null;
  const konularSorgu = useKonular();
  const branslar = useMemo(() => bransListesi(konularSorgu.data ?? []), [konularSorgu.data]);
  const [secilenDers, setDers] = useState<string | null>(null);
  const ders =
    secilenDers ?? branslar.find((b) => b.kod === 'matematik')?.kod ?? branslar[0]?.kod ?? null;
  const [donem, setDonem] = useState<AnalizDonemi>('30');
  const sorgu = ders ? { bransKodu: ders, donem } : null;
  const analiz = useSinifAnalizi(grup, sorgu);
  const veri = analiz.data;
  const grupAdi = (() => {
    const g = (gruplar.data ?? []).find((x) => x.id === grup);
    return g ? grupEtiketi(g) : '';
  })();

  const konular = useMemo(
    () => [...(veri?.konular ?? [])].sort((a, b) => b.toplam.cozulen - a.toplam.cozulen),
    [veri],
  );

  return (
    <Ekran ust={<CevrimdisiSerit />} kenarlar={['left', 'right', 'bottom']}>
      <Metin varyant="baslik" accessibilityRole="header">
        {t('mobil.gunluk.sinif.baslik')}
      </Metin>
      {grupAdi ? <Metin varyant="ikincil">{grupAdi}</Metin> : null}

      {gruplar.isPending ? <Yukleniyor /> : null}
      {gruplar.isError ? (
        <HataDurumu mesaj={hataMesaji(gruplar.error)} tekrar={() => void gruplar.refetch()} />
      ) : null}
      {gruplar.data && liste.length === 0 ? (
        <BosDurum ikon="stats-chart-outline" mesaj={t('mobil.gunluk.sinif.grupYok')} />
      ) : null}

      {liste.length > 0 ? (
        <View className="gap-2">
          <Metin varyant="etiket">{t('mobil.gunluk.sinif.grup')}</Metin>
          <View
            className="flex-row flex-wrap gap-2"
            accessibilityRole="radiogroup"
            testID="sinif-gruplar"
          >
            {liste.map((g) => (
              <Cip
                key={g.id}
                etiket={grupEtiketi(g)}
                secili={grup === g.id}
                testID={`sinif-grup-${g.id}`}
                onPress={() => {
                  setGrup(g.id);
                }}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View className="gap-2">
        <Metin varyant="etiket">{t('mobil.gunluk.analiz.ders')}</Metin>
        <View
          className="flex-row flex-wrap gap-2"
          accessibilityRole="radiogroup"
          testID="sinif-dersler"
        >
          {branslar.map((b) => (
            <Cip
              key={b.kod}
              etiket={b.ad}
              secili={ders === b.kod}
              testID={`sinif-ders-${b.kod}`}
              onPress={() => {
                setDers(b.kod);
              }}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Metin varyant="etiket">{t('mobil.gunluk.analiz.donem')}</Metin>
        <View
          className="flex-row flex-wrap gap-2"
          accessibilityRole="radiogroup"
          testID="sinif-donemler"
        >
          {DONEMLER.map((d) => (
            <Cip
              key={d.deger}
              etiket={t(`mobil.gunluk.analiz.${d.anahtar}`)}
              secili={donem === d.deger}
              testID={`sinif-donem-${d.deger}`}
              onPress={() => {
                setDonem(d.deger);
              }}
            />
          ))}
        </View>
      </View>

      {analiz.isPending && !!grup && !!sorgu ? <Yukleniyor /> : null}
      {analiz.isError && !veri ? (
        <HataDurumu mesaj={hataMesaji(analiz.error)} tekrar={() => void analiz.refetch()} />
      ) : null}

      {veri ? (
        <>
          <Kart className="gap-1" testID="sinif-toplam">
            <Metin varyant="kucuk">
              {tarihGoster(veri.bas)} - {tarihGoster(veri.bit)}
            </Metin>
            <Metin varyant="altBaslik">
              {t('mobil.gunluk.sinif.toplam', {
                n: veri.toplam.cozulen,
                yuzde: yuzdeMetni(veri.toplam.basari),
              })}
            </Metin>
            <Metin varyant="ikincil">
              {t('mobil.gunluk.sinif.konuSatiri', {
                dogru: veri.toplam.dogru,
                yanlis: veri.toplam.yanlis,
                bos: veri.toplam.bos,
              })}
            </Metin>
            <Metin varyant="kucuk">
              {t('mobil.gunluk.sinif.ogrenciSayisi', { n: veri.ogrenciSayisi })}
            </Metin>
          </Kart>

          {konular.length === 0 ? (
            <BosDurum ikon="stats-chart-outline" mesaj={t('mobil.gunluk.sinif.bos')} />
          ) : (
            <>
              <View className="gap-2" testID="sinif-zayif">
                <Metin varyant="altBaslik" accessibilityRole="header">
                  {t('mobil.gunluk.sinif.zayifBaslik')}
                </Metin>
                {veri.enCokZorlanilan.length === 0 ? (
                  <Metin varyant="ikincil">{t('mobil.gunluk.sinif.zayifBos')}</Metin>
                ) : (
                  veri.enCokZorlanilan.map((k) => (
                    <KonuKarti key={`z-${k.konuId}`} konu={k} vurgu />
                  ))
                )}
              </View>
              <View className="gap-2" testID="sinif-konular">
                <Metin varyant="altBaslik" accessibilityRole="header">
                  {t('mobil.gunluk.sinif.konular')}
                </Metin>
                {konular.map((k) => (
                  <KonuKarti key={k.konuId} konu={k} vurgu={false} />
                ))}
              </View>
            </>
          )}
        </>
      ) : null}
    </Ekran>
  );
}
