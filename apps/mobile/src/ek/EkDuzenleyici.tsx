import { t } from '@kopru/i18n';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import type { MedyaTuru } from '../api/medyaTipleri';
import type { Ek } from '../api/ogrenmeTipleri';
import { boyutMetni } from '../ekranlar/OgrenmeEkleri';
import { Dugme } from '../ui/Dugme';
import { Ikon } from '../ui/Ikon';
import { Metin } from '../ui/Metin';
import { hataMesaji } from '../uygulama/hatalar';
import { EkSecici } from './EkSecici';
import { useEkSecimi } from './useEkSecimi';

interface Props {
  /** Sunucudaki mevcut ekler (sirali). */
  mevcut: readonly Ek[];
  tur: Extract<MedyaTuru, 'odev_eki' | 'plan_eki'>;
  /** Yeni ek kumesini (korunan + yeni hazir dosya kimlikleri, sirali) sunucuya yazar. */
  kaydet: (medyaDosyaIdleri: string[]) => Promise<unknown>;
  /** Kayit basarili oldugunda (`true`) ya da vazgecilince (`false`). */
  kapat: (kaydedildi: boolean) => void;
  testID?: string;
}

/**
 * Mevcut ekleri duzenleme (ogretmen): kaldirmak istenen ekler isaretlenir, yenileri `EkSecici` ile
 * eklenir (kalici yukleme hatti), "Kaydet" ek kumesini `PUT .../ekler` ile esitler. Yukleme
 * bitmeden ya da hatali dosya varken kayit kapali; hata Turkce gosterilir ve duzenleme acik kalir.
 */
export function EkDuzenleyici({ mevcut, tur, kaydet, kapat, testID = 'ek-duzenle' }: Props) {
  const [kaldirilan, setKaldirilan] = useState<ReadonlySet<string>>(new Set());
  const korunan = mevcut.filter((e) => !kaldirilan.has(e.medyaDosyaId));
  const depo = useEkSecimi(tur, korunan.length);

  const gonder = useMutation({
    networkMode: 'always',
    mutationFn: () => kaydet([...korunan.map((e) => e.medyaDosyaId), ...depo.hazirIdler]),
    onSuccess: () => {
      depo.temizle();
      kapat(true);
    },
  });

  const degisti = kaldirilan.size > 0 || depo.secimler.length > 0;
  const kapali = gonder.isPending || depo.yukleniyor || depo.hataVar || !degisti;

  return (
    <View className="gap-3 border-t border-kenar pt-3" testID={testID}>
      <Metin varyant="etiket">{t('mobil.ek.mevcutBaslik')}</Metin>
      {mevcut.length === 0 ? <Metin varyant="ikincil">{t('mobil.ogrenme.ek.yok')}</Metin> : null}
      {mevcut.map((e) => {
        const sira = e.sira + 1;
        const cikacak = kaldirilan.has(e.medyaDosyaId);
        const pdf = e.mimeTipi === 'application/pdf';
        return (
          <View
            key={e.medyaDosyaId}
            className="flex-row items-center gap-3 rounded-orta border border-kenar bg-yuzey p-3"
            testID={`${testID}-mevcut-${String(e.sira)}`}
          >
            <Ikon ad={pdf ? 'document-text-outline' : 'image-outline'} />
            <View className="flex-1">
              <Metin varyant="etiket" className={cikacak ? 'line-through' : undefined}>
                {t('mobil.ogrenme.ek.sira', { sira })}
              </Metin>
              <Metin varyant="kucuk">
                {pdf ? t('mobil.ogrenme.ek.pdf') : t('mobil.ogrenme.ek.gorsel')} ·{' '}
                {boyutMetni(e.boyutBayt)}
                {cikacak ? ` · ${t('mobil.ek.kaldirilacak')}` : ''}
              </Metin>
            </View>
            <Dugme
              varyant="hayalet"
              etiket={cikacak ? t('mobil.ek.geriAl') : t('ogrenme.ek.kaldir')}
              accessibilityLabel={
                cikacak
                  ? t('mobil.ek.geriAlEtiket', { sira })
                  : t('ogrenme.ek.kaldirEtiket', { sira })
              }
              testID={`${testID}-kaldir-${String(e.sira)}`}
              onPress={() => {
                setKaldirilan((o) => {
                  const yeni = new Set(o);
                  if (yeni.has(e.medyaDosyaId)) yeni.delete(e.medyaDosyaId);
                  else yeni.add(e.medyaDosyaId);
                  return yeni;
                });
              }}
            />
          </View>
        );
      })}
      <Metin varyant="etiket">{t('mobil.ek.yeniBaslik')}</Metin>
      <EkSecici depo={depo} disabled={gonder.isPending} testID={`${testID}-secici`} />
      {depo.hataVar ? (
        <Metin varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
          {t('mobil.ekSecici.yuklemeHatasi')}
        </Metin>
      ) : null}
      {gonder.isError ? (
        <Metin varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
          {hataMesaji(gonder.error)}
        </Metin>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        <Dugme
          etiket={t('mobil.ek.kaydet')}
          disabled={kapali}
          yukleniyor={gonder.isPending}
          testID={`${testID}-kaydet`}
          onPress={() => {
            gonder.mutate();
          }}
        />
        <Dugme
          varyant="hayalet"
          etiket={t('ortak.vazgec')}
          disabled={gonder.isPending}
          testID={`${testID}-vazgec`}
          onPress={() => {
            depo.temizle();
            kapat(false);
          }}
        />
      </View>
    </View>
  );
}
