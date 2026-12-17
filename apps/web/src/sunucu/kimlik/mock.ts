import { MODUL_KODLARI, type ModulKodu } from '@kopru/contracts';

import { mockYeniKurumBul, YENI_KURUM_KIMLIGI } from '../yeni-kurum-mock';
import { KimlikHatasi, type KimlikAdaptoru, type OturumSecimi, type OturumSonucu } from './arayuz';

import type { KurumBaglami, Oturum, RizaMetni, Uyelik } from '@/oturum/tipler';

/** Deneme ortaminda her telefon icin gecerli olan kod. */
export const MOCK_KOD = '123456';
export const MOCK_RIZA_SURUMU = '2026-11';

/** Faz 1'de web'in sundugu moduller; kodlar `@kopru/contracts` MODUL_KODLARI'ndandir. */
const tumModuller: ModulKodu[] = [...MODUL_KODLARI];

/** Deneme kurumlari: her biri farkli rol, vurgu rengi ve modul kumesi gosterir. */
const kurumlar: Record<string, { uyelik: Uyelik; moduller: ModulKodu[] }> = {
  'kurum-ege': {
    uyelik: {
      id: 'uyelik-ege-ogretmen',
      kurumId: 'kurum-ege',
      kurumAd: 'Ege Işık Dershanesi',
      rol: 'ogretmen',
      vurguRengi: null,
    },
    moduller: tumModuller,
  },
  'kurum-mavi': {
    uyelik: {
      id: 'uyelik-mavi-yonetici',
      kurumId: 'kurum-mavi',
      kurumAd: 'Mavi Kule Kurs Merkezi',
      rol: 'yonetici',
      vurguRengi: '#0E9F8E',
    },
    moduller: tumModuller.filter((m) => m !== 'finans' && m !== 'deneme' && m !== 'oyunlastirma'),
  },
  'kurum-atlas': {
    uyelik: {
      id: 'uyelik-atlas-ogrenci',
      kurumId: 'kurum-atlas',
      kurumAd: 'Atlas Etüt Merkezi',
      rol: 'ogrenci',
      vurguRengi: null,
    },
    moduller: tumModuller.filter((m) => m !== 'finans'),
  },
  'kurum-kuzey': {
    uyelik: {
      id: 'uyelik-kuzey-sahip',
      kurumId: 'kurum-kuzey',
      kurumAd: 'Kuzey Yıldızı Akademi',
      rol: 'sahip',
      vurguRengi: '#7C5CE0',
    },
    moduller: tumModuller,
  },
};

const uyelikler = Object.values(kurumlar).map((k) => k.uyelik);

/**
 * `+905559` ile baslayan telefonlar kurumsuz yeni kullanicidir (onboarding denemesi): hicbir kurumda
 * uyelikleri yoktur, kurumu kendileri olusturur. Diger telefonlar dort deneme kurumunu gorur.
 */
const YENI_KULLANICI_ONEKI = '+905559';
const EPOSTA_ONEKI = 'eposta:';
/** E-posta girisinde `yeni` ile baslayan adresler (yeni@ornek.com) kurumsuz yeni kullanicidir. */
const yeniKullaniciMi = (telefon: string | null) =>
  telefon?.startsWith(YENI_KULLANICI_ONEKI) === true ||
  telefon?.startsWith(`${EPOSTA_ONEKI}yeni`) === true;

/**
 * Yeni mock kullanicinin profil adi (Ö3): `PATCH /ben` sonrasi bellekte tutulur ki oturum yenilense de ad
 * adimi yeniden cikmasin. Anahtar giris telefonudur; yalniz mock modunda kullanilir.
 */
const profilAdlari = new Map<string, string>();

/** `PATCH /ben` ile kaydedilen adi, oturum belirtecinin telefonuna baglar (belirtec gecersizse yok sayilir). */
export function mockProfilAdiKaydet(oturumBelirteci: string, ad: string): void {
  try {
    const telefon = belirtecOku(oturumBelirteci).t;
    if (telefon && yeniKullaniciMi(telefon)) profilAdlari.set(telefon, ad);
  } catch {
    // gecersiz belirtec: yok say
  }
}

const kullanici = { id: 'kullanici-demo', ad: 'Elif Yılmaz', telefon: '+905321234567' };

/** Mock oturum belirteci: opak gorunur ama imzasizdir; yalnizca deneme ortami icindir. */
interface BelirtecIcerigi {
  /** Kabul edilen riza surumu. */
  r: string | null;
  /** Etkin uyelik kimligi. */
  a: string | null;
  /** Giris telefonu (yeni kullanici ayrimi icin). */
  t: string | null;
  /** Bu oturumda olusturulan kurumlarin uyelikleri (mock kurum olusturma). */
  x: Uyelik[];
}

