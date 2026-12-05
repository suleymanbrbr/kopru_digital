import { t } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { KaynakDetayi, KaynakGuncelleGirdisi } from '../api/kayitTipleri';
import { apiHatasiMi } from '../api/tipler';
import {
  kaynakFarki,
  kaynakFormuOlustur,
  type KaynakFormHatasi,
  type KaynakFormu,
} from '../kayit/duzenle';
import { adaGoreSuz } from '../lib/arama';
import { bugunTarihi } from '../lib/saat';
import { Cip } from '../ui/Cip';
import { Dugme } from '../ui/Dugme';
import { HataDurumu, Yukleniyor } from '../ui/Durumlar';
import { Ekran } from '../ui/Ekran';
import { Kart } from '../ui/Kart';
import { Metin } from '../ui/Metin';
import { MetinGirdisi } from '../ui/MetinGirdisi';
import { Secici } from '../ui/Secici';
import { TarihSaatSecici } from '../ui/TarihSaatSecici';
import { useServisler } from '../uygulama/baglam';
import { hataMesaji } from '../uygulama/hatalar';
import { useKaynakDetayi } from '../uygulama/kayit';
import { useSaatDilimi } from '../uygulama/operasyon';
import { KonuSecici } from './KonuSecici';

function Form({
  kaynak,
  tz,
  bransKodu,
  yenidenYukle,
}: {
  kaynak: KaynakDetayi;
  tz: string;
  bransKodu: string | null;
  yenidenYukle: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { adaptorler } = useServisler();
  const [form, setForm] = useState<KaynakFormu>(() => kaynakFormuOlustur(kaynak, tz));
  const [formHatasi, setFormHatasi] = useState<KaynakFormHatasi | null>(null);
  const seciliOgrenciler = form.gorunurluk === 'secili_ogrenciler';
  const [arama, setArama] = useState('');
  // Alici adaylari yalniz "Secili ogrenciler" secilince grubun etkin ogrencilerinden cekilir.
  const adaylar = useQuery({
    queryKey: ['kayit', 'grup-ogrencileri', kaynak.grupId],
    enabled: seciliOgrenciler,
    networkMode: 'always',
    queryFn: () => adaptorler.kayit.grupOgrencileri(kaynak.grupId),
  });
  const gorunenAdaylar = useMemo(
    () =>
      adaGoreSuz(adaylar.data ?? [], arama, (o) => form.ogrenciIdleri.includes(o.ogrenciId)).map(
        (o) => ({ id: o.ogrenciId, ad: o.ad || t('mobil.ogrenciler.adsiz'), ham: o }),
      ),
    [adaylar.data, arama, form.ogrenciIdleri],
  );

  const kaydet = useMutation({
    networkMode: 'always',
    mutationFn: (girdi: KaynakGuncelleGirdisi) =>
      adaptorler.kayit.kaynakGuncelle(kaynak.id, kaynak.surum, girdi),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['kayit'] });
      router.back();
    },
  });

  const cakisma = apiHatasiMi(kaydet.error) && kaydet.error.ayrinti === 'surum_cakismasi';

  const guncelle = (d: Partial<KaynakFormu>) => {
    setFormHatasi(null);
    setForm((o) => ({ ...o, ...d }));
  };

  function gonder() {
    const sonuc = kaynakFarki(kaynak, form, tz);
    if ('hata' in sonuc) {
      setFormHatasi(sonuc.hata);
      return;
    }
    if (Object.keys(sonuc.girdi).length === 0) {
      router.back();
      return;
    }
    kaydet.mutate(sonuc.girdi);
  }

  return (
    <>
      <MetinGirdisi
        etiket={t('mobil.kayit.duzenle.baslikAlani')}
        value={form.baslik}
        onChangeText={(v) => {
          guncelle({ baslik: v });
        }}
        maxLength={200}
        hata={formHatasi === 'baslik' ? t('mobil.kayit.duzenle.baslikBos') : null}
        testID="kaynak-baslik"
      />
      <MetinGirdisi
        etiket={t('mobil.kayit.ekle.link')}
        value={form.url}
        onChangeText={(v) => {
          guncelle({ url: v });
        }}
        hata={formHatasi === 'url' ? t('mobil.kayit.duzenle.urlGecersiz') : null}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://"
        // Uzun baglanti iOS'ta tek satirlik kutunun disina tasiyordu; kutu icerikle birlikte uzar,
        // Enter yeni satir eklemez (gonderip klavyeyi kapatir).
        multiline
        submitBehavior="blurAndSubmit"
        testID="kaynak-url"
      />
      <MetinGirdisi
        etiket={t('mobil.kayit.duzenle.parola')}
        value={form.parola}
        onChangeText={(v) => {
          guncelle({ parola: v });
        }}
        maxLength={200}
        autoCapitalize="none"
        autoCorrect={false}
        testID="kaynak-parola"
      />
      <Metin varyant="kucuk">{t('mobil.kayit.duzenle.parolaIpucu')}</Metin>
      <TarihSaatSecici
        etiket={t('mobil.kayit.ekle.sonErisim')}
        mod="tarih"
        deger={form.sonErisim}
        onDegis={(v) => {
          guncelle({ sonErisim: v });
        }}
        tz={tz}
        gun={bugunTarihi(tz)}
        bosMetin={t('mobil.kayit.ekle.sonErisimYok')}
        hata={formHatasi === 'tarihGecmis' ? t('mobil.kayit.duzenle.tarihGecmis') : null}
        {...(form.sonErisim !== ''
          ? {
              temizle: {
                etiket: t('mobil.kayit.duzenle.suresizYap'),
                onTemizle: () => {
                  guncelle({ sonErisim: '' });
                },
              },
            }
          : {})}
        testID="kaynak-son-erisim"
      />
      <Secici
        baslik={t('mobil.kayit.duzenle.gorunurluk')}
        dikey
        deger={form.gorunurluk}
        onDegis={(v) => {
          guncelle({ gorunurluk: v });
        }}
        secenekler={[
          { deger: 'grup', etiket: t('mobil.kayit.duzenle.gorunurlukGrup') },
          { deger: 'secili_ogrenciler', etiket: t('mobil.kayit.duzenle.gorunurlukSecili') },
          { deger: 'ogretmen', etiket: t('mobil.kayit.duzenle.gorunurlukOgretmen') },
        ]}
      />
      {seciliOgrenciler ? (
        <View className="gap-2" testID="kaynak-alicilar">
          <Metin varyant="etiket" accessibilityRole="header">
            {t('mobil.kayit.duzenle.alicilar')}
          </Metin>
          {adaylar.isPending ? <Yukleniyor /> : null}
          {adaylar.isError ? (
            <HataDurumu mesaj={hataMesaji(adaylar.error)} tekrar={() => void adaylar.refetch()} />
          ) : null}
          {adaylar.data?.length === 0 ? (
            <Metin varyant="ikincil">{t('mobil.kayit.duzenle.aliciYok')}</Metin>
          ) : null}
          {adaylar.data && adaylar.data.length > 0 ? (
            <>
              <MetinGirdisi
                etiket={t('mobil.kayit.duzenle.aliciAra')}
                value={arama}
                onChangeText={setArama}
                autoCorrect={false}
                returnKeyType="search"
                testID="kaynak-alici-ara"
              />
              <Metin varyant="kucuk" accessibilityLiveRegion="polite">
                {t('mobil.kayit.duzenle.aliciSayisi', { n: form.ogrenciIdleri.length })}
              </Metin>
              {gorunenAdaylar.length === 0 ? (
                <Metin varyant="ikincil">{t('mobil.kayit.duzenle.aliciAramaBos')}</Metin>
              ) : null}
              <View className="flex-row flex-wrap gap-2">
                {gorunenAdaylar.map((a) => (
                  <Cip
                    key={a.id}
                    etiket={a.ad}
                    secili={form.ogrenciIdleri.includes(a.id)}
                    testID={`kaynak-alici-${a.id}`}
                    onPress={() => {
                      guncelle({
                        ogrenciIdleri: form.ogrenciIdleri.includes(a.id)
                          ? form.ogrenciIdleri.filter((x) => x !== a.id)
                          : [...form.ogrenciIdleri, a.id],
                      });
                    }}
                  />
                ))}
              </View>
            </>
          ) : null}
          {formHatasi === 'ogrenciSec' ? (
            <Metin varyant="ikincil" className="text-hata" accessibilityRole="alert">
              {t('mobil.kayit.duzenle.ogrenciSec')}
            </Metin>
          ) : null}
        </View>
      ) : null}
      <KonuSecici
        deger={{ bransKodu, konuId: form.konuId }}
        onDegis={(v) => {
          guncelle({ konuId: v.konuId });
        }}
        etiket={t('mobil.kayit.duzenle.konu')}
        baslangicBrans={bransKodu}
      />
      {cakisma ? (
        <Kart className="gap-2 border-uyari" testID="kaynak-cakisma" accessibilityRole="alert">
          <Metin varyant="etiket">{t('mobil.kayit.duzenle.cakismaBaslik')}</Metin>
          <Metin varyant="ikincil">{t('mobil.kayit.duzenle.cakismaMesaj')}</Metin>
          <Dugme
            etiket={t('mobil.kayit.duzenle.yenidenYukle')}
            testID="kaynak-yeniden-yukle"
            onPress={yenidenYukle}
          />
        </Kart>
      ) : kaydet.isError ? (
        <Metin
          varyant="ikincil"
          className="text-hata"
          accessibilityRole="alert"
          testID="kaynak-hata"
        >
          {hataMesaji(kaydet.error)}
        </Metin>
      ) : null}
      <Dugme
        buyuk
        etiket={t('mobil.kayit.duzenle.kaydet')}
        yukleniyor={kaydet.isPending}
        disabled={cakisma}
        testID="kaynak-kaydet"
        onPress={gonder}
      />
    </>
  );
}

