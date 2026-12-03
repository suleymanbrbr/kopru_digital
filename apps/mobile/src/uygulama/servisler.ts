import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import {
  abonelikUyariYoneticisi,
  hatalariGozle,
  type AbonelikUyariYoneticisi,
} from '../abonelik/uyari';
import { adaptorleriOlustur } from '../api';
import type { Adaptorler } from '../api/adaptorler';
import { cevrimiciKorumaliBildirim } from '../api/cevrimiciBildirim';
import { cevrimiciKorumaliDegerlendirme } from '../api/cevrimiciDegerlendirme';
import { cevrimiciKorumaliGunlukSoru } from '../api/cevrimiciGunlukSoru';
import { cevrimiciKorumaliKayit } from '../api/cevrimiciKayit';
import { cevrimiciKorumaliMotivasyon } from '../api/cevrimiciMotivasyon';
import { cevrimiciKorumaliOgrenme } from '../api/cevrimiciOgrenme';
import { cevrimiciKorumaliOperasyon } from '../api/cevrimiciOperasyon';
import { mockAbonelikKontrolu } from '../api/mock';
import { apiHatasiMi } from '../api/tipler';
import { expoPushPlatformu } from '../bildirim/platform';
import { bildirimYoneticisiOlustur, type BildirimYoneticisi } from '../bildirim/yonetici';
import { davetYoneticisiOlustur, type DavetYoneticisi } from '../davet/yonetici';
import { guvenliBelirtecDeposu } from '../depo/belirtecDeposu';
import { guvenliDavetDeposu } from '../depo/davetDeposu';
import { kv, webDeposuOlarak, type KvDepo } from '../depo/kv';
import { cevrimiciKorumali } from '../hesap/cevrimici';
import { yeniIstekId } from '../lib/kimlik';
import { uygulamaMagazasi, type MagazaSaglayici } from '../magaza';
import { OdakYoneticisi } from '../motivasyon/odak';
import { XpYoneticisi } from '../motivasyon/xpYonetici';
import { modulAcikMi } from '../nav/yapilandirma';
import { netInfoGozlemcisi } from '../offline/ag';
import { GeriBildirimDeposu, geriBildirimIsleyicisiKaydet } from '../offline/geriBildirim';
import { OfflineKuyruk, YOKLAMA_KUYRUGU } from '../offline/kuyruk';
import { gerceklesenKuyrugaAl, planIsleyicisiKaydet } from '../offline/plan';
import { yoklamaIsleyicisiKaydet } from '../offline/yoklama';
import { ortam } from '../ortam';
import { anlikDeposu } from '../oturum/anlik';
import { oturumYoneticisiOlustur, type OturumYoneticisi } from '../oturum/yonetici';
import { GonderimYoneticisi } from '../yukleme/gonderim';
import { YuklemeKuyrugu } from '../yukleme/kuyruk';
import { kaliciYap, yerelSil } from '../yukleme/yerelDosya';

const SAAT = 60 * 60 * 1000;
/** Cache sema degisince artirilir; eski kalici cache atilir. */
const CACHE_SURUMU = '1';

export interface Servisler {
  adaptorler: Adaptorler;
  oturum: OturumYoneticisi;
  davet: DavetYoneticisi;
  queryClient: QueryClient;
  persister: ReturnType<typeof createAsyncStoragePersister>;
  cacheBuster: string;
  kuyruk: OfflineKuyruk;
  /** Yerel tercih deposu (ornegin son kullanilan konular). */
  yerelDepo: KvDepo;
  agGozlemcisi: ReturnType<typeof netInfoGozlemcisi>;
  /** Verilen geri bildirimlerin yerel kaydi (kartin "degistir" durumu icin). */
  geriBildirimDeposu: GeriBildirimDeposu;
  /** Kalici dosya yukleme kuyrugu (soru/cevap fotograf ve ses ekleri). */
  yukleme: YuklemeKuyrugu;
  /** Soru, cevap ve takip gonderimleri ("Gonderiliyor..." / "Gonderildi"). */
  gonderim: GonderimYoneticisi;
  /** Eylem sonrasi "+N XP", seviye atlama ve evrim geri bildirimi (ogrenci). */
  xp: XpYoneticisi;
  /** Odak oturumu: sureyi baslangic zamanindan hesaplar, sunucu ve cevrimdisi kuyrukla esler. */
  odak: OdakYoneticisi;
  /** Push izni, cihaz kaydi, bildirime dokunma ve uygulama ici afis. */
  bildirim: BildirimYoneticisi;
  /** 402/403 abonelik hatalarindan turetilen uyari durumu (limit, salt okunur, askida). */
  abonelikUyari: AbonelikUyariYoneticisi;
  /** Mağaza satin alma saglayicisi (RevenueCat ya da sahte). */
  magaza: MagazaSaglayici;
}