function belirtecYaz(icerik: BelirtecIcerigi): string {
  return `mock.${Buffer.from(JSON.stringify(icerik)).toString('base64url')}`;
}

function belirtecOku(belirtec: string): BelirtecIcerigi {
  if (!belirtec.startsWith('mock.')) throw new KimlikHatasi(401, 'yetkisiz', 'Oturum geçersiz.');
  try {
    const cozulen = JSON.parse(
      Buffer.from(belirtec.slice(5), 'base64url').toString('utf8'),
    ) as Partial<BelirtecIcerigi>;
    return {
      r: cozulen.r ?? null,
      a: cozulen.a ?? null,
      t: cozulen.t ?? null,
      x: Array.isArray(cozulen.x) ? cozulen.x : [],
    };
  } catch {
    throw new KimlikHatasi(401, 'yetkisiz', 'Oturum geçersiz.');
  }
}

const rizaMetni: RizaMetni = {
  surum: MOCK_RIZA_SURUMU,
  baslik: 'Kişisel verilerin işlenmesine ilişkin aydınlatma metni',
  metinIdleri: ['mock-riza-1'],
  bolumler: [
    {
      baslik: 'Veri sorumlusu',
      metin:
        'Bu uygulamayı kullandığın kurum, 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında veri sorumlusudur. Köprü, kurumun talimatıyla veri işleyen olarak hizmet verir.',
    },
    {
      baslik: 'İşlenen kişisel veriler',
      metin:
        'Ad soyad, telefon numarası, kurum içindeki rolün, derslere katılım ve yoklama bilgilerin, ödev ve deneme sonuçların, kurumla yaptığın ödeme kayıtların ve uygulama kullanım bilgilerin işlenir.',
    },
    {
      baslik: 'İşleme amaçları',
      metin:
        'Verilerin; ders programının yürütülmesi, öğrenme sürecinin takibi, kurumla iletişim, ödeme ve muhasebe işlemleri ile yasal yükümlülüklerin yerine getirilmesi amacıyla işlenir.',
    },
    {
      baslik: 'Aktarım',
      metin:
        'Verilerin yalnızca kurumun yetkili personeline, hizmet aldığımız altyapı sağlayıcılarına ve yasal olarak yetkili kamu kurumlarına, gereken en dar kapsamda aktarılır.',
    },
    {
      baslik: 'Saklama süresi',
      metin:
        'Verilerin, ilişkin olduğu amaç için gerekli süre boyunca ve yasal saklama sürelerince tutulur; süre dolunca silinir ya da anonim hale getirilir.',
    },
    {
      baslik: 'Hakların',
      metin:
        'Kanunun 11. maddesi uyarınca verilerinin işlenip işlenmediğini öğrenme, düzeltilmesini ve silinmesini isteme haklarına sahipsin. Başvurularını kurumunun yetkili kişisine iletebilirsin.',
    },
  ],
};

/** Belirtecin gorebildigi uyelikler: temel deneme kurumlari (yeni kullanicida yok) + olusturulanlar. */
const gorunenUyelikler = (icerik: BelirtecIcerigi): Uyelik[] => [
  ...(yeniKullaniciMi(icerik.t) ? [] : uyelikler),
  ...icerik.x,
];

const epostaIleGirdi = (t: string | null) => t?.startsWith(EPOSTA_ONEKI) === true;

function oturumKur(icerik: BelirtecIcerigi): Oturum {
  return {
    erisimBelirteci: `mock-erisim.${Math.random().toString(36).slice(2, 10)}`,
    bitisAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    kullanici: epostaIleGirdi(icerik.t)
      ? {
          ...kullanici,
          ad: yeniKullaniciMi(icerik.t) ? (profilAdlari.get(icerik.t ?? '') ?? '') : kullanici.ad,
          telefon: '',
          eposta: (icerik.t ?? '').slice(EPOSTA_ONEKI.length),
        }
      : yeniKullaniciMi(icerik.t)
        ? { ...kullanici, ad: profilAdlari.get(icerik.t ?? '') ?? '', telefon: icerik.t ?? '' }
        : kullanici,
    uyelikler: gorunenUyelikler(icerik),
    aktifUyelikId: icerik.a,
    rizaGerekli: icerik.r !== MOCK_RIZA_SURUMU,
    kurumAcmaAcik: true,
  };
}

/** Esenkron hata semantigi: senkron firlatmalar reddedilmis Promise'a donusur. */
function dene<T>(is: () => T): Promise<T> {
  return new Promise((coz, reddet) => {
    try {
      coz(is());
    } catch (hata) {
      reddet(hata instanceof Error ? hata : new Error(String(hata)));
    }
  });
}

