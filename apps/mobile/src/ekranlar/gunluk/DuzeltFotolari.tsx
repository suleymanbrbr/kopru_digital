import { t } from '@kopru/i18n';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';

import { GUNLUK_SORU_EN_FAZLA_FOTOGRAF, type GunlukKayit } from '../../api/gunlukSoruTipleri';
import { galeridenAl, kameradanAl } from '../../foto/al';
import { fotoHazirla } from '../../foto/hazirla';
import type { FotoYuklemeDeposu } from '../../gunluk/useFotoYukleme';
import { gorselKaynagi } from '../../soru/gorsel';
import { IzinKarti } from '../../soru/parcalar';
import { Dugme } from '../../ui/Dugme';
import { Ikon } from '../../ui/Ikon';
import { Metin } from '../../ui/Metin';
import { useHucreDetayi } from '../../uygulama/gunluk';

interface Props {
  kayit: GunlukKayit;
  /** Kaydedince kayittan cikarilacak mevcut dosya kimlikleri. */
  kaldirilan: ReadonlySet<string>;
  onKaldirilan: (yeni: ReadonlySet<string>) => void;
  depo: FotoYuklemeDeposu;
}

const KUTU = { width: 96, height: 96 } as const;

/**
 * Ayni gun kayit duzeltmede fotograf yonetimi: mevcut fotograflar (adresler ogrencinin kendi hucre
 * ayrintisi uzerinden gelir) gorulur ve kaldirilmak uzere isaretlenir, yenileri kamera/galeriden
 * eklenir (kalici yukleme hatti). Kayit `PATCH dosya_idleri` ile korunan + yeni kimliklerle yapilir;
 * en fazla 5 fotograf.
 */
