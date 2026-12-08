import { t } from '@kopru/i18n';
import { View } from 'react-native';

import { boyutMetni } from '../ekranlar/OgrenmeEkleri';
import { Dugme } from '../ui/Dugme';
import { Ikon } from '../ui/Ikon';
import { Metin } from '../ui/Metin';
import type { EkSecimDeposu } from './useEkSecimi';

/**
 * Dosya ekle dugmeleri (PDF ve galeriden fotograf) ve secilen dosyalarin yukleme satirlari.
 * Yukleme kalici kuyrukla (presigned PUT) yapilir; durum metni ve "Yeniden dene" ekran
 * okuyucuya da okunur (`accessibilityLiveRegion`).
 */
export function EkSecici({
  depo,
  disabled = false,
  testID = 'ek-secici',
}: {
  depo: EkSecimDeposu;
  disabled?: boolean;
  testID?: string;
}) {
  const pasif = disabled || depo.dolu || depo.mesgul;
  return (
    <View className="gap-3" testID={testID}>
      <View className="flex-row flex-wrap gap-2">
        <Dugme
          varyant="ikincil"
          etiket={t('mobil.ekSecici.pdfSec')}
          disabled={pasif}
          yukleniyor={depo.mesgulTur === 'pdf'}
          testID={`${testID}-pdf`}
          onPress={() => {
            void depo.pdfEkle();
          }}
        />
        <Dugme
          varyant="ikincil"
          etiket={t('mobil.ekSecici.fotografSec')}
          disabled={pasif}
          yukleniyor={depo.mesgulTur === 'foto'}
          testID={`${testID}-foto`}
          onPress={() => {
            void depo.fotografEkle();
          }}
        />
      </View>
      {depo.hatalar.map((h) => (
        <Metin key={h} varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
          {h}
        </Metin>
      ))}
      {depo.yukleniyor ? (
        <Metin varyant="kucuk" accessibilityLiveRegion="polite" testID={`${testID}-bekle`}>
          {t('mobil.ekSecici.yuklemeBekle')}
        </Metin>
      ) : null}
      {depo.secimler.map((s, i) => {
        const durumMetni = t(`mobil.ekSecici.durum.${s.durum}`);
        return (
          <View
            key={s.yuklemeId}
            className="gap-2 rounded-orta border border-kenar bg-yuzey p-3"
            testID={`${testID}-ogesi-${String(i)}`}
          >
            <View className="flex-row items-center gap-3">
              <Ikon
                ad={s.mimeTipi === 'application/pdf' ? 'document-text-outline' : 'image-outline'}
              />
              <View className="flex-1">
                <Metin varyant="etiket" numberOfLines={1}>
                  {s.ad}
                </Metin>
                <Metin
                  varyant="kucuk"
                  className={s.durum === 'hata' ? 'text-hata' : undefined}
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={t('mobil.ekSecici.durumEtiketi', {
                    ad: s.ad,
                    durum: durumMetni,
                  })}
                >
                  {boyutMetni(s.boyutBayt)} · {durumMetni}
                </Metin>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-2">
              {s.durum === 'hata' ? (
                <Dugme
                  varyant="ikincil"
                  etiket={t('mobil.ekSecici.yenidenDene')}
                  accessibilityLabel={t('mobil.ekSecici.yenidenDeneEtiketi', { ad: s.ad })}
                  onPress={() => {
                    depo.yenidenDene(s.yuklemeId);
                  }}
                />
              ) : null}
              <Dugme
                varyant="hayalet"
                etiket={t('ogrenme.ek.kaldir')}
                accessibilityLabel={t('ogrenme.ek.kaldirEtiket', { sira: s.ad })}
                testID={`${testID}-kaldir-${String(i)}`}
                onPress={() => {
                  depo.kaldir(s.yuklemeId);
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
