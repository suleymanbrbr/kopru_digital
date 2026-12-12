import { t } from '@kopru/i18n';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { belgeAlgila, belgeAlgilamaVar, belgeHazirla } from '../foto/belge';
import {
  dortgenDondur,
  dortgenKoseTasi,
  dortgenSinirKutusu,
  nokta as dortgenNoktasi,
  uzaklik,
  type Dortgen,
  type Nokta,
} from '../foto/dortgen';
import {
  TUM_ALAN,
  dondurulmusBoyut,
  koseyiTasi,
  sigdir,
  type Boyut,
  type KirpmaAlani,
  type Kose,
} from '../foto/geometri';
import { fotoHazirla, type HazirFoto } from '../foto/hazirla';
import { Ikon } from '../ui/Ikon';
import { Metin } from '../ui/Metin';

const KOSELER: { kose: Kose; anahtar: 'ustSol' | 'ustSag' | 'altSol' | 'altSag' }[] = [
  { kose: 'ust-sol', anahtar: 'ustSol' },
  { kose: 'ust-sag', anahtar: 'ustSag' },
  { kose: 'alt-sol', anahtar: 'altSol' },
  { kose: 'alt-sag', anahtar: 'altSag' },
];
const TUTAMAC = 44;
const DORTGEN_ETIKETLERI = ['ustSol', 'ustSag', 'altSag', 'altSol'] as const;

/** Iki nokta arasina (piksel) ince bir cizgi cizer. */
function Cizgi({ a, b }: { a: Nokta; b: Nokta }) {
  const uzunluk = uzaklik(a, b);
  const aci = Math.atan2(b.y - a.y, b.x - a.x);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (a.x + b.x) / 2 - uzunluk / 2,
        top: (a.y + b.y) / 2 - 1.5,
        width: uzunluk,
        height: 3,
        backgroundColor: '#FFFFFF',
        transform: [{ rotate: `${aci}rad` }],
      }}
    />
  );
}