export function mockKimlik(): KimlikAdaptoru {
  return {
    kodIste(telefon) {
      if (!/^\+905\d{9}$/.test(telefon)) {
        return Promise.reject(
          new KimlikHatasi(400, 'telefon_gecersiz', 'Telefon numarası geçersiz.'),
        );
      }
      return Promise.resolve({ yenidenSn: 30 });
    },

    kodDogrula(telefon, kod) {
      if (kod !== MOCK_KOD) {
        return Promise.reject(new KimlikHatasi(400, 'otp_gecersiz', 'Kod hatalı.'));
      }
      return Promise.resolve({
        oturumBelirteci: belirtecYaz({ r: null, a: null, t: telefon, x: [] }),
      });
    },

    yontemler() {
      return Promise.resolve({ eposta: true });
    },

    epostaKodIste(eposta) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(eposta)) {
        return Promise.reject(new KimlikHatasi(400, 'eposta_gecersiz', 'E-posta adresi geçersiz.'));
      }
      return Promise.resolve({ yenidenSn: 30 });
    },

    epostaKodDogrula(eposta, kod) {
      if (kod !== MOCK_KOD) {
        return Promise.reject(new KimlikHatasi(400, 'otp_gecersiz', 'Kod hatalı.'));
      }
      return Promise.resolve({
        oturumBelirteci: belirtecYaz({ r: null, a: null, t: `${EPOSTA_ONEKI}${eposta}`, x: [] }),
      });
    },

    taklitDegistir() {
      return Promise.reject(new KimlikHatasi(401, 'yetkisiz', 'Taklit mock kipinde desteklenmez.'));
    },

    taklitOturumu() {
      return Promise.reject(new KimlikHatasi(401, 'yetkisiz', 'Taklit mock kipinde desteklenmez.'));
    },

    taklitCik() {
      return Promise.resolve();
    },

    oturumAl(oturumBelirteci, secim?: OturumSecimi): Promise<OturumSonucu> {
      return dene(() => oturumAlSenkron(oturumBelirteci, secim));
    },

    kurumBaglami(oturumBelirteci, _erisim, kurumId): Promise<KurumBaglami> {
      return dene(() => {
        belirtecOku(oturumBelirteci);
        const kurum = kurumlar[kurumId];
        if (!kurum) throw new KimlikHatasi(404, 'bulunamadi', 'Kurum bulunamadı.');
        return { kurumId, moduller: kurum.moduller };
      });
    },

    rizaMetni(oturumBelirteci) {
      return dene(() => {
        belirtecOku(oturumBelirteci);
        return { metin: rizaMetni };
      });
    },

    rizaKabul(oturumBelirteci, { surum }) {
      return dene(() => {
        const icerik = belirtecOku(oturumBelirteci);
        if (surum !== MOCK_RIZA_SURUMU) {
          throw new KimlikHatasi(409, 'cakisma', 'Metin sürümü güncel değil.');
        }
        return { oturumBelirteci: belirtecYaz({ ...icerik, r: surum }) };
      });
    },

    cikis() {
      return Promise.resolve();
    },
  };
}

function oturumAlSenkron(oturumBelirteci: string, secim?: OturumSecimi): OturumSonucu {
  let icerik = belirtecOku(oturumBelirteci);
  // Kurum olusturma (hesap mock'u) sonrasi yeni uyelik ilk kez secilirken belirtece alinir.
  const yeniKayit = secim?.uyelikId ? mockYeniKurumBul(secim.uyelikId) : undefined;
  if (yeniKayit && !icerik.x.some((u) => u.id === yeniKayit.uyelikId)) {
    icerik = {
      ...icerik,
      x: [
        ...icerik.x,
        {
          id: yeniKayit.uyelikId,
          kurumId: YENI_KURUM_KIMLIGI,
          kurumAd: yeniKayit.kurumAd,
          rol: 'sahip',
          kurumTur: yeniKayit.kurumTur,
          vurguRengi: null,
        },
      ],
    };
  }
  const gorunen = gorunenUyelikler(icerik);
  const secilen = secim?.uyelikId
    ? gorunen.find((u) => u.id === secim.uyelikId)
    : secim?.kurumId
      ? gorunen.find((u) => u.kurumId === secim.kurumId)
      : undefined;
  if ((secim?.uyelikId ?? secim?.kurumId) && !secilen) {
    throw new KimlikHatasi(403, 'yasak', 'Bu kurumda üyeliğin yok.');
  }
  const yeni: BelirtecIcerigi = secilen ? { ...icerik, a: secilen.id } : icerik;
  return {
    oturum: oturumKur(yeni),
    ...(secilen || yeniKayit ? { oturumBelirteci: belirtecYaz(yeni) } : {}),
  };
}
