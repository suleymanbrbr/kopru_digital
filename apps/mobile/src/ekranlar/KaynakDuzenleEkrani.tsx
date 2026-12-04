import { t } from '@kopru/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { KaynakDetayi, KaynakGuncelleGirdisi } from '../api/kayitTipleri';
import { apiHatasiMi } from '../api/tipler';
import {
  kaynakFarki,
  kaynakFormuOlustur,
  type KaynakFormHatasi,
  type KaynakFormu,
} from '../kayit/duzenle';
import { bugunTarihi } from '../lib/saat';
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

function Form({
  kaynak,
  tz,
  yenidenYukle,
}: {
  kaynak: KaynakDetayi;
  tz: string;
  yenidenYukle: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { adaptorler } = useServisler();
  const [form, setForm] = useState<KaynakFormu>(() => kaynakFormuOlustur(kaynak, tz));
  const [formHatasi, setFormHatasi] = useState<KaynakFormHatasi | null>(null);
  const seciliOgrenciler = kaynak.gorunurluk === 'secili_ogrenciler';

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
      {seciliOgrenciler ? (
        <Metin varyant="ikincil" testID="kaynak-secili-ogrenciler">
          {t('mobil.kayit.duzenle.seciliOgrenciler')}
        </Metin>
      ) : (
        <Secici
          baslik={t('mobil.kayit.duzenle.gorunurluk')}
          dikey
          deger={form.gorunurluk}
          onDegis={(v) => {
            guncelle({ gorunurluk: v });
          }}
          secenekler={[
            { deger: 'grup', etiket: t('mobil.kayit.duzenle.gorunurlukGrup') },
            { deger: 'ogretmen', etiket: t('mobil.kayit.duzenle.gorunurlukOgretmen') },
          ]}
        />
      )}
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
 * yukle" kaydi yeniden okuyup formu yeni halle doldurur. Secili ogrenciler ve konu web'de duzenlenir.
 */
export function KaynakDuzenleEkrani({ kaynakId, baslik }: { kaynakId: string; baslik: string }) {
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
