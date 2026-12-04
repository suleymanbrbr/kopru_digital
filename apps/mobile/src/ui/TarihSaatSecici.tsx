import { t } from '@kopru/i18n';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { saatGecerliMi, tarihGecerliMi, yerelDenUtc, yerelSaat, yerelTarih } from '../lib/saat';
import { useTema } from '../tema/TemaSaglayici';
import { Dugme } from './Dugme';
import { Ikon } from './Ikon';
import { Metin } from './Metin';

const YEREL_AYAR = 'tr-TR';

interface Props {
  etiket: string;
  mod: 'tarih' | 'saat';
  /** `YYYY-MM-DD` (tarih) ya da `SS:DD` (saat); kurum saat diliminde. Bos metin: secilmemis (yalniz tarih). */
  deger: string;
  onDegis: (deger: string) => void;
  /** Kurum saat dilimi (IANA); cihaz saat dilimine guvenilmez. */
  tz: string;
  /**
   * Saat modunda secicinin gosterdigi gun (`YYYY-MM-DD`; yaz saati gecisinde dogru an icin); tarih
   * modunda `deger` bossa secicinin acilacagi gun.
   */
  gun?: string;
  hata?: string | null;
  /** Secili degeri temizleme (istege bagli alanlar). */
  temizle?: { etiket: string; onTemizle: () => void };
  /** Bos degerde gosterilen metin. */
  bosMetin?: string;
  testID?: string;
}

/** Secicinin gosterdigi an: kurum yerel tarih+saatinin UTC karsiligi (cihaz saat diliminden bagimsiz). */
function aniOlustur(mod: 'tarih' | 'saat', deger: string, gun: string, tz: string): Date {
  const tarih = mod === 'tarih' ? deger || gun : gun;
  const saat = mod === 'saat' ? deger : '12:00';
  const gecerliTarih = tarihGecerliMi(tarih) ? tarih : yerelTarih(Date.now(), tz);
  const gecerliSaat = saatGecerliMi(saat) ? saat : '12:00';
  return new Date(yerelDenUtc(gecerliTarih, gecerliSaat, tz));
}

/** Okunur gosterim: "Pazartesi 9 Kasım 2026" / "16:00" (24 saat). */
export function secimMetni(mod: 'tarih' | 'saat', deger: string): string {
  if (mod === 'saat') return deger;
  if (!tarihGecerliMi(deger)) return '';
  try {
    return new Date(`${deger}T12:00:00Z`).toLocaleDateString(YEREL_AYAR, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long',
    });
  } catch {
    return deger;
  }
}

/**
 * Yerel tarih ya da saat secici (`@react-native-community/datetimepicker`). Turkce yerel ayar, 24 saat
 * ve KURUM saat dilimi (`timeZoneName`) kullanilir; secilen an `lib/saat` yardimcilariyla kurum
 * yerel tarih/saatine cevrilir (UTC'ye cevirme formda `yerelDenUtc` ile mevcut yoldan gider).
 * Android: sistem diyalogu; iOS: alanin altinda acilan satir ici secici ("Tamam" ile kapanir).
 */
export function TarihSaatSecici({
  etiket,
  mod,
  deger,
  onDegis,
  tz,
  gun = '',
  hata,
  temizle,
  bosMetin,
  testID,
}: Props) {
  const { renkler } = useTema();
  const [acik, setAcik] = useState(false);
  const metin = secimMetni(mod, deger) || (bosMetin ?? t('mobil.ders.bitisYok'));
  const an = aniOlustur(mod, deger, gun, tz);

  function uygula(tarihi: Date) {
    const ms = tarihi.getTime();
    onDegis(mod === 'tarih' ? yerelTarih(ms, tz) : yerelSaat(ms, tz));
  }

  function ac() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: an,
        mode: mod === 'tarih' ? 'date' : 'time',
        is24Hour: true,
        timeZoneName: tz,
        onValueChange: (_e, secilen) => {
          uygula(secilen);
        },
      });
      return;
    }
    setAcik((a) => !a);
  }

  return (
    <View className="gap-2">
      <Metin varyant="etiket">{etiket}</Metin>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('mobil.ders.gunDegerEtiketi', { etiket, deger: metin })}
        accessibilityHint={t('mobil.ders.secimIpucu')}
        accessibilityState={{ expanded: Platform.OS === 'android' ? undefined : acik }}
        testID={testID}
        onPress={ac}
        className={`min-h-12 flex-row items-center justify-between gap-2 rounded-orta border bg-yuzey px-4 py-3 active:opacity-80 ${
          hata ? 'border-hata' : acik ? 'border-birincil' : 'border-kenar'
        }`}
      >
        <Metin className="flex-1">{metin}</Metin>
        <Ikon ad={mod === 'tarih' ? 'calendar-outline' : 'time-outline'} boyut={20} />
      </Pressable>
      {acik && Platform.OS !== 'android' ? (
        <View className="gap-2" testID={testID ? `${testID}-secici` : undefined}>
          <DateTimePicker
            value={an}
            mode={mod === 'tarih' ? 'date' : 'time'}
            display={mod === 'tarih' ? 'inline' : 'spinner'}
            locale={YEREL_AYAR}
            is24Hour
            timeZoneName={tz}
            minuteInterval={5}
            accentColor={renkler.birincil}
            accessibilityLabel={etiket}
            onValueChange={(_e, secilen) => {
              uygula(secilen);
            }}
          />
          <Dugme
            varyant="ikincil"
            etiket={t('mobil.ders.secimTamam')}
            accessibilityLabel={t('mobil.ders.gunDegerEtiketi', {
              etiket: t('mobil.ders.secimTamam'),
              deger: etiket,
            })}
            onPress={() => {
              setAcik(false);
            }}
          />
        </View>
      ) : null}
      {temizle && deger !== '' ? (
        <Dugme varyant="hayalet" etiket={temizle.etiket} onPress={temizle.onTemizle} />
      ) : null}
      {hata ? (
        <Metin varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
          {hata}
        </Metin>
      ) : null}
    </View>
  );
}