/**
 * Ogretmen: ders kaydi/materyal duzenleme (`PATCH .../kaynaklar/:id`). Okunan `surum` iyimser kilit
 * olarak geri gonderilir; baskasi araya girdiyse 409 gelir, ekran Turkce aciklar ve "Guncel hali
 * yukle" kaydi yeniden okuyup formu yeni halle doldurur.
 * Konu (ders bransina gore) ve gorunurluk (grup / secili ogrenciler / ogretmen; alicilar grubun etkin
 * ogrencilerinden, adla aranir) da duzenlenir.
 */
export function KaynakDuzenleEkrani({
  kaynakId,
  baslik,
  bransKodu = null,
}: {
  kaynakId: string;
  baslik: string;
  /** Dersin bransi (konu secici on suzgeci); yoksa tum branslar. */
  bransKodu?: string | null;
}) {
  const { tz } = useSaatDilimi();
  const sorgu = useKaynakDetayi(kaynakId);
  const [yukleme, setYukleme] = useState(0);

  return (
    <Ekran kenarlar={['left', 'right', 'bottom']} klavye>
      {baslik ? (
        <View accessible accessibilityRole="header">
          <Metin varyant="altBaslik">{baslik}</Metin>
        </View>
      ) : null}
      {sorgu.isPending ? <Yukleniyor /> : null}
      {sorgu.isError && !sorgu.data ? (
        <HataDurumu mesaj={hataMesaji(sorgu.error)} tekrar={() => void sorgu.refetch()} />
      ) : null}
      {sorgu.data ? (
        <Form
          key={`${String(sorgu.data.surum)}-${String(yukleme)}`}
          kaynak={sorgu.data}
          tz={tz}
          bransKodu={bransKodu}
          yenidenYukle={() => {
            void sorgu.refetch().then(() => {
              setYukleme((n) => n + 1);
            });
          }}
        />
      ) : null}
    </Ekran>
  );
}
