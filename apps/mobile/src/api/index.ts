import { Platform } from 'react-native';

import type { BelirtecDeposu } from '../depo/belirtecDeposu';
import { ortam } from '../ortam';
import type { Adaptorler } from './adaptorler';
import { gercekAdaptorler } from './gercek';
import { mockAdaptorler } from './mock';
import type { MockAbonelikSenaryosu } from './mockAbonelik';
import { ApiHata } from './tipler';

/** Api adresi tanimli degilken (mock da kapaliysa): her cagri `yapilandirma` hatasi verir. */
function baglanmamisAdaptorler(): Adaptorler {
  const hata = () => Promise.reject(new ApiHata('yapilandirma'));
  return {
    auth: {
      otpIste: hata,
      otpDogrula: hata,
      oturumBilgisi: hata,
      kvkkMetinleri: hata,
      kvkkKabulEt: hata,
      oturumVarMi: () => Promise.resolve(false),
      etkinBaglamiAyarla: () => undefined,
      uyelikSec: hata,
      cikis: () => Promise.resolve(),
    },
    veri: { ogretmenBugun: hata, ogrenciBugun: hata },
    ders: {
      saatDilimi: hata,
      dersler: hata,
      gruplar: hata,
      bransler: hata,
      dersOlustur: hata,
      dersTasi: hata,
      dersIptal: hata,
      yoklamaBekleyen: hata,
      yoklamaKatilimcilari: hata,
      yoklamaKaydet: hata,
    },
    finans: {
      paketler: hata,
      ogrenciler: hata,
      ogrenciKarti: hata,
      paketSat: hata,
      tahsilatAl: hata,
    },
    ogrenme: {
      konular: hata,
      odevlerim: hata,
      odevTeslim: hata,
      odevEkleri: hata,
      planEkleri: hata,
      odevler: hata,
      odevVer: hata,
      odevOzeti: hata,
      odevIncele: hata,
      odevSablonlari: hata,
      incelemeBekleyenler: hata,
      planim: hata,
      gorevlerim: hata,
      gorevGerceklesen: hata,
      gorevDevret: hata,
      ogrenciPlani: hata,
      planOlustur: hata,
      gorevEkle: hata,
      gorevGuncelle: hata,
      gorevSil: hata,
      planYayinla: hata,
      denemeKurallari: hata,
      ogrenciDenemeGirisi: hata,
      denemelerim: hata,
      denemeOlustur: hata,
      denemeGuncelle: hata,
      denemeler: hata,
      denemeOnayla: hata,
      denemeReddet: hata,
      denemeGelisim: hata,
    },
    gunlukSoru: {
      kayitOlustur: hata,
      kayitDuzelt: hata,
      kayitSil: hata,
      kayitlarim: hata,
      sonKullanilanlar: hata,
      kaynakKitaplar: hata,
      kaynakKitap: hata,
      analiz: hata,
      hucre: hata,
      haftalikOzet: hata,
      gorevVer: hata,
    },
    degerlendirme: {
      degerlendirmeYaz: hata,
      degerlendirmeDuzenle: hata,
      degerlendirmeGeriCek: hata,
      degerlendirmeler: hata,
      kocluk: hata,
      hatirlatma: hata,
      kaynakOner: hata,
      kaynakOneriGeriCek: hata,
      degerlendirmelerim: hata,
      kaynakOnerilerim: hata,
    },
    kayit: {
      kayitlarim: hata,
      kayit: hata,
      izledim: hata,
      sorunBildir: hata,
      kaynaklar: hata,
      kaynakIzlemeleri: hata,
      kaynakEkle: hata,
      geriBildirimBekleyen: hata,
      geriBildirimlerim: hata,
      geriBildirimVer: hata,
      dersGeriBildirimleri: hata,
    },
    soru: {
      sorularim: hata,
      kota: hata,
      soru: hata,
      soruSor: hata,
      anladim: hata,
      takip: hata,
      bildir: hata,
      gelenSorular: hata,
      gelenSoruSayisi: hata,
      cevapla: hata,
      cevapladiklarim: hata,
      musaitlik: hata,
      musaitlikAyarla: hata,
    },
    motivasyon: {
      benim: hata,
      ogrenciOzeti: hata,
      seri: hata,
      karakterTurleri: hata,
      karakter: hata,
      karakterSec: hata,
      turDegistir: hata,
      adDegistir: hata,
      kozmetikler: hata,
      kusan: hata,
      cikar: hata,
      vitrinYaz: hata,
      odakAcik: hata,
      odakBaslat: hata,
      odakBitir: hata,
      yildizVer: hata,
      yildizVerdiklerim: hata,
      yildizAldiklari: hata,
      duraklatmalar: hata,
      duraklatmaOlustur: hata,
      duraklatmaIptal: hata,
      grupOgrencileri: hata,
    },
    bildirim: {
      cihazKaydet: hata,
      cihazSil: hata,
      kutu: hata,
      okunmamisSayisi: hata,
      okundu: hata,
      tumunuOku: hata,
      arsivle: hata,
      tercihler: hata,
      tercihGuncelle: hata,
      ayarlar: hata,
      ayarGuncelle: hata,
      duyurularim: hata,
      duyuru: hata,
      duyuruOkundu: hata,
      duyuruYonetim: hata,
      duyuruTaslak: hata,
      duyuruGuncelle: hata,
      duyuruYayinla: hata,
      duyuruArsivle: hata,
      duyuruSil: hata,
      duyuruAliciSayisi: hata,
      duyuruEkAdresleri: hata,
      duyuruKademeleri: hata,
    },
    abonelik: { ozet: hata, planlar: hata, platformMesaji: hata },
    medya: { izinAl: hata, yukle: hata, tamam: hata, durum: hata, yerelBilgi: hata },
    hesap: {
      sinifKoduKatil: hata,
      sinifKoduIsteklerim: hata,
      sinifKoduIstegiIptal: hata,
      sinifBekleyenleri: hata,
      katilimIstegiOnayla: hata,
      katilimIstegiReddet: hata,
      katilimKodu: hata,
      katilimKoduYenile: hata,
      davetKabul: hata,
      adGuncelle: hata,
      oturumlar: hata,
      oturumSonlandir: hata,
      oturumlariKapat: hata,
      silmeDurumu: hata,
      silmeKoduGonder: hata,
      silmeTalebiAc: hata,
      silmeTalebiGeriAl: hata,
      verilerimiIndir: hata,
    },
  };
}

/**
 * Adaptor secimi: `EXPO_PUBLIC_API_MOCK=1` -> sahte; `EXPO_PUBLIC_API_URL` doluysa -> gercek api
 * (`@kopru/api-client`); ikisi de yoksa `yapilandirma` hatasi.
 */
export function adaptorleriOlustur(depo: BelirtecDeposu): Adaptorler {
  if (ortam.apiMock) {
    const senaryolar = ortam.mockAbonelik
      ? (ortam.mockAbonelik.split(',') as MockAbonelikSenaryosu[])
      : undefined;
    return mockAdaptorler(depo, undefined, senaryolar);
  }
  if (ortam.apiUrl) {
    return gercekAdaptorler({
      apiUrl: ortam.apiUrl,
      ...(ortam.medyaUrl ? { medyaUrl: ortam.medyaUrl } : {}),
      ...(ortam.motivasyonUrl ? { motivasyonUrl: ortam.motivasyonUrl } : {}),
      ...(ortam.bildirimUrl ? { bildirimUrl: ortam.bildirimUrl } : {}),
      depo,
      kaynak: Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web',
    });
  }
  return baglanmamisAdaptorler();
}
