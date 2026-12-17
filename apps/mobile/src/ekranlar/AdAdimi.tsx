import { t } from '@kopru/i18n';
import { useState } from 'react';

import { Dugme } from '../ui/Dugme';
import { Ekran } from '../ui/Ekran';
import { Metin } from '../ui/Metin';
import { MetinGirdisi } from '../ui/MetinGirdisi';
import { useServisler } from '../uygulama/baglam';
import { hataMesaji } from '../uygulama/hatalar';

/**
 * Ilk giris adimi: adi olmayan kullanicidan (KVKK onayindan sonra, kurum seciminden once) gorunen adini
 * ister. Web ile ayni kural ve ayni uc (`PATCH /v1/hesap/ben`, `oturum.adGuncelle`). Ad kaydedilince
 * oturum durumundaki ad dolar ve `Stack.Protected` kullaniciyi sonraki adima tasir; tek seferliktir.
 * Davet bir ad tasidiysa kabul sirasinda sunucu profili doldurur ve bu ekran hic gosterilmez.
 */
export function AdAdimi() {
  const { oturum } = useServisler();
  const [ad, setAd] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediyor, setKaydediyor] = useState(false);

  async function kaydet() {
    const temiz = ad.trim();
    if (temiz.length < 2) {
      setHata(t('adAdimi.kisa'));
      return;
    }
    setKaydediyor(true);
    setHata(null);
    try {
      await oturum.adGuncelle(temiz);
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setKaydediyor(false);
    }
  }

  return (
    <Ekran>
      <Metin varyant="baslik" accessibilityRole="header">
        {t('adAdimi.baslik')}
      </Metin>
      <Metin varyant="ikincil">{t('adAdimi.aciklama')}</Metin>
      <MetinGirdisi
        testID="ad-adimi-girdi"
        etiket={t('adAdimi.etiket')}
        placeholder={t('adAdimi.ipucu')}
        value={ad}
        onChangeText={(v) => {
          setAd(v);
          setHata(null);
        }}
        hata={hata}
        autoCapitalize="words"
        autoFocus
        textContentType="name"
        maxLength={100}
        returnKeyType="done"
        onSubmitEditing={() => void kaydet()}
      />
      <Dugme
        etiket={t('adAdimi.devam')}
        buyuk
        yukleniyor={kaydediyor}
        onPress={() => void kaydet()}
      />
      <Dugme varyant="hayalet" etiket={t('adAdimi.cikis')} onPress={() => void oturum.cikis()} />
    </Ekran>
  );
}
