import {
  DUYURU_BASLIK_EN_FAZLA,
  DUYURU_EK_EN_FAZLA,
  DUYURU_GOVDE_EN_FAZLA,
  type DuyuruEk,
} from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, TextInput, View } from 'react-native';

import type { Duyuru, DuyuruAliciRol, DuyuruOlustur } from '../../api/bildirimTipleri';
import { EkSecici } from '../../ek/EkSecici';
import { useEkSecimi } from '../../ek/useEkSecimi';
import { useTema } from '../../tema/TemaSaglayici';
import { Anahtar } from '../../ui/Anahtar';
import { Cip } from '../../ui/Cip';
import { Dugme } from '../../ui/Dugme';
import { BosDurum, HataDurumu, Yukleniyor } from '../../ui/Durumlar';
import { Ekran } from '../../ui/Ekran';
import { Metin } from '../../ui/Metin';
import { MetinGirdisi } from '../../ui/MetinGirdisi';
import { useAktif } from '../../uygulama/baglam';
import {
  useDuyuru,
  useDuyuruAliciSayisi,
  useDuyuruIslemleri,
  useDuyuruKademeleri,
} from '../../uygulama/duyuru';
import { hataMesaji } from '../../uygulama/hatalar';
import { grupEtiketi, useGruplar } from '../../uygulama/operasyon';
import { CevrimdisiSerit } from '../CevrimdisiSerit';

/** `kurum` secimi: yalniz yonetici ve sahip tum kuruma duyuru yapar. */
const KURUM = 'kurum';
/** Kademe secimi on eki (`kademe:<id>`): yalniz yonetici ve sahip. */
const KADEME_ON_EKI = 'kademe:';

/**
 * Basit duyuru yazma formu: baslik, govde (sayacli), hedef (ogretmen kendi gruplari; yonetici ve
 * sahip grup ya da tum kurum), sabitle, anlik bildirim anahtari. "Taslak kaydet" ya da onayli
 * "Yayinla". `id` verilirse mevcut taslak duzenlenir.
 */