/** Serbest dortgenin kose tutamaci: surukleme goruntu koordinatina (0..1) cevrilir. */
function DortgenTutamac({
  indeks,
  etiket,
  nokta,
  boyut,
  tasi,
}: {
  indeks: number;
  etiket: string;
  /** Kosenin ekrandaki konumu (px). */
  nokta: Nokta;
  /** Goruntunun ekrandaki yerlesimi: normalize koordinat = (px - sol) / genislik. */
  boyut: { genislik: number; yukseklik: number; sol: number; ust: number };
  tasi: (indeks: number, hedef: Nokta) => void;
}) {
  const bas = useRef({ px: 0, py: 0, kx: 0, ky: 0 });
  return (
    <View
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        bas.current = {
          px: e.nativeEvent.pageX,
          py: e.nativeEvent.pageY,
          kx: nokta.x,
          ky: nokta.y,
        };
      }}
      onResponderMove={(e) => {
        const b = bas.current;
        tasi(indeks, {
          x: (b.kx + e.nativeEvent.pageX - b.px - boyut.sol) / boyut.genislik,
          y: (b.ky + e.nativeEvent.pageY - b.py - boyut.ust) / boyut.yukseklik,
        });
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={etiket}
      testID={`dortgen-${indeks}`}
      style={{
        position: 'absolute',
        left: nokta.x - TUTAMAC / 2,
        top: nokta.y - TUTAMAC / 2,
        width: TUTAMAC,
        height: TUTAMAC,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        className="h-6 w-6 rounded-tam border-2 bg-birincil"
        style={{ borderColor: '#FFFFFF' }}
      />
    </View>
  );
}

function Tutamac({
  kose,
  etiket,
  x,
  y,
  alan,
  boyut,
  degistir,
}: {
  kose: Kose;
  etiket: string;
  x: number;
  y: number;
  alan: KirpmaAlani;
  boyut: { genislik: number; yukseklik: number; sol: number; ust: number };
  degistir: (a: KirpmaAlani) => void;
}) {
  // Surukleme baslangici: dokunus noktasi (sayfa) ve kosenin o andaki konumu (px).
  const bas = useRef({ px: 0, py: 0, kx: 0, ky: 0 });
  return (
    <View
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const sag = kose.endsWith('sag');
        const alt = kose.startsWith('alt');
        bas.current = {
          px: e.nativeEvent.pageX,
          py: e.nativeEvent.pageY,
          kx: (sag ? alan.x + alan.g : alan.x) * boyut.genislik,
          ky: (alt ? alan.y + alan.y2 : alan.y) * boyut.yukseklik,
        };
      }}
      onResponderMove={(e) => {
        const b = bas.current;
        degistir(
          koseyiTasi(
            alan,
            kose,
            (b.kx + e.nativeEvent.pageX - b.px) / boyut.genislik,
            (b.ky + e.nativeEvent.pageY - b.py) / boyut.yukseklik,
          ),
        );
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={etiket}
      testID={`kirp-${kose}`}
      style={{
        position: 'absolute',
        left: x - TUTAMAC / 2,
        top: y - TUTAMAC / 2,
        width: TUTAMAC,
        height: TUTAMAC,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        className="h-6 w-6 rounded-tam border-2 bg-birincil"
        style={{ borderColor: '#FFFFFF' }}
      />
    </View>
  );
}

/**
 * Kirp ve dondur (tam ekran). Dondurme asil fotograftan yapilir (nesil kaybi yok); onizleme kucuk
 * surumdur. "Tamam": dondur + kirp + 2000 px + JPEG (250-400 KB hedefi).
 *
 * Otomatik kenar algilama (iOS: Vision): acilista sayfa dortgeni aranir; bulunursa dort serbest kose
 * tutamaci ile onerilir ("Tamam" perspektifi duzeltir). Algilanamazsa, cihaz desteklemezse ya da
 * `taranmis` (belge kamerasi zaten duzeltti) ise eski elle kirpma (eksen hizali dikdortgen) aynen
 * kalir; "Elle kirp" / "Sayfayi algila" ile ikisi arasinda gecilir.
 */
export function FotoDuzenle({
  uri,
  boyut,
  taranmis = false,
  onTamam,
  onVazgec,
}: {
  uri: string;
  boyut: Boyut;
  /** Belge kamerasindan geldi (duzeltilmis): otomatik algilama denenmez. */
  taranmis?: boolean;
  onTamam: (f: HazirFoto) => void;
  onVazgec: () => void;
}) {
  const ins = useSafeAreaInsets();
  const [derece, setDerece] = useState(0);
  const [alan, setAlan] = useState<KirpmaAlani>(TUM_ALAN);
  const [kap, setKap] = useState<Boyut>({ genislik: 0, yukseklik: 0 });
  const [onizleme, setOnizleme] = useState<string>(uri);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState(false);

  // Otomatik algilama: `dortgen` doluysa dortgen kipi, bossa elle (dikdortgen) kirpma.
  const algilamaVar = !taranmis && belgeAlgilamaVar();
  const [algi, setAlgi] = useState<'bekliyor' | 'bulundu' | 'yok'>(
    algilamaVar ? 'bekliyor' : 'yok',
  );
  const [algilanan, setAlgilanan] = useState<Dortgen | null>(null);
  const [dortgen, setDortgen] = useState<Dortgen | null>(null);
  const dereceRef = useRef(0);
  useEffect(() => {
    dereceRef.current = derece;
  }, [derece]);
  const elleRef = useRef(false);

  useEffect(() => {
    if (!algilamaVar) return;
    let iptal = false;
    void belgeAlgila(uri).then((d) => {
      if (iptal) return;
      setAlgilanan(d);
      setAlgi(d ? 'bulundu' : 'yok');
      // Kullanici algilama sirasinda elle kirpmaya basladiysa onu ezme.
      if (d && !elleRef.current) setDortgen(dortgenDondur(d, dereceRef.current));
    });
    return () => {
      iptal = true;
    };
  }, [uri, algilamaVar]);

  const donmusBoyut = dondurulmusBoyut(boyut, derece);

  useEffect(() => {
    let iptal = false;
    async function yap() {
      if (derece === 0) {
        setOnizleme(uri);
        return;
      }
      const ctx = ImageManipulator.manipulate(uri).rotate(derece).resize({ width: 1200 });
      const r = await (
        await ctx.renderAsync()
      ).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
      if (!iptal) setOnizleme(r.uri);
    }
    void yap();
    return () => {
      iptal = true;
    };
  }, [derece, uri]);

  const KENAR = 28;
  const ic =
    kap.genislik > 0
      ? sigdir(donmusBoyut, {
          genislik: kap.genislik - 2 * KENAR,
          yukseklik: kap.yukseklik - 2 * KENAR,
        })
      : null;
  const yerlesim = ic ? { ...ic, sol: ic.sol + KENAR, ust: ic.ust + KENAR } : null;

  function olc(e: LayoutChangeEvent) {
    setKap({ genislik: e.nativeEvent.layout.width, yukseklik: e.nativeEvent.layout.height });
  }

  async function tamam() {
    setMesgul(true);
    setHata(false);
    try {
      onTamam(
        dortgen
          ? await belgeHazirla(uri, boyut, dortgen, derece)
          : await fotoHazirla(uri, boyut, { dondur: derece, kirp: alan }),
      );
    } catch {
      setHata(true);
      setMesgul(false);
    }
  }

  const sol = yerlesim ? yerlesim.sol + alan.x * yerlesim.genislik : 0;
  const ust = yerlesim ? yerlesim.ust + alan.y * yerlesim.yukseklik : 0;
  const gen = yerlesim ? alan.g * yerlesim.genislik : 0;
  const yuk = yerlesim ? alan.y2 * yerlesim.yukseklik : 0;

  return (
    <Modal visible animationType="slide" onRequestClose={onVazgec} statusBarTranslucent>
      <View
        className="flex-1"
        style={{ backgroundColor: '#000000', paddingTop: ins.top, paddingBottom: ins.bottom }}
      >
        <View className="flex-row items-center justify-between px-4 py-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('mobil.soru.kirp.vazgec')}
            onPress={onVazgec}
            className="min-h-dokunma justify-center"
          >
            <Metin style={{ color: '#FFFFFF' }}>{t('mobil.soru.kirp.vazgec')}</Metin>
          </Pressable>
          <Metin varyant="altBaslik" accessibilityRole="header" style={{ color: '#FFFFFF' }}>
            {t('mobil.soru.kirp.baslik')}
          </Metin>
          <View style={{ width: 56 }} />
        </View>

        <View className="flex-1" onLayout={olc}>
          {yerlesim ? (
            <>
              <Image
                source={{ uri: onizleme }}
                style={{
                  position: 'absolute',
                  left: yerlesim.sol,
                  top: yerlesim.ust,
                  width: yerlesim.genislik,
                  height: yerlesim.yukseklik,
                }}
                resizeMode="stretch"
                accessibilityLabel={t('mobil.soru.ogrenci.fotografEtiketi', { n: 1 })}
              />
              {dortgen ? (
                <>
                  {dortgen.map((p, i) => {
                    const a = {
                      x: yerlesim.sol + p.x * yerlesim.genislik,
                      y: yerlesim.ust + p.y * yerlesim.yukseklik,
                    };
                    const sonraki = dortgenNoktasi(dortgen, (i + 1) % 4);
                    const b = {
                      x: yerlesim.sol + sonraki.x * yerlesim.genislik,
                      y: yerlesim.ust + sonraki.y * yerlesim.yukseklik,
                    };
                    return <Cizgi key={`c${i}`} a={a} b={b} />;
                  })}
                  {dortgen.map((p, i) => (
                    <DortgenTutamac
                      key={`t${i}`}
                      indeks={i}
                      etiket={t('mobil.soru.kirp.kose', {
                        kose: t(`mobil.soru.kirp.${DORTGEN_ETIKETLERI[i] ?? 'ustSol'}`),
                      })}
                      nokta={{
                        x: yerlesim.sol + p.x * yerlesim.genislik,
                        y: yerlesim.ust + p.y * yerlesim.yukseklik,
                      }}
                      boyut={yerlesim}
                      tasi={(indeks, hedef) => {
                        setDortgen((d) => (d ? dortgenKoseTasi(d, indeks, hedef) : d));
                      }}
                    />
                  ))}
                </>
              ) : (
                <>
                  {/* Kirpma disini karart */}
                  <View
                    style={{
                      position: 'absolute',
                      left: yerlesim.sol,
                      top: yerlesim.ust,
                      width: yerlesim.genislik,
                      height: alan.y * yerlesim.yukseklik,
                      backgroundColor: 'rgba(0,0,0,0.55)',
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: yerlesim.sol,
                      top: ust + yuk,
                      width: yerlesim.genislik,
                      height: Math.max(0, yerlesim.ust + yerlesim.yukseklik - ust - yuk),
                      backgroundColor: 'rgba(0,0,0,0.55)',
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: yerlesim.sol,
                      top: ust,
                      width: alan.x * yerlesim.genislik,
                      height: yuk,
                      backgroundColor: 'rgba(0,0,0,0.55)',
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: sol + gen,
                      top: ust,
                      width: Math.max(0, yerlesim.sol + yerlesim.genislik - sol - gen),
                      height: yuk,
                      backgroundColor: 'rgba(0,0,0,0.55)',
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: sol,
                      top: ust,
                      width: gen,
                      height: yuk,
                      borderWidth: 2,
                      borderColor: '#FFFFFF',
                    }}
                  />
                  {KOSELER.map(({ kose, anahtar }) => (
                    <Tutamac
                      key={kose}
                      kose={kose}
                      etiket={t('mobil.soru.kirp.kose', { kose: t(`mobil.soru.kirp.${anahtar}`) })}
                      x={kose.endsWith('sag') ? sol + gen : sol}
                      y={kose.startsWith('alt') ? ust + yuk : ust}
                      alan={alan}
                      boyut={yerlesim}
                      degistir={(a) => {
                        elleRef.current = true;
                        setAlan(a);
                      }}
                    />
                  ))}
                </>
              )}
            </>
          ) : null}
        </View>

        <View className="items-center gap-2 px-4 pb-3 pt-2">
          {hata ? (
            <Metin varyant="ikincil" style={{ color: '#FFFFFF' }} accessibilityRole="alert">
              {t('mobil.soru.ogrenci.fotografHazirlanamadi')}
            </Metin>
          ) : (
            <Metin varyant="kucuk" style={{ color: '#FFFFFF' }} testID="kirp-ipucu">
              {algi === 'bekliyor'
                ? t('mobil.soru.kirp.algilaniyor')
                : dortgen
                  ? t('mobil.soru.kirp.algilandi')
                  : algi === 'yok' && algilamaVar
                    ? t('mobil.soru.kirp.algilanamadi')
                    : t('mobil.soru.kirp.ipucu')}
            </Metin>
          )}
          <View className="flex-row gap-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('mobil.soru.kirp.dondur')}
              onPress={() => {
                setDerece((d) => (d + 90) % 360);
                if (dortgen) setDortgen(dortgenDondur(dortgen, 90));
                else setAlan(TUM_ALAN);
              }}
              className="min-h-dokunma flex-row items-center gap-2 rounded-buyuk border px-5"
              style={{ borderColor: '#FFFFFF' }}
              testID="kirp-dondur"
            >
              <Ikon ad="refresh" renk="#FFFFFF" />
              <Metin varyant="etiket" style={{ color: '#FFFFFF' }}>
                {t('mobil.soru.kirp.dondur')}
              </Metin>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('mobil.soru.kirp.sifirla')}
              onPress={() => {
                setDerece(0);
                setAlan(TUM_ALAN);
                if (dortgen) setDortgen(algilanan);
              }}
              className="min-h-dokunma flex-row items-center gap-2 rounded-buyuk border px-5"
              style={{ borderColor: '#FFFFFF' }}
            >
              <Ikon ad="scan" renk="#FFFFFF" />
              <Metin varyant="etiket" style={{ color: '#FFFFFF' }}>
                {t('mobil.soru.kirp.sifirla')}
              </Metin>
            </Pressable>
          </View>
          {algilanan ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                dortgen ? t('mobil.soru.kirp.elleKirp') : t('mobil.soru.kirp.sayfayiAlgila')
              }
              onPress={() => {
                if (dortgen) {
                  elleRef.current = true;
                  setAlan(dortgenSinirKutusu(dortgen));
                  setDortgen(null);
                } else {
                  setDortgen(dortgenDondur(algilanan, derece));
                }
              }}
              className="min-h-dokunma flex-row items-center gap-2 px-5"
              testID="kirp-kip"
            >
              <Metin varyant="etiket" style={{ color: '#FFFFFF' }}>
                {dortgen ? t('mobil.soru.kirp.elleKirp') : t('mobil.soru.kirp.sayfayiAlgila')}
              </Metin>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('mobil.soru.kirp.tamam')}
            accessibilityState={{ disabled: mesgul, busy: mesgul }}
            disabled={mesgul}
            onPress={() => void tamam()}
            className="min-h-12 w-full items-center justify-center rounded-buyuk bg-birincil"
            testID="kirp-tamam"
          >
            {mesgul ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Metin varyant="etiket" className="text-birincilUzeri">
                {t('mobil.soru.kirp.tamam')}
              </Metin>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