/** Uygulama omru boyunca tek kez kurulan servisler. */
export function servisleriKur(): Servisler {
  const agGozlemcisi = netInfoGozlemcisi();
  const ham = adaptorleriOlustur(guvenliBelirtecDeposu());
  // Sinif kodu / davet / oturum islemleri kuyruga girmez: cevrimdisiyken acik hata verir.
  const operasyon = cevrimiciKorumaliOperasyon(ham.ders, ham.finans, () =>
    agGozlemcisi.cevrimiciMi(),
  );
  const abonelikUyari = abonelikUyariYoneticisi();
  const birlesik: Adaptorler = {
    ...ham,
    hesap: cevrimiciKorumali(ham.hesap, () => agGozlemcisi.cevrimiciMi()),
    ders: operasyon.ders,
    finans: operasyon.finans,
    ogrenme: cevrimiciKorumaliOgrenme(ham.ogrenme, () => agGozlemcisi.cevrimiciMi()),
    gunlukSoru: cevrimiciKorumaliGunlukSoru(ham.gunlukSoru, () => agGozlemcisi.cevrimiciMi()),
    degerlendirme: cevrimiciKorumaliDegerlendirme(ham.degerlendirme, () =>
      agGozlemcisi.cevrimiciMi(),
    ),
    kayit: cevrimiciKorumaliKayit(ham.kayit, () => agGozlemcisi.cevrimiciMi()),
    motivasyon: cevrimiciKorumaliMotivasyon(ham.motivasyon, () => agGozlemcisi.cevrimiciMi()),
    bildirim: cevrimiciKorumaliBildirim(ham.bildirim, () => agGozlemcisi.cevrimiciMi()),
  };
  // Her adaptor hatasi (kuyruktan gelenler dahil) abonelik uyari durumunu besler.
  const adaptorler = hatalariGozle(birlesik, (e) => {
    abonelikUyari.hataIsle(e);
  });
  const magaza = uygulamaMagazasi(
    () => adaptorler.abonelik.planlar(),
    ortam.apiMock
      ? {
          satinAlindi: (teklif) => {
            mockAbonelikKontrolu(ham).satinAlindi(
              teklif.planKodu,
              Platform.OS === 'android' ? 'google' : 'apple',
            );
          },
        }
      : {},
  );
  const geriBildirimDeposu = new GeriBildirimDeposu(kv());

  const oturumRef: { current: OturumYoneticisi | null } = { current: null };
  const hataIsle = (e: unknown) => oturumRef.current?.hataIsle(e);
  const davetRef: { current: DavetYoneticisi | null } = { current: null };
  const yuklemeRef: { current: YuklemeKuyrugu | null } = { current: null };
  const gonderimRef: { current: GonderimYoneticisi | null } = { current: null };
  const xpRef: { current: XpYoneticisi | null } = { current: null };
  const odakRef: { current: OdakYoneticisi | null } = { current: null };
  const bildirimRef: { current: BildirimYoneticisi | null } = { current: null };

  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: hataIsle }),
    mutationCache: new MutationCache({ onError: hataIsle }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 24 * SAAT, // persister maxAge'den kisa olmamali
        networkMode: 'offlineFirst',
        retry: (sayi, e) => sayi < 2 && (!apiHatasiMi(e) || e.yenidenDenenebilir),
      },
    },
  });

  const oturum = oturumYoneticisiOlustur({
    adaptorler,
    anlik: anlikDeposu(kv),
    cikisOncesi: () => bildirimRef.current?.cikis() ?? Promise.resolve(),
    temizle: () => {
      queryClient.clear();
      abonelikUyari.sifirla();
      void magaza.logOut().catch(() => undefined);
      xpRef.current?.sifirla();
      odakRef.current?.sifirla();
    },
    // Paylasilan cihazda baska biri giris yapinca onceki kullanicinin daveti kabul edilmesin.
    kullaniciCikisi: () => {
      void davetRef.current?.unut();
      // Yerel "verdim" kaydi uyelik kapsamlidir (kurum degisiminde karismaz); yalniz cikista silinir.
      geriBildirimDeposu.temizle();
      void yuklemeRef.current?.temizle();
      gonderimRef.current?.hepsiniSil();
    },
  });
  oturumRef.current = oturum;

  const bildirim = bildirimYoneticisiOlustur({
    platform: expoPushPlatformu(),
    bildirim: () => adaptorler.bildirim,
    oturum,
    depo: kv(),
    yeniId: yeniIstekId,
    ...(Constants.expoConfig?.version ? { uygulamaSurumu: Constants.expoConfig.version } : {}),
    sahteBelirtec: ortam.pushSahte,
    degisti: () => {
      void queryClient.invalidateQueries({ queryKey: ['bildirim'] });
    },
  });
  bildirimRef.current = bildirim;

  const davet = davetYoneticisiOlustur({
    depo: guvenliDavetDeposu(),
    hesap: adaptorler.hesap,
    oturum,
  });
  davetRef.current = davet;

  const kuyruk = new OfflineKuyruk({
    depo: kv(),
    yeniId: yeniIstekId,
    kapsam: () => {
      const d = oturum.depo.al();
      return d.asama === 'giris' ? (d.aktif?.uyelik.uyelikId ?? null) : null;
    },
    cevrimiciMi: () => agGozlemcisi.cevrimiciMi(),
    // Baglanti gelince en gec 1 dakikada eslesme: geri cekilme 1 dakikayi asmaz.
    gecikme: YOKLAMA_KUYRUGU.gecikme,
    enFazlaDeneme: YOKLAMA_KUYRUGU.enFazlaDeneme,
  });
  yoklamaIsleyicisiKaydet(
    kuyruk,
    () => adaptorler.ders,
    () => {
      void queryClient.invalidateQueries({ queryKey: ['yoklama-bekleyen'] });
      void queryClient.invalidateQueries({ queryKey: ['dersler'] });
      void queryClient.invalidateQueries({ queryKey: ['finans'] });
    },
  );

  const xp = new XpYoneticisi({
    getir: () => adaptorler.motivasyon.benim(),
    etkin: () => {
      const d = oturum.depo.al();
      return (
        d.asama === 'giris' &&
        d.aktif?.uyelik.rol === 'ogrenci' &&
        modulAcikMi(d.aktif.moduller, 'oyunlastirma')
      );
    },
    kaydet: (d) => {
      const uyelikId = oturum.depo.al();
      if (uyelikId.asama !== 'giris' || !uyelikId.aktif) return;
      queryClient.setQueryData(['motivasyon', uyelikId.aktif.uyelik.uyelikId, 'benim'], d);
      void queryClient.invalidateQueries({
        queryKey: ['motivasyon', uyelikId.aktif.uyelik.uyelikId, 'seri'],
      });
    },
  });
  xpRef.current = xp;

  planIsleyicisiKaydet(
    kuyruk,
    () => adaptorler.ogrenme,
    () => {
      void queryClient.invalidateQueries({ queryKey: ['plan'] });
      void xp.eylemTamam();
    },
  );

  const odak = new OdakYoneticisi({
    depo: kv(),
    kuyruk,
    motivasyon: () => adaptorler.motivasyon,
    kapsam: () => {
      const d = oturum.depo.al();
      return d.asama === 'giris' ? (d.aktif?.uyelik.uyelikId ?? null) : null;
    },
    yeniId: yeniIstekId,
    cevrimiciMi: () => agGozlemcisi.cevrimiciMi(),
    cihaz: Platform.OS,
    sunucu: () => {
      const d = oturum.depo.al();
      return d.asama === 'giris' && !!d.aktif && modulAcikMi(d.aktif.moduller, 'oyunlastirma');
    },
    bitti: (yuk, sonuc) => {
      // Sure plan gorevine "gerceklesen" olarak yazilir (mevcut dakika + bu oturum), ayni is hatti.
      if (yuk.planGorevi && sonuc.planYazildi) {
        gerceklesenKuyrugaAl(
          kuyruk,
          {
            gorevId: yuk.planGorevi.id,
            gorevBaslik: yuk.planGorevi.baslik,
            gun: yuk.planGorevi.gun,
            miktar: yuk.planGorevi.mevcutDk + Math.round(sonuc.gerceklesenSn / 60),
          },
          `odak-plan-${yuk.istemciId}`,
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['motivasyon'] });
      void xp.eylemTamam();
    },
  });
  odakRef.current = odak;

  geriBildirimIsleyicisiKaydet(kuyruk, () => adaptorler.kayit, {
    basarili: (yuk) => {
      // Sunucu kaydi yenilenince iyimser yerel kopya silinir (kart arada eski haline donmesin).
      void queryClient.invalidateQueries({ queryKey: ['geri-bildirim'] }).then(() => {
        const kapsam = oturum.depo.al();
        if (kapsam.asama === 'giris' && kapsam.aktif) {
          geriBildirimDeposu.kaldir(kapsam.aktif.uyelik.uyelikId, yuk.dersId);
        }
      });
      void xp.eylemTamam();
    },
    reddedildi: (yuk) => {
      const kapsam = oturum.depo.al();
      if (kapsam.asama === 'giris' && kapsam.aktif) {
        geriBildirimDeposu.kaldir(kapsam.aktif.uyelik.uyelikId, yuk.dersId);
      }
    },
  });

  const yukleme = new YuklemeKuyrugu({
    depo: kv(),
    yeniId: yeniIstekId,
    kapsam: () => {
      const d = oturum.depo.al();
      return d.asama === 'giris' ? (d.aktif?.uyelik.uyelikId ?? null) : null;
    },
    medya: () => adaptorler.medya,
    yerel: { kalici: kaliciYap, sil: yerelSil },
    cevrimiciMi: () => agGozlemcisi.cevrimiciMi(),
  });
  yuklemeRef.current = yukleme;
  const gonderim = new GonderimYoneticisi({
    depo: kv(),
    yeniId: yeniIstekId,
    kapsam: () => {
      const d = oturum.depo.al();
      return d.asama === 'giris' ? (d.aktif?.uyelik.uyelikId ?? null) : null;
    },
    yukleme,
    kuyruk,
    soru: () => adaptorler.soru,
    gunlukSoru: () => adaptorler.gunlukSoru,
    gonderildi: (g) => {
      if (g.tur === 'gunluk_soru') {
        void queryClient.invalidateQueries({ queryKey: ['gunluk'] });
        // Plan gorevine bagli kayit gorevin gerceklesenini de degistirir.
        void queryClient.invalidateQueries({ queryKey: ['plan'] });
        // Onerilen kaynak kullanildiysa "Basladi" durumu degisir.
        void queryClient.invalidateQueries({ queryKey: ['degerlendirme'] });
      } else {
        void queryClient.invalidateQueries({ queryKey: ['soru'] });
      }
      void xp.eylemTamam();
    },
  });
  gonderimRef.current = gonderim;

  return {
    adaptorler,
    oturum,
    davet,
    queryClient,
    persister: createAsyncStoragePersister({
      storage: webDeposuOlarak(kv()),
      key: 'kopru.sorgu-cache',
      throttleTime: 1000,
    }),
    cacheBuster: `${Constants.expoConfig?.version ?? '0'}-${CACHE_SURUMU}`,
    kuyruk,
    yerelDepo: kv(),
    agGozlemcisi,
    geriBildirimDeposu,
    yukleme,
    gonderim,
    xp,
    odak,
    bildirim,
    abonelikUyari,
    magaza,
  };
}