function Form({
  id,
  ilk,
  ilkEkler = [],
}: {
  id?: string;
  ilk?: Duyuru;
  /** Duzenlenen taslagin mevcut ekleri (kaydedilince tam kume yazilir). */
  ilkEkler?: DuyuruEk[];
}) {
  const router = useRouter();
  const { renkler } = useTema();
  const aktif = useAktif();
  const yonetici = aktif?.uyelik.rol === 'yonetici' || aktif?.uyelik.rol === 'sahip';
  const gruplar = useGruplar();
  const islem = useDuyuruIslemleri();

  const [baslik, setBaslik] = useState(ilk?.baslik ?? '');
  const [govde, setGovde] = useState(ilk?.govde ?? '');
  const [hedef, setHedef] = useState<string | null>(
    ilk
      ? ilk.hedef_turu === 'grup'
        ? ilk.hedef_id
        : ilk.hedef_turu === 'kurum'
          ? KURUM
          : `${KADEME_ON_EKI}${ilk.hedef_id}`
      : null,
  );
  const [roller, setRoller] = useState<DuyuruAliciRol[]>(ilk?.hedef_roller ?? ['ogrenci']);
  const [sabit, setSabit] = useState(ilk?.sabit ?? false);
  const [push, setPush] = useState(ilk?.push_gonderildi ?? true);
  // Hata, yazildigi andaki alanlara baglidir: alanlar degisince eskimis sayilir (onay penceresinin
  // arkasinda ya da duzeltilmis alanlarin altinda eski uyari kalmasin).
  const alanAnahtari = JSON.stringify([baslik, govde, hedef, roller]);
  const [hataKaydi, setHataKaydi] = useState<{ mesaj: string; anahtar: string } | null>(null);
  const hata = hataKaydi?.anahtar === alanAnahtari ? hataKaydi.mesaj : null;
  function setHata(mesaj: string | null) {
    setHataKaydi(mesaj === null ? null : { mesaj, anahtar: alanAnahtari });
  }
  const [mevcutEkler, setMevcutEkler] = useState<DuyuruEk[]>(ilkEkler);
  const ekDepo = useEkSecimi('duyuru_eki', mevcutEkler.length, DUYURU_EK_EN_FAZLA);

  const kademeler = useDuyuruKademeleri(yonetici);
  const kademeListesi = kademeler.data ?? [];
  const grupListesi = gruplar.data ?? [];
  const kademeSecili = hedef?.startsWith(KADEME_ON_EKI) === true;
  const hedefEtiketi =
    hedef === KURUM
      ? t('mobil.duyuru.yaz.hedefKurum')
      : kademeSecili
        ? (kademeListesi.find((k) => `${KADEME_ON_EKI}${k.id}` === hedef)?.ad ??
          t('mobil.duyuru.yonetim.hedef.kademe'))
        : (() => {
            const g = grupListesi.find((x) => x.id === hedef);
            return g ? grupEtiketi(g) : '';
          })();
  const rolSecimiAcik = yonetici && (hedef === KURUM || kademeSecili);
  const hedefRolleri: DuyuruAliciRol[] = rolSecimiAcik ? roller : ['ogrenci'];
  const aliciSorgusu = useDuyuruAliciSayisi(
    hedef === null || roller.length === 0
      ? null
      : {
          hedef_turu: hedef === KURUM ? 'kurum' : kademeSecili ? 'kademe' : 'grup',
          ...(hedef === KURUM
            ? {}
            : { hedef_id: kademeSecili ? hedef.slice(KADEME_ON_EKI.length) : hedef }),
          hedef_roller: hedefRolleri,
        },
  );
  const aliciSayisi = aliciSorgusu.data?.alici_sayisi ?? null;
  const modulKapali = aliciSorgusu.data?.modul_acik === false;
  const kayitta = islem.taslak.isPending || islem.guncelle.isPending || islem.yayinla.isPending;
  const ekBekliyor = ekDepo.yukleniyor;
  const gecerli =
    baslik.trim() !== '' && govde.trim() !== '' && hedef !== null && roller.length > 0;

  function govdeOlustur(): DuyuruOlustur | null {
    if (hedef === null) return null;
    // Duzenlemede tam kume yazilir (kaldirilan ek de gider); yeni taslakta yalniz ek varsa.
    const ekler = [
      ...mevcutEkler.map((e) => ({ medya_dosya_id: e.medya_dosya_id, ad: e.ad })),
      ...ekDepo.secimler.flatMap((s) =>
        s.dosyaId ? [{ medya_dosya_id: s.dosyaId, ad: s.ad.slice(0, 200) }] : [],
      ),
    ];
    return {
      baslik: baslik.trim(),
      govde: govde.trim(),
      hedef_turu: hedef === KURUM ? 'kurum' : kademeSecili ? 'kademe' : 'grup',
      ...(hedef === KURUM
        ? {}
        : { hedef_id: kademeSecili ? hedef.slice(KADEME_ON_EKI.length) : hedef }),
      hedef_roller: hedefRolleri,
      sabit,
      push_gonderildi: push,
      ...(id || ekler.length > 0 ? { ekler } : {}),
    };
  }

  /** Taslagi olusturur ya da gunceller; sonucun kimligini dondurur. */
  async function taslagiKaydet(): Promise<string | null> {
    const g = govdeOlustur();
    if (!g || !gecerli) {
      setHata(t('mobil.duyuru.yaz.eksik'));
      return null;
    }
    if (ekDepo.yukleniyor || ekDepo.hataVar) {
      setHata(
        ekDepo.hataVar ? t('mobil.ekSecici.yuklemeHatasi') : t('mobil.ekSecici.yuklemeBekle'),
      );
      return null;
    }
    setHata(null);
    try {
      if (id) {
        const d = await islem.guncelle.mutateAsync({ id, g });
        ekDepo.temizle();
        return d.id;
      }
      const d = await islem.taslak.mutateAsync(g);
      ekDepo.temizle();
      return d.id;
    } catch (e) {
      setHata(hataMesaji(e));
      return null;
    }
  }

  async function kaydet() {
    const kimlik = await taslagiKaydet();
    if (kimlik) router.replace({ pathname: '/duyuru/[id]', params: { id: kimlik } });
  }

  function yayinla() {
    if (!gecerli) {
      setHata(t('mobil.duyuru.yaz.eksik'));
      return;
    }
    if (modulKapali) {
      setHata(t('mobil.duyuru.yaz.modulKapali'));
      return;
    }
    Alert.alert(
      t('mobil.duyuru.yaz.onayBaslik'),
      t('mobil.duyuru.yaz.onay', { baslik: baslik.trim(), hedef: hedefEtiketi }) +
        (aliciSayisi !== null ? ` ${t('mobil.duyuru.yaz.onayAlici', { n: aliciSayisi })}` : '') +
        (push ? t('mobil.duyuru.yaz.onayPush') : ''),
      [
        { text: t('ortak.iptal'), style: 'cancel' },
        {
          text: t('mobil.duyuru.yaz.yayinla'),
          onPress: () => {
            void (async () => {
              const kimlik = await taslagiKaydet();
              if (!kimlik) return;
              try {
                await islem.yayinla.mutateAsync(kimlik);
              } catch (e) {
                // Taslak kaydedildi; yayin olmadi. Kullanici detaydan yeniden deneyebilir.
                setHata(hataMesaji(e));
                return;
              }
              router.replace({ pathname: '/duyuru/[id]', params: { id: kimlik } });
            })();
          },
        },
      ],
    );
  }

  function rolDegistir(r: DuyuruAliciRol) {
    setRoller((o) => {
      const var_ = o.includes(r);
      if (var_ && o.length === 1) return o;
      return var_ ? o.filter((x) => x !== r) : [...o, r];
    });
  }

  return (
    <Ekran klavye ust={<CevrimdisiSerit />} kenarlar={['left', 'right', 'bottom']}>
      <>
        <MetinGirdisi
          etiket={t('mobil.duyuru.yaz.baslikAlani')}
          value={baslik}
          onChangeText={setBaslik}
          maxLength={DUYURU_BASLIK_EN_FAZLA}
          testID="duyuru-baslik"
        />
        <View className="gap-2">
          <Metin varyant="etiket">{t('mobil.duyuru.yaz.govdeAlani')}</Metin>
          <TextInput
            value={govde}
            onChangeText={setGovde}
            multiline
            maxLength={DUYURU_GOVDE_EN_FAZLA}
            textAlignVertical="top"
            accessibilityLabel={t('mobil.duyuru.yaz.govdeAlani')}
            accessibilityHint={t('mobil.duyuru.yaz.govdeIpucu')}
            placeholderTextColor={renkler.metinIkincil}
            maxFontSizeMultiplier={1.5}
            testID="duyuru-govde-girdi"
            className="min-h-40 rounded-orta border border-kenar bg-yuzey p-4 font-govde text-md text-metin"
            style={{ color: renkler.metin }}
          />
          <View className="flex-row justify-between gap-2">
            <Metin varyant="kucuk" className="flex-1">
              {t('mobil.duyuru.yaz.govdeIpucu')}
            </Metin>
            <Metin varyant="kucuk" accessibilityLiveRegion="polite" testID="duyuru-sayac">
              {t('mobil.duyuru.yaz.sayac', { n: govde.length, max: DUYURU_GOVDE_EN_FAZLA })}
            </Metin>
          </View>
        </View>

        <View className="gap-2">
          <Metin varyant="etiket">{t('mobil.duyuru.yaz.hedef')}</Metin>
          {gruplar.isPending ? <Yukleniyor /> : null}
          {!yonetici && gruplar.data && grupListesi.length === 0 ? (
            <BosDurum ikon="chatbubbles-outline" mesaj={t('mobil.duyuru.yaz.hedefYok')} />
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            {yonetici ? (
              <Cip
                etiket={t('mobil.duyuru.yaz.hedefKurum')}
                secili={hedef === KURUM}
                testID="duyuru-hedef-kurum"
                onPress={() => {
                  setHedef(KURUM);
                }}
              />
            ) : null}
            {kademeListesi.map((k) => (
              <Cip
                key={k.id}
                etiket={k.ad}
                secili={hedef === `${KADEME_ON_EKI}${k.id}`}
                testID={`duyuru-hedef-kademe-${k.id}`}
                onPress={() => {
                  setHedef(`${KADEME_ON_EKI}${k.id}`);
                }}
              />
            ))}
            {grupListesi.map((g) => (
              <Cip
                key={g.id}
                etiket={grupEtiketi(g)}
                secili={hedef === g.id}
                testID={`duyuru-hedef-${g.id}`}
                onPress={() => {
                  setHedef(g.id);
                }}
              />
            ))}
          </View>
        </View>

        {rolSecimiAcik ? (
          <View className="gap-2">
            <Metin varyant="etiket">{t('mobil.duyuru.yaz.roller')}</Metin>
            <View className="flex-row flex-wrap gap-2">
              {(['ogrenci', 'ogretmen'] as const).map((r) => (
                <Cip
                  key={r}
                  etiket={t(`mobil.duyuru.rol.${r}`)}
                  secili={roller.includes(r)}
                  onPress={() => {
                    rolDegistir(r);
                  }}
                />
              ))}
            </View>
          </View>
        ) : null}

        {hedef !== null ? (
          <Metin
            varyant="ikincil"
            className={modulKapali ? 'text-hata' : undefined}
            accessibilityLiveRegion="polite"
            testID="duyuru-alici-sayisi"
          >
            {modulKapali
              ? t('mobil.duyuru.yaz.modulKapali')
              : aliciSorgusu.isError
                ? t('mobil.duyuru.yaz.aliciSayisiAlinamadi')
                : aliciSayisi === null
                  ? t('mobil.duyuru.yaz.aliciSayisiHesaplaniyor')
                  : t('mobil.duyuru.yaz.aliciSayisi', { n: aliciSayisi })}
          </Metin>
        ) : null}

        <View className="gap-2" testID="duyuru-ek-alani">
          <Metin varyant="etiket" accessibilityRole="header">
            {t('duyurular.form.ekBaslik')}
          </Metin>
          <Metin varyant="kucuk">
            {t('duyurular.form.ekAciklama', { en: DUYURU_EK_EN_FAZLA })}
          </Metin>
          {mevcutEkler.map((e) => (
            <View
              key={e.medya_dosya_id}
              className="flex-row items-center justify-between gap-2 rounded-orta border border-kenar bg-yuzey p-3"
              testID="duyuru-mevcut-ek"
            >
              <Metin varyant="etiket" className="flex-1" numberOfLines={1}>
                {e.ad}
              </Metin>
              <Dugme
                varyant="hayalet"
                etiket={t('ogrenme.ek.kaldir')}
                accessibilityLabel={t('duyurular.ekKaldirEtiket', { ad: e.ad })}
                onPress={() => {
                  setMevcutEkler((o) => o.filter((x) => x.medya_dosya_id !== e.medya_dosya_id));
                }}
              />
            </View>
          ))}
          <EkSecici depo={ekDepo} disabled={kayitta} />
        </View>

        <Anahtar
          etiket={t('mobil.duyuru.yaz.sabitle')}
          aciklama={t('mobil.duyuru.yaz.sabitleAciklama')}
          deger={sabit}
          onDegis={setSabit}
        />
        <Anahtar
          etiket={t('mobil.duyuru.yaz.pushGonder')}
          aciklama={t('mobil.duyuru.yaz.pushAciklama')}
          deger={push}
          onDegis={setPush}
        />

        {hata ? (
          <Metin varyant="ikincil" className="text-hata" accessibilityLiveRegion="polite">
            {hata}
          </Metin>
        ) : null}
        <View className="gap-2">
          <Dugme
            etiket={t('mobil.duyuru.yaz.yayinla')}
            testID="duyuru-yayinla-dugme"
            disabled={kayitta || ekBekliyor}
            yukleniyor={islem.yayinla.isPending}
            onPress={yayinla}
          />
          <Dugme
            varyant="ikincil"
            etiket={t('mobil.duyuru.yaz.taslakKaydet')}
            testID="duyuru-taslak-dugme"
            disabled={kayitta || ekBekliyor}
            yukleniyor={islem.taslak.isPending || islem.guncelle.isPending}
            onPress={() => {
              void kaydet();
            }}
          />
        </View>
      </>
    </Ekran>
  );
}

/** Yeni duyuru ya da mevcut taslagin duzenlenmesi; taslak yuklenince form onunla baslar. */
export function DuyuruYaz({ id }: { id?: string }) {
  const duzenlenen = useDuyuru(id ?? '');
  if (!id) return <Form />;
  return (
    <Ekran ust={<CevrimdisiSerit />} kenarlar={['left', 'right', 'bottom']}>
      {duzenlenen.isPending ? <Yukleniyor /> : null}
      {duzenlenen.isError ? (
        <HataDurumu
          mesaj={hataMesaji(duzenlenen.error)}
          tekrar={() => {
            void duzenlenen.refetch();
          }}
        />
      ) : null}
      {duzenlenen.data?.yonetim ? (
        <Form id={id} ilk={duzenlenen.data.yonetim} ilkEkler={duzenlenen.data.ekler} />
      ) : null}
    </Ekran>
  );
}
