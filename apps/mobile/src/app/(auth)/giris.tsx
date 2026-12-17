import { t } from '@kopru/i18n';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { MOCK_OTP } from '../../api/mock';
import { e164, epostaDuzenle, telefonBicimle } from '../../lib/telefon';
import { ortam } from '../../ortam';
import { Dugme } from '../../ui/Dugme';
import { Ekran } from '../../ui/Ekran';
import { Metin } from '../../ui/Metin';
import { MetinGirdisi } from '../../ui/MetinGirdisi';
import { Secici } from '../../ui/Secici';
import { useServisler } from '../../uygulama/baglam';
import { hataMesaji } from '../../uygulama/hatalar';

export default function Giris() {
  const router = useRouter();
  const { adaptorler, davet } = useServisler();
  const davetBekliyor = davet.durum.kullan((d) => d.asama === 'bekliyor');
  const [yontem, setYontem] = useState<'telefon' | 'eposta'>('telefon');
  const [epostaAcik, setEpostaAcik] = useState(false);
  const [girdi, setGirdi] = useState('');
  const [epostaGirdi, setEpostaGirdi] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);

  // E-posta secenegi yalniz sunucuda e-posta gonderimi aciksa gorunur (GET /auth/yontemler).
  useEffect(() => {
    let iptal = false;
    void adaptorler.auth.girisYontemleri().then((y) => {
      if (!iptal) setEpostaAcik(y.eposta);
    });
    return () => {
      iptal = true;
    };
  }, [adaptorler]);

  async function epostaGonder() {
    const adres = epostaDuzenle(epostaGirdi);
    if (!adres) {
      setHata(t('mobil.giris.epostaGecersiz'));
      return;
    }
    setHata(null);
    setYukleniyor(true);
    try {
      const { yenidenGondermeSn } = await adaptorler.auth.epostaOtpIste(adres);
      router.push({ pathname: '/kod', params: { eposta: adres, sn: String(yenidenGondermeSn) } });
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setYukleniyor(false);
    }
  }

  async function gonder() {
    const numara = e164(girdi);
    if (!numara) {
      setHata(t('mobil.giris.telefonGecersiz'));
      return;
    }
    setHata(null);
    setYukleniyor(true);
    try {
      const { yenidenGondermeSn } = await adaptorler.auth.otpIste(numara);
      router.push({ pathname: '/kod', params: { telefon: numara, sn: String(yenidenGondermeSn) } });
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setYukleniyor(false);
    }
  }

  return (
    <Ekran klavye className="justify-center">
      <View className="gap-2">
        <Metin varyant="baslik" accessibilityRole="header">
          {t('giris.baslik')}
        </Metin>
        <Metin varyant="ikincil">
          {yontem === 'eposta' ? t('mobil.giris.epostaAltBaslik') : t('mobil.giris.altBaslik')}
        </Metin>
      </View>
      {epostaAcik ? (
        <Secici
          baslik={t('mobil.giris.yontemEtiketi')}
          secenekler={[
            { deger: 'telefon', etiket: t('mobil.giris.yontemTelefon') },
            { deger: 'eposta', etiket: t('mobil.giris.yontemEposta') },
          ]}
          deger={yontem}
          onDegis={(y) => {
            setYontem(y);
            setHata(null);
          }}
        />
      ) : null}
      {yontem === 'eposta' && epostaAcik ? (
        <MetinGirdisi
          etiket={t('mobil.giris.epostaEtiketi')}
          placeholder={t('mobil.giris.epostaIpucu')}
          value={epostaGirdi}
          onChangeText={(v) => {
            setEpostaGirdi(v);
            setHata(null);
          }}
          hata={hata}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="send"
          onSubmitEditing={() => void epostaGonder()}
          autoFocus
        />
      ) : (
        <MetinGirdisi
          etiket={t('giris.telefon')}
          onek={t('mobil.giris.ulkeKodu')}
          placeholder={t('mobil.giris.telefonIpucu')}
          value={girdi}
          onChangeText={(v) => {
            setGirdi(telefonBicimle(v));
            setHata(null);
          }}
          hata={hata}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          returnKeyType="send"
          onSubmitEditing={() => void gonder()}
          autoFocus
        />
      )}
      <Dugme
        etiket={t('giris.kodGonder')}
        buyuk
        yukleniyor={yukleniyor}
        onPress={() => void (yontem === 'eposta' && epostaAcik ? epostaGonder() : gonder())}
      />
      {davetBekliyor ? (
        <Metin varyant="ikincil" accessibilityLiveRegion="polite">
          {t('mobil.davet.saklandi')}
        </Metin>
      ) : null}
      {ortam.apiMock ? (
        <Metin varyant="kucuk" className="text-center">
          {t('mobil.giris.mockIpucu').replace('123456', MOCK_OTP)}
        </Metin>
      ) : null}
    </Ekran>
  );
}