export function DuzeltFotolari({ kayit, kaldirilan, onKaldirilan, depo }: Props) {
  const detay = useHucreDetayi({
    bransKodu: kayit.bransKodu,
    konuId: kayit.konuId,
    zorluk: kayit.zorluk,
    donem: '7',
  });
  const adresler = useMemo(() => {
    const harita = new Map<string, string | null>();
    const k = detay.data?.kayitlar.find((x) => x.kaynak === 'gunluk' && x.id === kayit.id);
    for (const d of k?.dosyalar ?? []) harita.set(d.medyaDosyaId, d.adres);
    return harita;
  }, [detay.data, kayit.id]);

  const [hazirlaniyor, setHazirlaniyor] = useState(0);
  const [izin, setIzin] = useState(false);
  const [mesaj, setMesaj] = useState<string | null>(null);

  const korunan = kayit.dosyalar.filter((id) => !kaldirilan.has(id)).length;
  const toplam = korunan + depo.fotolar.length + hazirlaniyor;
  const yer = Math.max(0, GUNLUK_SORU_EN_FAZLA_FOTOGRAF - toplam);

  function degistir(id: string) {
    const yeni = new Set(kaldirilan);
    if (yeni.has(id)) yeni.delete(id);
    else yeni.add(id);
    onKaldirilan(yeni);
  }

  async function foto(sonuc: Awaited<ReturnType<typeof kameradanAl>>) {
    setMesaj(null);
    if (sonuc.durum === 'izin') {
      setIzin(true);
      return;
    }
    if (sonuc.durum === 'yok') {
      setMesaj(t('mobil.gunluk.form.kameraYok'));
      return;
    }
    if (sonuc.durum !== 'tamam') return;
    setIzin(false);
    const alinan = sonuc.fotograflar.slice(0, yer);
    setHazirlaniyor((n) => n + alinan.length);
    for (const f of alinan) {
      try {
        const h = await fotoHazirla(f.uri, { genislik: f.genislik, yukseklik: f.yukseklik });
        await depo.ekle(h.uri);
      } catch {
        setMesaj(t('mobil.gunluk.form.fotoHatasi'));
      } finally {
        setHazirlaniyor((n) => n - 1);
      }
    }
  }

  return (
    <View className="gap-2" testID="gunluk-foto">
      <Metin varyant="etiket" accessibilityRole="header">
        {t('mobil.gunluk.form.fotograf', { n: toplam, en: GUNLUK_SORU_EN_FAZLA_FOTOGRAF })}
      </Metin>
      <Metin varyant="kucuk">{t('mobil.gunluk.form.fotoDuzeltIpucu')}</Metin>

      {kayit.dosyalar.length > 0 ? (
        <View className="gap-2" testID="gunluk-foto-mevcut">
          <Metin varyant="kucuk">{t('mobil.gunluk.form.fotoMevcut')}</Metin>
          <View className="flex-row flex-wrap gap-2">
            {kayit.dosyalar.map((id, i) => {
              const adres = adresler.get(id);
              const cikacak = kaldirilan.has(id);
              const etiket = t('mobil.gunluk.form.fotoEtiketi', { n: i + 1 });
              return (
                <View key={id} className="gap-1" testID={`gunluk-foto-mevcut-${String(i)}`}>
                  {adres ? (
                    <Image
                      source={gorselKaynagi(adres)}
                      accessibilityLabel={etiket}
                      className="rounded-orta bg-yuzeyIkincil"
                      style={[KUTU, cikacak ? { opacity: 0.4 } : null]}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      accessible
                      accessibilityLabel={etiket}
                      className="items-center justify-center rounded-orta bg-yuzeyIkincil"
                      style={KUTU}
                    >
                      {detay.isPending ? <ActivityIndicator /> : <Ikon ad="image-outline" />}
                    </View>
                  )}
                  {cikacak ? (
                    <Metin varyant="kucuk" className="text-hata">
                      {t('mobil.gunluk.form.fotoKaldirilacak')}
                    </Metin>
                  ) : null}
                  <Dugme
                    varyant="ikincil"
                    etiket={cikacak ? t('mobil.ek.geriAl') : t('mobil.gunluk.form.fotoKaldir')}
                    accessibilityLabel={t(
                      cikacak
                        ? 'mobil.gunluk.form.fotoGeriAlEtiket'
                        : 'mobil.gunluk.form.fotoKaldirEtiket',
                      { n: i + 1 },
                    )}
                    testID={`gunluk-foto-kaldir-${String(i)}`}
                    onPress={() => {
                      degistir(id);
                    }}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {depo.fotolar.length > 0 || hazirlaniyor > 0 ? (
        <View className="gap-2" testID="gunluk-foto-yeni">
          <Metin varyant="kucuk">{t('mobil.gunluk.form.fotoYeni')}</Metin>
          <View className="flex-row flex-wrap gap-2">
            {depo.fotolar.map((f, i) => (
              <View key={f.yuklemeId} className="gap-1" testID={`gunluk-foto-yeni-${String(i)}`}>
                <Image
                  source={{ uri: f.uri }}
                  accessibilityLabel={t('mobil.gunluk.form.fotoEtiketi', {
                    n: korunan + i + 1,
                  })}
                  className="rounded-orta bg-yuzeyIkincil"
                  style={KUTU}
                />
                <Metin
                  varyant="kucuk"
                  className={f.durum === 'hata' ? 'text-hata' : undefined}
                  accessibilityLiveRegion="polite"
                >
                  {t(`mobil.ekSecici.durum.${f.durum}`)}
                </Metin>
                {f.durum === 'hata' ? (
                  <Dugme
                    varyant="ikincil"
                    etiket={t('mobil.ekSecici.yenidenDene')}
                    onPress={() => {
                      depo.yenidenDene(f.yuklemeId);
                    }}
                  />
                ) : null}
                <Dugme
                  varyant="ikincil"
                  etiket={t('mobil.gunluk.form.fotoSil')}
                  accessibilityLabel={`${t('mobil.gunluk.form.fotoSil')}: ${t('mobil.gunluk.form.fotoEtiketi', { n: korunan + i + 1 })}`}
                  testID={`gunluk-foto-yeni-sil-${String(i)}`}
                  onPress={() => {
                    depo.kaldir(f.yuklemeId);
                  }}
                />
              </View>
            ))}
            {hazirlaniyor > 0 ? (
              <View
                className="items-center justify-center rounded-orta bg-yuzeyIkincil"
                style={KUTU}
              >
                <ActivityIndicator />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {depo.yukleniyor ? (
        <Metin varyant="kucuk" accessibilityLiveRegion="polite" testID="gunluk-foto-bekle">
          {t('mobil.ekSecici.yuklemeBekle')}
        </Metin>
      ) : null}
      {depo.hataVar ? (
        <Metin varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
          {t('mobil.ekSecici.yuklemeHatasi')}
        </Metin>
      ) : null}

      {yer > 0 ? (
        <View className="flex-row gap-2">
          <Dugme
            className="flex-1"
            varyant="ikincil"
            etiket={t('mobil.gunluk.form.kameraIleCek')}
            testID="gunluk-foto-kamera"
            onPress={() => {
              void kameradanAl().then(foto);
            }}
          />
          <Dugme
            className="flex-1"
            varyant="ikincil"
            etiket={t('mobil.gunluk.form.galeridenSec')}
            testID="gunluk-foto-galeri"
            onPress={() => {
              void galeridenAl(Math.max(1, yer)).then(foto);
            }}
          />
        </View>
      ) : null}
      {izin ? (
        <IzinKarti
          tur="kamera"
          kapat={() => {
            setIzin(false);
          }}
        />
      ) : null}
      {mesaj ? (
        <Metin varyant="ikincil" className="text-hata" accessibilityRole="alert">
          {mesaj}
        </Metin>
      ) : null}
    </View>
  );
}
