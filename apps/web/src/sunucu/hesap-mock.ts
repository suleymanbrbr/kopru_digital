/**
 * `NEXT_PUBLIC_API_MOCK=1` iken `/api/hesap/*` ucunun bellek ici karsiligi: gruplar, uyeler,
 * atamalar, sinif katilim kodu, davetler, oturumlar. Yanit sekilleri `@kopru/contracts` ile aynidir.
 * Deneme rolleri kurumdan gelir (`mock.ts`): `kurum-ege` ogretmen (grup yazamaz), digerleri yazabilir.
 * Yalniz deneme ve e2e icindir; veri sunucu sureci yeniden baslayana kadar bellekte kalir.
 */

interface Istek {
  yontem: string;
  /** `/v1/hesap/` sonrasi yol. */
  yol: string;
  sorgu: URLSearchParams;
  govde: unknown;
  /** Abonelik mock senaryosu (`mock_senaryo` cerezi). */
  senaryo?: string;
}
interface Yanit {
  durum: number;
  govde?: unknown;
}

type Kayit = Record<string, unknown>;

const ALFABE = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const MOCK_KULLANICI_ID = '00000000-0000-4000-8000-0000000000aa';

const KURUM_ADLARI: Record<string, string> = {
  'kurum-ege': 'Ege Işık Dershanesi',
  'kurum-mavi': 'Mavi Kule Kurs Merkezi',
  'kurum-atlas': 'Atlas Etüt Merkezi',
  'kurum-kuzey': 'Kuzey Yıldızı Akademi',
};
const SINIF_KODLARI: Record<string, string> = {
  'kurum-ege': 'EGEK2345',
  'kurum-mavi': 'MAVK2345',
  'kurum-atlas': 'ATLS2345',
  'kurum-kuzey': 'KUZEY234',
};

function ilk<T>(oge: T | undefined): T {
  if (oge === undefined) throw new Error('mock verisi eksik');
  return oge;
}

const uid = () => crypto.randomUUID();
const simdi = () => new Date(mockSimdi()).toISOString();
const gunOnce = (g: number) => new Date(mockSimdi() - g * 86_400_000).toISOString();
const gunSonra = (g: number) => new Date(mockSimdi() + g * 86_400_000).toISOString();
const tarih = (iso: string) => iso.slice(0, 10);

function rastgele(uzunluk: number, alfabe = ALFABE): string {
  let s = '';
  for (let i = 0; i < uzunluk; i += 1)
    s += alfabe.charAt(Math.floor(Math.random() * alfabe.length));
  return s;
}

const hata = (durum: number, kod: string, mesaj: string, details?: unknown): Yanit => ({
  durum,
  govde: { error: { code: kod, message: mesaj, ...(details === undefined ? {} : { details }) } },
});
const izinYok = () => hata(403, 'izin_yok', 'Bu işlem için yetkin yok.');
const bulunamadi = () => hata(404, 'bulunamadi', 'Kaynak bulunamadı.');
const dogrulama = (mesaj = 'İstek doğrulanamadı.') => hata(400, 'dogrulama_hatasi', mesaj);

interface Grup extends Kayit {
  id: string;
  tur: string;
  ad: string;
  kapasite: number | null;
  renk: string | null;
  durum: 'aktif' | 'arsiv';
  surum: number;
}
interface Uye extends Kayit {
  uyelik_id: string;
  rol: string;
  gorunen_ad: string;
}
interface Davet extends Kayit {
  id: string;
}

/** `GET/PATCH /kurumlar/{id}` ile degisebilen kurum bilgisi (ad bos ise `KURUM_ADLARI`). */
interface KurumBilgisi {
  ad: string;
  saat_dilimi: string;
  vurgu_rengi: string | null;
  logo_url: string | null;
  surum: number;
  created_at: string;
}

interface KurumDurumu {
  yazabilir: boolean;
  bilgi: KurumBilgisi;
  gruplar: Grup[];
  grupUyeleri: Record<string, Kayit[]>;
  atamalar: Kayit[];
  kodlar: Record<string, Kayit | null>;
  istekler: Record<string, Kayit[]>;
  davetler: Davet[];
  uyeler: Uye[];
}

interface Depo {
  kurumlar: Record<string, KurumDurumu>;
  oturumlar: Kayit[];
  /** KVKK silme talebi (bellekte); anahtar: mock senaryo cerezinin anahtari (senaryosuz istekte bos). */
  silmeler: Record<string, Kayit | null>;
  /** Profil e-postasi (`POST /ben/eposta`); mock'ta e-posta gitmez, adres dogrulanmamis kalir. */
  eposta: { adres: string | null; dogrulandi: boolean };
}

const OGRENCI_ADLARI = [
  'Ayşe Demir',
  'Çağlar Yıldız',
  'Elif Şahin',
  'Mehmet Öztürk',
  'Zeynep Kaya',
  'İbrahim Arslan',
  'Ömer Faruk Çelik',
  'Şule Aydın',
  'Ahmet Güneş',
  'Ece Korkmaz',
];
const OGRETMEN_ADLARI = ['Burcu Tekin', 'Hasan Polat', 'Gül Yücel'];

/** Mock kademe kimligi (`GET .../kademeler` ile ayni bicim). */
function kademeKimligi(seviye: number): string {
  return `00000000-0000-4000-8000-0000000000${String(seviye).padStart(2, '0')}`;
}

function grupYap(tur: string, ad: string, ek: Partial<Grup> = {}): Grup {
  return {
    id: uid(),
    tur,
    ad,
    sube_id: null,
    kademe_id: null,
    kapasite: null,
    renk: null,
    durum: 'aktif',
    arsivlendi_at: null,
    surum: 1,
    created_at: gunOnce(20),
    ...ek,
  };
}

function kurumKur(kurumId: string): KurumDurumu {
  const uyeler: Uye[] = [
    ...OGRENCI_ADLARI.map((ad) => ({
      uyelik_id: uid(),
      kullanici_id: uid(),
      rol: 'ogrenci',
      durum: 'aktif',
      gorunen_ad: ad,
      sube_id: null,
      kademe_id: null,
      katildi_at: gunOnce(12),
    })),
    ...OGRETMEN_ADLARI.map((ad) => ({
      uyelik_id: uid(),
      kullanici_id: uid(),
      rol: 'ogretmen',
      durum: 'aktif',
      gorunen_ad: ad,
      sube_id: null,
      kademe_id: null,
      katildi_at: gunOnce(30),
    })),
  ];
  if (yogunMu()) {
    // Olcum senaryosu: sinif 30 ogrenciye tamamlanir (varsayilan veri degismez).
    for (let i = OGRENCI_ADLARI.length; i < YOGUN_OGRENCI_SAYISI; i++) {
      uyeler.push({
        uyelik_id: uid(),
        kullanici_id: uid(),
        rol: 'ogrenci',
        durum: 'aktif',
        gorunen_ad: `Öğrenci ${String(i + 1)}`,
        sube_id: null,
        kademe_id: null,
        katildi_at: gunOnce(12),
      });
    }
  }
  const ogrenciler = uyeler.filter((u) => u.rol === 'ogrenci');
  const sinif = grupYap('sinif', '9-A Sınıfı', {
    kapasite: 30,
    renk: '#2E6FF2',
    kademe_id: kademeKimligi(9),
  });
  const etut = grupYap('etut', 'Matematik Etüdü', { kapasite: 12 });
  const grup = grupYap('grup', 'LGS Hazırlık Grubu', { kapasite: 8, renk: '#0E9F8E' });
  const birebir = grupYap('birebir', 'Çağlar ile birebir', { kapasite: 1 });
  const eski = grupYap('grup', 'Eski Yaz Kampı', {
    durum: 'arsiv',
    arsivlendi_at: gunOnce(3),
  });
  const gruplar = [sinif, etut, grup, birebir, eski];

  const uyeYap = (grupId: string, ogr: Uye, yol: string) => ({
    id: uid(),
    grup_id: grupId,
    ogrenci_id: ogr.uyelik_id,
    gorunen_ad: ogr.gorunen_ad,
    baslangic_tarihi: tarih(gunOnce(10)),
    bitis_tarihi: null,
    katilim_yolu: yol,
  });
  const grupUyeleri: Record<string, Kayit[]> = {
    [sinif.id]: ogrenciler
      .slice(0, yogunMu() ? YOGUN_OGRENCI_SAYISI : 6)
      .map((o) => uyeYap(sinif.id, o, 'yonetici')),
    [etut.id]: ogrenciler.slice(2, 5).map((o) => uyeYap(etut.id, o, 'davet')),
    [grup.id]: ogrenciler.slice(4, 6).map((o) => uyeYap(grup.id, o, 'yonetici')),
    [birebir.id]: [uyeYap(birebir.id, ilk(ogrenciler[1]), 'davet')],
    [eski.id]: [],
  };

  const ogretmen = ilk(uyeler.find((u) => u.rol === 'ogretmen'));
  const atamalar = [
    {
      id: uid(),
      grup_id: sinif.id,
      ogretmen_id: ogretmen.uyelik_id,
      ogretmen_ad: ogretmen.gorunen_ad,
      brans_kodu: 'matematik',
      baslangic_tarihi: tarih(gunOnce(9)),
      bitis_tarihi: null,
      ana_ogretmen: true,
    },
  ];

  const kodSatiri = {
    id: uid(),
    grup_id: sinif.id,
    kod: SINIF_KODLARI[kurumId] ?? rastgele(8),
    aktif: true,
    expires_at: gunSonra(30),
    max_kullanim: 30,
    kullanim_sayisi: 6,
    iptal_at: null,
    created_at: gunOnce(5),
  };
  const istekYap = (ad: string, durum: string, kullaniciId = uid()) => ({
    id: uid(),
    grup_id: sinif.id,
    kullanici_id: kullaniciId,
    gorunen_ad: ad,
    durum,
    karar_veren_id: durum === 'bekliyor' ? null : uid(),
    karar_at: durum === 'bekliyor' ? null : gunOnce(1),
    created_at: gunOnce(1),
  });

  const davetYap = (ek: Partial<Davet> & { kanal: string; rol: string; durum: string }): Davet => ({
    id: uid(),
    hedef_telefon_e164: null,
    hedef_eposta: null,
    hedef_ad: null,
    grup_id: null,
    kademe_id: null,
    sube_id: null,
    davet_eden_id: uid(),
    max_kullanim: 1,
    kullanim_sayisi: 0,
    gonderim_sayisi: 0,
    son_gonderim_at: null,
    expires_at: gunSonra(5),
    created_at: gunOnce(2),
    ...ek,
  });
  const davetler = [
    davetYap({
      kanal: 'sms',
      rol: 'ogrenci',
      durum: 'bekliyor',
      hedef_ad: 'Selin Aksoy',
      hedef_telefon_e164: '+905321110022',
      gonderim_sayisi: 1,
      son_gonderim_at: gunOnce(1),
      grup_id: sinif.id,
    }),
    davetYap({
      kanal: 'eposta',
      rol: 'ogretmen',
      durum: 'bekliyor',
      hedef_ad: 'Kemal Işık',
      hedef_eposta: 'kemal@ornek.test',
      gonderim_sayisi: 2,
      son_gonderim_at: gunOnce(1),
    }),
    davetYap({ kanal: 'baglanti', rol: 'ogrenci', durum: 'bekliyor', max_kullanim: 5 }),
    davetYap({
      kanal: 'sms',
      rol: 'ogrenci',
      durum: 'kullanildi',
      hedef_ad: 'Deniz Yalçın',
      hedef_telefon_e164: '+905329998877',
      kullanim_sayisi: 1,
      gonderim_sayisi: 1,
    }),
    davetYap({
      kanal: 'baglanti',
      rol: 'ogretmen',
      durum: 'suresi_doldu',
      expires_at: gunOnce(1),
      created_at: gunOnce(9),
    }),
    davetYap({ kanal: 'sms', rol: 'ogrenci', durum: 'iptal', hedef_ad: 'Arda Kılıç' }),
  ];

  return {
    yazabilir: kurumId !== 'kurum-ege',
    bilgi: {
      ad: KURUM_ADLARI[kurumId] ?? kurumId,
      saat_dilimi: 'Europe/Istanbul',
      vurgu_rengi: null,
      logo_url: null,
      surum: 1,
      created_at: gunOnce(120),
    },
    gruplar,
    grupUyeleri,
    atamalar,
    kodlar: { [sinif.id]: kodSatiri },
    istekler: {
      [sinif.id]: [
        istekYap('Burak Tuna', 'bekliyor'),
        istekYap('Defne Çakır', 'bekliyor'),
        istekYap('Ege Sarı', 'onaylandi'),
      ],
    },
    davetler,
    uyeler,
  };
}

function oturumlariKur(): Kayit[] {
  return [
    {
      id: uid(),
      created_at: gunOnce(1),
      son_kullanim_at: simdi(),
      expires_at: gunSonra(29),
      cihaz: 'Chrome · macOS',
      ip_maskeli: '88.231.*.*',
      bu_oturum: true,
    },
    {
      id: uid(),
      created_at: gunOnce(6),
      son_kullanim_at: gunOnce(2),
      expires_at: gunSonra(24),
      cihaz: 'Köprü uygulaması · iPhone',
      ip_maskeli: '176.88.*.*',
      bu_oturum: false,
    },
    {
      id: uid(),
      created_at: gunOnce(14),
      son_kullanim_at: gunOnce(9),
      expires_at: gunSonra(16),
      cihaz: 'Firefox · Windows',
      ip_maskeli: '31.145.*.*',
      bu_oturum: false,
    },
  ];
}

const kutu = globalThis as unknown as { __kopruHesapMock?: Depo };
function depo(): Depo {
  kutu.__kopruHesapMock ??= {
    kurumlar: {},
    oturumlar: oturumlariKur(),
    silmeler: {},
    eposta: { adres: null, dogrulandi: false },
  };
  return kutu.__kopruHesapMock;
}

/** Testler ve ekran goruntuleri icin: tum deneme verisini bastan kurar. */
export function hesapMockSifirla(): void {
  kutu.__kopruHesapMock = undefined;
}

function kurum(kurumId: string): KurumDurumu {
  const d = depo();
  const anahtar = `${yogunDepoOnegi()}${kurumId}`;
  d.kurumlar[anahtar] ??= kurumKur(kurumId);
  return d.kurumlar[anahtar];
}

/** Ders ve finans mock'lari icin: kurumun deneme gruplari, uyeleri ve atamalari (salt okunur kullanin). */
export function mockKurumVerisi(kurumId: string) {
  const k = kurum(kurumId);
  return {
    gruplar: k.gruplar,
    grupUyeleri: k.grupUyeleri,
    uyeler: k.uyeler,
    atamalar: k.atamalar,
  };
}

/** Deneme kurumlarinin rolleri (kimlik mock'u ile ayni): `kurum-ege` ogretmen, `-mavi` yonetici, `-atlas` ogrenci, `-kuzey` sahip. */
export const MOCK_KURUM_ROLLERI: Record<string, 'ogretmen' | 'yonetici' | 'ogrenci' | 'sahip'> = {
  'kurum-ege': 'ogretmen',
  'kurum-mavi': 'yonetici',
  'kurum-atlas': 'ogrenci',
  'kurum-kuzey': 'sahip',
};

function sayfala<T extends { id?: unknown }>(liste: T[], sorgu: URLSearchParams) {
  const limit = Math.min(Math.max(Number(sorgu.get('limit') ?? 50) || 50, 1), 200);
  const imlec = sorgu.get('imlec');
  const basla = imlec ? liste.findIndex((o) => o.id === imlec) + 1 : 0;
  const dilim = liste.slice(basla, basla + limit);
  const sonraki = basla + limit < liste.length ? (dilim[dilim.length - 1]?.id as string) : null;
  return { dilim, sonraki };
}

function govdeNesnesi(govde: unknown): Kayit {
  return typeof govde === 'object' && govde !== null ? (govde as Kayit) : {};
}

function grupSatiri(k: KurumDurumu, g: Grup): Kayit {
  const uyeSayisi = (k.grupUyeleri[g.id] ?? []).filter((u) => u.bitis_tarihi === null).length;
  const etkin = (k.grupUyeleri[g.id] ?? []).find((u) => u.bitis_tarihi === null);
  const ogrenciAd = g.tur === 'birebir' ? (etkin?.gorunen_ad ?? null) : null;
  return { ...g, uye_sayisi: uyeSayisi, ogrenci_ad: ogrenciAd };
}

function telefonNormalle(ham: unknown): string | null {
  if (typeof ham !== 'string') return null;
  let r = ham.replace(/\D/g, '');
  if (r.startsWith('90') && r.length === 12) r = r.slice(2);
  if (r.startsWith('0') && r.length === 11) r = r.slice(1);
  return /^5\d{9}$/.test(r) ? `+90${r}` : null;
}

function davetOlustur(k: KurumDurumu, g: Kayit): Yanit | { davet: Davet; belirtec: string } {
  const kanal = String(g.kanal);
  const rol = String(g.rol);
  if (!['baglanti', 'sms', 'eposta'].includes(kanal)) return dogrulama();
  if (!['yonetici', 'ogretmen', 'ogrenci'].includes(rol)) return dogrulama();
  if (rol !== 'ogrenci' && !k.yazabilir) return izinYok();
  // Her davet telefona ya da e-postaya baglidir (ADR 0012); en az biri.
  let telefon: string | null = null;
  if (typeof g.telefon === 'string') {
    telefon = telefonNormalle(g.telefon);
    if (!telefon) return hata(400, 'gecersiz_telefon', 'Telefon numarası geçersiz.');
  }
  const eposta =
    typeof g.eposta === 'string' && g.eposta.trim() !== '' ? g.eposta.trim().toLowerCase() : null;
  if (!telefon && !eposta) return dogrulama('Telefon ya da e-posta gerekli.');
  if (kanal === 'sms' && !telefon) return dogrulama('SMS için telefon gerekli.');
  if (kanal === 'eposta' && !eposta) return dogrulama('E-posta gerekli.');
  const davet: Davet = {
    id: uid(),
    kanal,
    rol,
    durum: 'bekliyor',
    hedef_telefon_e164: telefon,
    hedef_eposta: eposta,
    hedef_ad: typeof g.hedef_ad === 'string' ? g.hedef_ad : null,
    grup_id: typeof g.grup_id === 'string' ? g.grup_id : null,
    kademe_id: null,
    sube_id: null,
    davet_eden_id: MOCK_KULLANICI_ID,
    max_kullanim: typeof g.max_kullanim === 'number' ? g.max_kullanim : 1,
    kullanim_sayisi: 0,
    gonderim_sayisi: kanal === 'baglanti' ? 0 : 1,
    son_gonderim_at: kanal === 'baglanti' ? null : simdi(),
    expires_at: gunSonra(typeof g.gecerlilik_gun === 'number' ? g.gecerlilik_gun : 7),
    created_at: simdi(),
  };
  k.davetler.unshift(davet);
  return { davet, belirtec: rastgele(43, 'abcdefghijklmnopqrstuvwxyz0123456789') };
}

function istekleriBul(depoK: Depo, kullaniciId: string) {
  const sonuc: Kayit[] = [];
  for (const [kurumId, k] of Object.entries(depoK.kurumlar)) {
    for (const [grupId, liste] of Object.entries(k.istekler)) {
      const grup = k.gruplar.find((g) => g.id === grupId);
      for (const i of liste) {
        if (i.kullanici_id !== kullaniciId) continue;
        sonuc.push({
          id: i.id,
          kurum_id: kurumId,
          kurum_ad: KURUM_ADLARI[kurumId] ?? null,
          grup_id: grupId,
          grup_ad: grup?.ad ?? null,
          durum: i.durum,
          karar_at: i.karar_at,
          created_at: i.created_at,
        });
      }
    }
  }
  return sonuc;
}

function kodNormalle(ham: string): string {
  return ham.replace(/[\s-]/g, '').toUpperCase();
}

function kurumYaniti(kurumId: string, k: KurumDurumu): Kayit {
  const b = k.bilgi;
  return {
    id: kurumId,
    ad: b.ad,
    tur: 'kurum',
    kisa_ad: null,
    saat_dilimi: b.saat_dilimi,
    durum: 'aktif',
    ayarlar: {
      yoklama_kilit_gun: 14,
      ...(b.vurgu_rengi ? { vurgu_rengi: b.vurgu_rengi } : {}),
      ...(b.logo_url ? { logo_url: b.logo_url } : {}),
    },
    surum: b.surum,
    created_at: b.created_at,
  };
}

/** `KurumGuncelleGirdiSema` kurallarinin mock karsiligi: gecerliyse bilgiyi gunceller, degilse 400 doner. */
function kurumGuncelle(b: KurumBilgisi, g: Kayit): Yanit | null {
  const alanlar = ['ad', 'saat_dilimi', 'logo_url', 'vurgu_rengi'];
  const gelen = Object.keys(g).filter((a) => alanlar.includes(a));
  if (gelen.length === 0) return dogrulama('En az bir alan gönderilmeli.');
  const ad = typeof g.ad === 'string' ? g.ad.trim() : undefined;
  if ('ad' in g && (ad === undefined || ad.length < 1 || ad.length > 200)) {
    return dogrulama('Kurum adı geçersiz.');
  }
  const dilim = g.saat_dilimi;
  if ('saat_dilimi' in g && (typeof dilim !== 'string' || dilim.length < 1 || dilim.length > 64)) {
    return dogrulama('Saat dilimi geçersiz.');
  }
  const renk = g.vurgu_rengi;
  if (
    'vurgu_rengi' in g &&
    renk !== null &&
    !(typeof renk === 'string' && /^#[0-9A-Fa-f]{6}$/.test(renk))
  ) {
    return dogrulama('Renk #RRGGBB biçiminde olmalı.');
  }
  const logo = g.logo_url;
  if ('logo_url' in g && logo !== null && typeof logo !== 'string') {
    return dogrulama('Logo adresi geçersiz.');
  }
  if (ad !== undefined) b.ad = ad;
  if (typeof dilim === 'string') b.saat_dilimi = dilim;
  if ('vurgu_rengi' in g) b.vurgu_rengi = renk as string | null;
  if ('logo_url' in g) b.logo_url = logo as string | null;
  b.surum += 1;
  return null;
}

function kurumdaIsle(kurumId: string, kalan: string[], istek: Istek): Yanit {
  const k = kurum(kurumId);
  const { yontem, sorgu } = istek;
  const g = govdeNesnesi(istek.govde);
  const [kaynak, id, alt, altId, eylem] = kalan;

  // --- kurum bilgisi (ad, saat dilimi, ayarlar) ---
  if (!kaynak) {
    if (yontem === 'PATCH') {
      if (!k.yazabilir) return izinYok();
      const hatali = kurumGuncelle(k.bilgi, g);
      if (hatali) return hatali;
    } else if (yontem !== 'GET') return izinYok();
    return { durum: 200, govde: kurumYaniti(kurumId, k) };
  }

  // --- duyuru ek adresleri (api vekili; ek listesi bildirim mock'undan) ---
  if (kaynak === 'duyurular' && id && alt === 'ek-adresleri' && yontem === 'GET') {
    const ekler = duyuruEkDeposu.get(id) ?? [];
    return {
      durum: 200,
      govde: {
        ekler: ekler.map((e) => ({
          medya_dosya_id: e.medya_dosya_id,
          sira: e.sira,
          mime_tipi: e.mime_tipi,
          boyut_bayt: e.boyut_bayt,
          adres: {
            dosya_id: e.medya_dosya_id,
            mime_tipi: e.mime_tipi,
            asil_url: 'https://ornek.kurum.test/ek/' + e.medya_dosya_id + '.pdf',
            kucuk_url: null,
            orta_url: null,
            genislik: null,
            yukseklik: null,
            sure_sn: null,
            gecerlilik_bitis_at: new Date(Date.now() + 600_000).toISOString(),
          },
        })),
        adresler_alinamadi: false,
      },
    };
  }

  // --- uyelikler: toplu ad cozme ---
  if (kaynak === 'uyelikler' && id === 'adlar' && yontem === 'POST') {
    // Gercek uc `duyuru.yaz` ister: ogretmen de (kendi kapsaminda) cozer; ogrenci cozemez.
    if (MOCK_KURUM_ROLLERI[kurumId] === 'ogrenci') return izinYok();
    const idler = new Set(Array.isArray(g.uyelik_idleri) ? g.uyelik_idleri.map(String) : []);
    return {
      durum: 200,
      govde: {
        uyeler: k.uyeler
          .filter((u) => idler.has(u.uyelik_id))
          .map((u) => ({ uyelik_id: u.uyelik_id, gorunen_ad: u.gorunen_ad })),
      },
    };
  }

  // --- ogrenci profili ve yasam dongusu ---
  if (kaynak === 'ogrenciler' && id) {
    const u = k.uyeler.find((x) => x.uyelik_id === id && x.rol === 'ogrenci');
    if (!u || MOCK_KURUM_ROLLERI[kurumId] === 'ogrenci') return u ? izinYok() : bulunamadi();
    const profil = (u.profil ??= { hedef_sinav: null, notlar: null, yas_alti_18: false }) as Kayit;
    const yap = () => ({
      uyelik_id: u.uyelik_id,
      gorunen_ad: u.gorunen_ad,
      durum: u.durum,
      kademe_id: u.kademe_id ?? null,
      kademe_ad: null,
      ...profil,
      telefon_maskeli: '+90 5** *** ** 67',
      katildi_at: u.katildi_at,
      ayrildi_at: u.durum === 'ayrildi' ? tarih(simdi()) : null,
      yapi_duzenlenebilir: MOCK_KURUM_ROLLERI[kurumId] !== 'ogretmen',
    });
    if (alt === 'profil' && yontem === 'GET') return { durum: 200, govde: yap() };
    if (alt === 'profil' && yontem === 'PATCH') {
      if (u.durum === 'ayrildi') return hata(409, 'catisma', 'Arşivlenmiş öğrenci düzenlenemez.');
      for (const alan of ['hedef_sinav', 'notlar', 'yas_alti_18'] as const) {
        if (g[alan] !== undefined) profil[alan] = g[alan];
      }
      if (g.kademe_id !== undefined) u.kademe_id = g.kademe_id;
      return { durum: 200, govde: yap() };
    }
    if (yontem === 'POST' && (alt === 'arsivle' || alt === 'arsivden-cikar')) {
      if (MOCK_KURUM_ROLLERI[kurumId] === 'ogretmen') return izinYok();
      u.durum = alt === 'arsivle' ? 'ayrildi' : 'aktif';
      return { durum: 200, govde: yap() };
    }
    return bulunamadi();
  }

  // --- uyelikler ---
  if (kaynak === 'uyelikler' && yontem === 'GET' && !id) {
    const rol = sorgu.get('rol');
    const durum = sorgu.get('durum');
    const q = (sorgu.get('q') ?? '').toLocaleLowerCase('tr');
    const liste = k.uyeler
      .filter((u) => !rol || u.rol === rol)
      .filter((u) => !durum || u.durum === durum)
      .filter((u) => !q || u.gorunen_ad.toLocaleLowerCase('tr').includes(q))
      .map((u) => ({ ...u, id: u.uyelik_id }));
    const { dilim, sonraki } = sayfala(liste, sorgu);
    return {
      durum: 200,
      govde: {
        uyeler: dilim.map(({ id: _id, ...u }) => u),
        kapsam: 'kurum',
        sonraki_imlec: sonraki,
      },
    };
  }

  // --- atamalar (kurum geneli) ---
  if (kaynak === 'atamalar') {
    if (yontem === 'GET' && !id) {
      const durum = sorgu.get('durum') ?? 'etkin';
      const grupId = sorgu.get('grup_id');
      const liste = k.atamalar.filter(
        (a) =>
          (!grupId || a.grup_id === grupId) &&
          (durum === 'hepsi' ||
            (durum === 'etkin' ? a.bitis_tarihi === null : a.bitis_tarihi !== null)),
      );
      const { dilim, sonraki } = sayfala(liste, sorgu);
      return { durum: 200, govde: { atamalar: dilim, kapsam: 'kurum', sonraki_imlec: sonraki } };
    }
    if (yontem === 'POST' && alt === 'bitir' && id) {
      if (!k.yazabilir) return izinYok();
      const a = k.atamalar.find((x) => x.id === id);
      if (!a) return bulunamadi();
      a.bitis_tarihi = tarih(simdi());
      return { durum: 200, govde: a };
    }
    return bulunamadi();
  }

  // --- davetler ---
  if (kaynak === 'davetler') {
    if (!id && yontem === 'GET') {
      const durum = sorgu.get('durum');
      const grupId = sorgu.get('grup_id');
      const liste = k.davetler.filter(
        (d) => (!durum || d.durum === durum) && (!grupId || d.grup_id === grupId),
      );
      const { dilim, sonraki } = sayfala(liste, sorgu);
      return { durum: 200, govde: { davetler: dilim, kapsam: 'kurum', sonraki_imlec: sonraki } };
    }
    if (!id && yontem === 'POST') {
      const sonuc = davetOlustur(k, g);
      if ('durum' in sonuc && typeof sonuc.durum === 'number') return sonuc;
      const olusan = sonuc as { davet: Davet; belirtec: string };
      return {
        durum: 201,
        govde: {
          davet: olusan.davet,
          belirtec: olusan.belirtec,
          gonderim: olusan.davet.kanal === 'baglanti' ? 'yok' : 'gonderildi',
        },
      };
    }
    if (id === 'toplu' && yontem === 'POST') {
      const satirlar = Array.isArray(g.davetler) ? (g.davetler as Kayit[]) : [];
      if (satirlar.length === 0 || satirlar.length > 100) return dogrulama();
      const sonuclar = satirlar.map((satir, sira) => {
        const s = davetOlustur(k, satir);
        if ('durum' in s && typeof s.durum === 'number') {
          const e = (s.govde as { error: { code: string; message: string } }).error;
          return {
            sira,
            durum: 'hata',
            davet: null,
            belirtec: null,
            gonderim: null,
            hata_kodu: e.code,
            hata_mesaji: e.message,
          };
        }
        const o = s as { davet: Davet; belirtec: string };
        return {
          sira,
          durum: 'basarili',
          davet: o.davet,
          belirtec: o.belirtec,
          gonderim: o.davet.kanal === 'baglanti' ? 'yok' : 'gonderildi',
          hata_kodu: null,
          hata_mesaji: null,
        };
      });
      const basarili = sonuclar.filter((x) => x.durum === 'basarili').length;
      return {
        durum: 200,
        govde: { sonuclar, basarili_sayisi: basarili, hata_sayisi: sonuclar.length - basarili },
      };
    }
    const davet = k.davetler.find((d) => d.id === id);
    if (davet && yontem === 'POST' && alt === 'iptal') {
      if (davet.durum !== 'bekliyor') {
        return hata(409, 'davet_beklemiyor', 'Davet artık bekleyen durumda değil.');
      }
      davet.durum = 'iptal';
      return { durum: 200, govde: davet };
    }
    if (davet && yontem === 'POST' && alt === 'yeniden-gonder') {
      if (davet.durum !== 'bekliyor' || davet.kanal === 'baglanti') {
        return hata(422, 'yeniden_gonderilemez', 'Bu davet yeniden gönderilemez.');
      }
      if ((davet.gonderim_sayisi as number) >= 3) {
        return hata(429, 'gonderim_siniri_asildi', 'Gönderim sınırına ulaşıldı.');
      }
      davet.gonderim_sayisi = (davet.gonderim_sayisi as number) + 1;
      davet.son_gonderim_at = simdi();
      return {
        durum: 200,
        govde: {
          davet,
          belirtec: rastgele(43, 'abcdefghijklmnopqrstuvwxyz0123456789'),
          gonderim: 'gonderildi',
        },
      };
    }
    return bulunamadi();
  }

  if (kaynak === 'kademeler' && !id && istek.yontem === 'GET') {
    return {
      durum: 200,
      govde: {
        kademeler: [5, 6, 7, 8, 9, 10, 11, 12].map((seviye) => ({
          id: kademeKimligi(seviye),
          ad: `${String(seviye)}. Sınıf`,
          seviye,
          sira: seviye * 10,
        })),
      },
    };
  }
  if (kaynak !== 'gruplar') return bulunamadi();

  // --- gruplar ---
  if (!id) {
    if (yontem === 'GET') {
      const durum = sorgu.get('durum') ?? 'aktif';
      const tur = sorgu.get('tur');
      const liste = k.gruplar
        .filter((x) => (durum === 'hepsi' || x.durum === durum) && (!tur || x.tur === tur))
        .map((x) => grupSatiri(k, x));
      const { dilim, sonraki } = sayfala(liste, sorgu);
      return { durum: 200, govde: { gruplar: dilim, kapsam: 'kurum', sonraki_imlec: sonraki } };
    }
    if (yontem === 'POST') {
      if (!k.yazabilir) return izinYok();
      const ad = typeof g.ad === 'string' ? g.ad.trim() : '';
      if (!ad || typeof g.tur !== 'string') return dogrulama();
      const yeni = grupYap(g.tur, ad, {
        kapasite: typeof g.kapasite === 'number' ? g.kapasite : g.tur === 'birebir' ? 1 : null,
        renk: typeof g.renk === 'string' ? g.renk : null,
        kademe_id: typeof g.kademe_id === 'string' ? g.kademe_id : null,
        created_at: simdi(),
      });
      k.gruplar.unshift(yeni);
      k.grupUyeleri[yeni.id] = [];
      return { durum: 201, govde: grupSatiri(k, yeni) };
    }
    return bulunamadi();
  }

  const grup = k.gruplar.find((x) => x.id === id);
  if (!grup) return bulunamadi();

  if (!alt) {
    if (yontem === 'GET') return { durum: 200, govde: grupSatiri(k, grup) };
    if (yontem === 'PATCH') {
      if (!k.yazabilir) return izinYok();
      if (Object.keys(g).length === 0) return dogrulama();
      for (const alan of ['ad', 'kapasite', 'renk', 'kademe_id'] as const) {
        if (alan in g) grup[alan] = g[alan] as never;
      }
      grup.surum += 1;
      return { durum: 200, govde: grupSatiri(k, grup) };
    }
    return bulunamadi();
  }

  if (alt === 'arsivle' && yontem === 'POST') {
    if (!k.yazabilir) return izinYok();
    grup.durum = 'arsiv';
    grup.arsivlendi_at = simdi();
    return { durum: 200, govde: grupSatiri(k, grup) };
  }

  if (alt === 'uyeler') {
    const liste = (k.grupUyeleri[grup.id] ??= []);
    if (yontem === 'GET' && !altId) {
      return { durum: 200, govde: { uyeler: liste.filter((u) => u.bitis_tarihi === null) } };
    }
    if (!k.yazabilir) return izinYok();
    if (yontem === 'POST' && !altId) {
      if (grup.durum === 'arsiv') return hata(409, 'grup_arsivde', 'Grup arşivde.');
      const idler = Array.isArray(g.ogrenci_idleri) ? (g.ogrenci_idleri as string[]) : [];
      if (idler.length === 0) return dogrulama();
      const etkin = liste.filter((u) => u.bitis_tarihi === null);
      const zaten = idler.filter((x) => etkin.some((u) => u.ogrenci_id === x));
      const yeniler = idler.filter((x) => !zaten.includes(x));
      if (grup.kapasite !== null && etkin.length + yeniler.length > grup.kapasite) {
        return hata(409, 'kapasite_dolu', 'Grup kapasitesi dolu.');
      }
      const eklenenler = yeniler.map((ogrId) => ({
        id: uid(),
        grup_id: grup.id,
        ogrenci_id: ogrId,
        gorunen_ad: k.uyeler.find((u) => u.uyelik_id === ogrId)?.gorunen_ad ?? null,
        baslangic_tarihi: tarih(simdi()),
        bitis_tarihi: null,
        katilim_yolu: 'yonetici',
      }));
      liste.push(...eklenenler);
      return { durum: 201, govde: { eklenenler, zaten_uye: zaten } };
    }
    if (yontem === 'DELETE' && altId) {
      const u = liste.find((x) => x.ogrenci_id === altId && x.bitis_tarihi === null);
      if (!u) return bulunamadi();
      u.bitis_tarihi = tarih(simdi());
      return { durum: 200, govde: u };
    }
    return bulunamadi();
  }

  if (alt === 'atamalar') {
    if (yontem === 'GET') {
      return {
        durum: 200,
        govde: {
          atamalar: k.atamalar.filter((a) => a.grup_id === grup.id && a.bitis_tarihi === null),
        },
      };
    }
    if (yontem === 'POST') {
      if (!k.yazabilir) return izinYok();
      const ogretmen = k.uyeler.find((u) => u.uyelik_id === g.ogretmen_id && u.rol === 'ogretmen');
      if (!ogretmen || typeof g.brans_kodu !== 'string') return dogrulama();
      if (
        k.atamalar.some(
          (a) =>
            a.grup_id === grup.id &&
            a.bitis_tarihi === null &&
            a.ogretmen_id === ogretmen.uyelik_id &&
            a.brans_kodu === g.brans_kodu,
        )
      ) {
        return hata(409, 'atama_cakisiyor', 'Bu öğretmen bu branşta zaten atanmış.');
      }
      const yeni = {
        id: uid(),
        grup_id: grup.id,
        ogretmen_id: ogretmen.uyelik_id,
        ogretmen_ad: ogretmen.gorunen_ad,
        brans_kodu: g.brans_kodu,
        baslangic_tarihi: tarih(simdi()),
        bitis_tarihi: null,
        ana_ogretmen: g.ana_ogretmen === true,
      };
      k.atamalar.push(yeni);
      return { durum: 201, govde: yeni };
    }
    return bulunamadi();
  }

  if (alt === 'katilim-kodu') {
    if (grup.tur !== 'sinif') {
      return hata(422, 'grup_sinif_degil', 'Katılım kodu yalnız sınıf türündeki gruplarda olur.');
    }
    const mevcut = k.kodlar[grup.id] ?? null;
    if (yontem === 'GET') {
      return { durum: 200, govde: mevcut?.aktif ? mevcut : null };
    }
    if (grup.durum === 'arsiv') return hata(409, 'grup_arsivde', 'Grup arşivde.');
    if (yontem === 'POST') {
      const yeni = {
        id: uid(),
        grup_id: grup.id,
        kod: rastgele(8),
        aktif: true,
        expires_at: typeof g.gecerlilik_gun === 'number' ? gunSonra(g.gecerlilik_gun) : null,
        max_kullanim: typeof g.max_kullanim === 'number' ? g.max_kullanim : null,
        kullanim_sayisi: 0,
        iptal_at: null,
        created_at: simdi(),
      };
      k.kodlar[grup.id] = yeni;
      return { durum: 201, govde: yeni };
    }
    if (yontem === 'DELETE') {
      if (mevcut) {
        mevcut.aktif = false;
        mevcut.iptal_at = simdi();
      }
      return { durum: 200, govde: mevcut ?? { kapatildi: true } };
    }
    return bulunamadi();
  }

  if (alt === 'katilim-istekleri') {
    const liste = (k.istekler[grup.id] ??= []);
    if (yontem === 'GET' && !altId) {
      const durum = sorgu.get('durum');
      const suzulen = liste.filter((i) => !durum || i.durum === durum);
      const { dilim, sonraki } = sayfala(suzulen, sorgu);
      return { durum: 200, govde: { istekler: dilim, sonraki_imlec: sonraki } };
    }
    const istek = liste.find((i) => i.id === altId);
    if (!istek) return bulunamadi();
    if (yontem === 'POST' && (eylem === 'onayla' || eylem === 'reddet')) {
      if (istek.durum !== 'bekliyor') {
        if (eylem === 'onayla' && istek.durum === 'onaylandi') {
          return { durum: 200, govde: { istek, uyelik_id: null, grup_uyesi_id: null } };
        }
        return hata(409, 'istek_beklemiyor', 'Bu istek artık bekleyen durumda değil.');
      }
      if (eylem === 'reddet') {
        istek.durum = 'reddedildi';
        istek.karar_at = simdi();
        return { durum: 200, govde: { istek, uyelik_id: null, grup_uyesi_id: null } };
      }
      const etkin = (k.grupUyeleri[grup.id] ?? []).filter((u) => u.bitis_tarihi === null);
      if (grup.kapasite !== null && etkin.length >= grup.kapasite) {
        return hata(409, 'kapasite_dolu', 'Grup kapasitesi dolu.');
      }
      istek.durum = 'onaylandi';
      istek.karar_at = simdi();
      const uyelikId = uid();
      k.uyeler.push({
        uyelik_id: uyelikId,
        kullanici_id: istek.kullanici_id,
        rol: 'ogrenci',
        durum: 'aktif',
        gorunen_ad: (istek.gorunen_ad as string | null) ?? 'Yeni öğrenci',
        sube_id: null,
        kademe_id: null,
        katildi_at: simdi(),
      });
      const grupUyesi = {
        id: uid(),
        grup_id: grup.id,
        ogrenci_id: uyelikId,
        gorunen_ad: istek.gorunen_ad,
        baslangic_tarihi: tarih(simdi()),
        bitis_tarihi: null,
        katilim_yolu: 'sinif_kodu',
      };
      (k.grupUyeleri[grup.id] ??= []).push(grupUyesi);
      return { durum: 200, govde: { istek, uyelik_id: uyelikId, grup_uyesi_id: grupUyesi.id } };
    }
    return bulunamadi();
  }

  return bulunamadi();
}

/** Kiracisiz uc noktalar: oturumlar, davet kabulu, sinif kodu ile katilim. */
const SOGUMA_GUN = 30;

/** KVKK: hesap silme talebi ve veri disa aktarma (`/v1/hesap/ben/*`). Kod `123456`. `kvkk-engel` senaryosu sahip engeli doner. */
function kvkkMock(parcalar: string[], istek: Istek, d: Depo): Yanit {
  // Cerez `anahtar:senaryo` bicimindedir (abonelik mock'uyla ayni).
  const senaryo = istek.senaryo?.split(':').pop();
  const g = govdeNesnesi(istek.govde);
  const talepYaniti = (t: Kayit) => ({ talep: t });
  // Senaryo cerezi olan testler kendi talebini tutar (paralel testler birbirinin durumunu gormez).
  const silmeAnahtari = istek.senaryo?.split(':')[0] ?? '';
  const silme = (): Kayit | null => d.silmeler[silmeAnahtari] ?? null;
  if (parcalar.length === 1 && istek.yontem === 'GET') {
    return {
      durum: 200,
      govde: {
        kullanici: {
          id: MOCK_KULLANICI_ID,
          gorunen_ad: 'Deneme Kullanıcı',
          telefon_e164: '+905321234567',
          eposta: d.eposta.adres,
          eposta_dogrulandi: d.eposta.dogrulandi,
          dil: 'tr',
        },
        onay_gerekli: false,
        uyelikler: [],
        kurum_acma_acik: true,
        eposta_acik: true,
      },
    };
  }
  if (parcalar[1] === 'eposta' && istek.yontem === 'POST') {
    const adres = typeof g.eposta === 'string' ? g.eposta.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adres))
      return hata(400, 'dogrulama', 'İstek doğrulanamadı.');
    if (d.eposta.adres !== adres) d.eposta = { adres, dogrulandi: false };
    return {
      durum: 200,
      govde: { gonderildi: true, eposta: adres, eposta_dogrulandi: d.eposta.dogrulandi },
    };
  }
  if (parcalar.length === 1 && istek.yontem === 'PATCH') {
    const ad = typeof g.gorunen_ad === 'string' ? g.gorunen_ad.trim() : '';
    if (ad.length < 1) return hata(400, 'dogrulama', 'İstek doğrulanamadı.');
    return {
      durum: 200,
      govde: { gorunen_ad: ad, dil: 'tr', degisen_alanlar: ['gorunen_ad'] },
    };
  }
  if (parcalar[1] === 'verilerim' && istek.yontem === 'GET') {
    return {
      durum: 200,
      govde: {
        olusturuldu_at: simdi(),
        kullanici_id: MOCK_KULLANICI_ID,
        hesap: {
          id: MOCK_KULLANICI_ID,
          gorunen_ad: 'Deneme Kullanıcı',
          telefon_e164: '+905321234567',
          dil: 'tr',
        },
        bolumler: { uyelikler: [{ kurum_id: 'kurum-ege', rol: 'ogretmen' }], rizalar: [] },
        servisler: {
          motivasyon: { xp_ozeti: [] },
          bildirim: { cihazlar: [] },
          medya: { dosyalar: [] },
        },
        eksik_servisler: senaryo === 'kvkk-eksik' ? ['medya'] : [],
      },
    };
  }
  if (parcalar[1] !== 'silme-talebi') return bulunamadi();
  if (parcalar[2] === 'kod-gonder' && istek.yontem === 'POST') {
    return { durum: 200, govde: { gonderildi: true, gecerlilik_sn: 300 } };
  }
  if (istek.yontem === 'GET' && parcalar.length === 2) {
    return {
      durum: 200,
      govde: {
        talep: silme(),
        soguma_gun: SOGUMA_GUN,
        engeller:
          senaryo === 'kvkk-engel'
            ? [{ kurum_id: uid(), kurum_ad: 'Ege Işık Dershanesi', diger_uye_sayisi: 14 }]
            : [],
        // Senaryolar: `kvkk-eposta` = telefon ve e-posta, `kvkk-yalniz-eposta` = yalniz e-posta.
        dogrulama_yontemleri:
          senaryo === 'kvkk-eposta'
            ? ['otp', 'eposta_otp']
            : senaryo === 'kvkk-yalniz-eposta'
              ? ['eposta_otp']
              : ['otp'],
      },
    };
  }
  if (istek.yontem === 'POST' && parcalar.length === 2) {
    const dg = govdeNesnesi(g.dogrulama);
    const dogru = (dg.yontem === 'otp' || dg.yontem === 'eposta_otp') && dg.kod === '123456';
    if (!dogru) return hata(401, 'kod_gecersiz', 'Doğrulama başarısız.');
    if (senaryo === 'kvkk-engel') {
      return hata(409, 'kurum_sahibi_engeli', 'Kurumun tek sahibisiniz.', {
        kurumlar: [{ kurum_id: uid(), kurum_ad: 'Ege Işık Dershanesi', diger_uye_sayisi: 14 }],
      });
    }
    if (silme()?.durum === 'beklemede')
      return hata(409, 'silme_talebi_var', 'Zaten bekleyen bir talebiniz var.');
    d.silmeler[silmeAnahtari] = {
      id: uid(),
      durum: 'beklemede',
      talep_at: simdi(),
      planlanan_at: gunSonra(SOGUMA_GUN),
      geri_alindi_at: null,
      tamamlandi_at: null,
    };
    return { durum: 201, govde: talepYaniti(d.silmeler[silmeAnahtari]) };
  }
  if (istek.yontem === 'DELETE' && parcalar.length === 2) {
    const mevcut = silme();
    if (mevcut?.durum !== 'beklemede') return bulunamadi();
    const geriAlinan = { ...mevcut, durum: 'geri_alindi', geri_alindi_at: simdi() };
    d.silmeler[silmeAnahtari] = geriAlinan;
    return { durum: 200, govde: talepYaniti(geriAlinan) };
  }
  return bulunamadi();
}

/** `ortak.bransler` tohumu (migrations/0001_temel.sql). */
const MOCK_BRANSLER = [
  ['matematik', 'Matematik', 10],
  ['geometri', 'Geometri', 11],
  ['fizik', 'Fizik', 20],
  ['kimya', 'Kimya', 21],
  ['biyoloji', 'Biyoloji', 22],
  ['fen_bilimleri', 'Fen Bilimleri', 23],
  ['turkce', 'Türkçe', 30],
  ['edebiyat', 'Edebiyat', 31],
  ['tarih', 'Tarih', 40],
  ['inkilap_tarihi', 'İnkılap Tarihi', 41],
  ['cografya', 'Coğrafya', 42],
  ['sosyal_bilgiler', 'Sosyal Bilgiler', 43],
  ['felsefe', 'Felsefe', 44],
  ['din_kulturu', 'Din Kültürü', 45],
  ['ingilizce', 'İngilizce', 50],
  ['almanca', 'Almanca', 51],
  ['diger', 'Diğer', 999],
].map(([kod, ad, sira]) => ({ kod, ad, sira }));

/** Mock kurumlarda atamasi olan branslar (`GET /bransler?kurum_id=`). */
const MOCK_KURUM_BRANSLARI = ['matematik', 'fizik', 'kimya', 'biyoloji', 'turkce'];

function kiracisiz(parcalar: string[], istek: Istek): Yanit {
  const d = depo();
  const { yontem } = istek;
  const g = govdeNesnesi(istek.govde);

  if (parcalar[0] === 'ben') return kvkkMock(parcalar, istek, d);

  if (parcalar[0] === 'bransler' && yontem === 'GET') {
    // `kurum_id` verilirse yalniz kurumda kullanilabilen (atanmis / soru masasi olan) branslar.
    if (istek.sorgu.get('kurum_id')) {
      const kod = new Set<string | number | undefined>(MOCK_KURUM_BRANSLARI);
      return { durum: 200, govde: { bransler: MOCK_BRANSLER.filter((b) => kod.has(b.kod)) } };
    }
    return { durum: 200, govde: { bransler: MOCK_BRANSLER } };
  }

  if (parcalar[0] === 'oturumlar') {
    if (yontem === 'GET' && parcalar.length === 1) {
      // Tum oturumlar kapatildiktan sonra yeni giris yeni oturum demektir.
      if (d.oturumlar.length === 0) d.oturumlar = oturumlariKur();
      return { durum: 200, govde: { oturumlar: d.oturumlar } };
    }
    if (yontem === 'POST' && parcalar[1] === 'tumunu-kapat') {
      const haric = g.mevcut_haric === true;
      const once = d.oturumlar.length;
      d.oturumlar = haric ? d.oturumlar.filter((o) => o.bu_oturum === true) : [];
      return { durum: 200, govde: { kapatilan: once - d.oturumlar.length } };
    }
    if (yontem === 'DELETE' && parcalar[1]) {
      const sira = d.oturumlar.findIndex((o) => o.id === parcalar[1]);
      if (sira < 0) return bulunamadi();
      d.oturumlar.splice(sira, 1);
      return { durum: 200, govde: { sonlandirildi: true } };
    }
    return bulunamadi();
  }

  if (parcalar[0] === 'davetler' && parcalar[1] === 'onizle' && yontem === 'POST') {
    const belirtec = typeof g.belirtec === 'string' ? g.belirtec.trim() : '';
    if (belirtec.length < 20) return dogrulama();
    if (belirtec.startsWith('gecersiz')) {
      return hata(410, 'davet_gecersiz', 'Davet geçersiz, süresi dolmuş ya da kullanılmış.');
    }
    return {
      durum: 200,
      govde: { kurum_ad: 'Ege Işık Dershanesi', rol: 'ogretmen', hedef_ad: 'Elif Yılmaz' },
    };
  }

  if (parcalar[0] === 'davetler' && parcalar[1] === 'kabul' && yontem === 'POST') {
    const belirtec = typeof g.belirtec === 'string' ? g.belirtec.trim() : '';
    if (belirtec.length < 20) return dogrulama();
    if (belirtec.startsWith('gecersiz')) {
      return hata(410, 'davet_gecersiz', 'Davet geçersiz, süresi dolmuş ya da kullanılmış.');
    }
    if (belirtec.startsWith('zatenuye')) return hata(409, 'zaten_uye', 'Bu kurumda zaten üyesin.');
    // 16. ogrenci: kurumun plan siniri dolu (402 `plan_limiti`).
    if (belirtec.startsWith('limitdolu')) {
      return hata(402, 'plan_limiti', 'Kurumun öğrenci sınırı doldu.', {
        limit: 'max_ogrenci',
        mevcut: 15,
        ust_sinir: 15,
      });
    }
    const grupId = uid();
    return {
      durum: 200,
      govde: {
        davet_id: uid(),
        kurum_id: 'kurum-ege',
        uyelik_id: 'uyelik-ege-ogretmen',
        rol: 'ogretmen',
        grup_id: grupId,
        grup_uyesi_id: null,
      },
    };
  }

  if (parcalar[0] === 'sinif-kodu') {
    if (parcalar[1] === 'katil' && yontem === 'POST') {
      const kod = kodNormalle(typeof g.kod === 'string' ? g.kod : '');
      if (kod === 'MMMM2222') {
        return hata(
          429,
          'cok_fazla_istek',
          'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.',
        );
      }
      if (kod === 'ZATEN222') return hata(409, 'zaten_uye', 'Bu kurumda zaten üyesin.');
      for (const [kurumId, k] of Object.entries(tumKurumlar())) {
        for (const grup of k.gruplar) {
          const satir = k.kodlar[grup.id];
          if (!satir?.aktif || satir.kod !== kod || grup.durum !== 'aktif') continue;
          const liste = (k.istekler[grup.id] ??= []);
          const mevcutIstek = liste.find(
            (i) => i.kullanici_id === MOCK_KULLANICI_ID && i.durum === 'bekliyor',
          );
          if (mevcutIstek) return { durum: 200, govde: ownGorunum(kurumId, k, mevcutIstek) };
          const yeni = {
            id: uid(),
            grup_id: grup.id,
            kullanici_id: MOCK_KULLANICI_ID,
            gorunen_ad: 'Elif Yılmaz',
            durum: 'bekliyor',
            karar_veren_id: null,
            karar_at: null,
            created_at: simdi(),
          };
          liste.unshift(yeni);
          return { durum: 201, govde: ownGorunum(kurumId, k, yeni) };
        }
      }
      return hata(410, 'kod_gecersiz', 'Kod geçersiz ya da süresi dolmuş.');
    }
    if (parcalar[1] === 'istekler') {
      if (yontem === 'GET' && parcalar.length === 2) {
        const durum = istek.sorgu.get('durum') ?? 'bekliyor';
        const liste = istekleriBul(tumDepo(), MOCK_KULLANICI_ID).filter((i) => i.durum === durum);
        return { durum: 200, govde: { istekler: liste } };
      }
      if (yontem === 'POST' && parcalar[3] === 'iptal') {
        for (const k of Object.values(tumDepo().kurumlar)) {
          for (const liste of Object.values(k.istekler)) {
            const i = liste.find(
              (x) => x.id === parcalar[2] && x.kullanici_id === MOCK_KULLANICI_ID,
            );
            if (!i) continue;
            if (i.durum === 'iptal') return { durum: 200, govde: { id: i.id, durum: 'iptal' } };
            if (i.durum !== 'bekliyor')
              return hata(409, 'istek_beklemiyor', 'Bu istek karara bağlanmış.');
            i.durum = 'iptal';
            return { durum: 200, govde: { id: i.id, durum: 'iptal' } };
          }
        }
        return bulunamadi();
      }
    }
  }
  return bulunamadi();
}

/** Sinif kodu aramasi tum deneme kurumlarini kapsar (henuz acilmamis olanlar dahil). */
function tumKurumlar(): Record<string, KurumDurumu> {
  for (const kurumId of Object.keys(KURUM_ADLARI)) kurum(kurumId);
  return depo().kurumlar;
}
function tumDepo(): Depo {
  tumKurumlar();
  return depo();
}

function ownGorunum(kurumId: string, k: KurumDurumu, i: Kayit): Kayit {
  const grup = k.gruplar.find((x) => x.id === i.grup_id);
  return {
    id: i.id,
    kurum_id: kurumId,
    kurum_ad: KURUM_ADLARI[kurumId] ?? null,
    grup_id: i.grup_id,
    grup_ad: grup?.ad ?? null,
    durum: i.durum,
    karar_at: i.karar_at,
    created_at: i.created_at,
  };
}

/**
 * Kurum olusturma (onboarding). Mock kurum kimlikleri sabit oldugu icin yeni kurum, `kurum-kuzey`in
 * deneme verisini yeni adla kullanir; kimlik mock'u (`kimlik/mock.ts`) yeni uyeligi `mockYeniKurumKaydet`
 * ile oturuma ekler.
 */
function kurumOlustur(govde: unknown): Yanit {
  const g = govdeNesnesi(govde);
  const ad = typeof g.ad === 'string' ? g.ad.trim() : '';
  if (ad.length === 0 || ad.length > 200) return dogrulama('Kurum adı geçersiz.');
  if (g.tur !== 'bireysel' && g.tur !== 'ekip' && g.tur !== 'kurum') {
    return dogrulama('Kurum türü geçersiz.');
  }
  const uyelikId = `uyelik-yeni-${rastgele(10, 'abcdefghjkmnpqrstuvwxyz23456789')}`;
  mockYeniKurumKaydet({ uyelikId, kurumAd: ad, kurumTur: g.tur });
  return {
    durum: 201,
    govde: {
      kurum: {
        id: YENI_KURUM_KIMLIGI,
        ad,
        tur: g.tur,
        kisa_ad: null,
        saat_dilimi: typeof g.saat_dilimi === 'string' ? g.saat_dilimi : 'Europe/Istanbul',
        durum: 'aktif',
        ayarlar: {},
        surum: 1,
        created_at: simdi(),
      },
      uyelikler: [
        {
          uyelik_id: uyelikId,
          kurum_id: YENI_KURUM_KIMLIGI,
          kurum_ad: ad,
          kurum_tur: g.tur,
          rol: 'sahip',
          durum: 'aktif',
          sube_id: null,
        },
      ],
    },
  };
}

export function hesapMock(istek: Istek): Yanit {
  const parcalar = istek.yol.split('/');
  // Abonelik senaryosu `limit-dolu`: yeni ogrenci daveti 402 `plan_limiti` doner.
  if (
    istek.yontem === 'POST' &&
    parcalar[0] === 'kurumlar' &&
    parcalar[1] === 'kurum-kuzey' &&
    parcalar[2] === 'davetler' &&
    parcalar.length === 3 &&
    govdeNesnesi(istek.govde).rol === 'ogrenci'
  ) {
    const doldu = mockOgrenciLimitiDolu(istek.senaryo);
    if (doldu) return hata(402, 'plan_limiti', 'Kurumun öğrenci sınırı doldu.', doldu);
  }
  if (istek.yontem === 'POST' && istek.yol === 'kurumlar') return kurumOlustur(istek.govde);
  if (parcalar[0] === 'kurumlar' && parcalar[1]) {
    if (!(parcalar[1] in KURUM_ADLARI)) return bulunamadi();
    return kurumdaIsle(parcalar[1], parcalar.slice(2), istek);
  }
  return kiracisiz(parcalar, istek);
}
import { mockOgrenciLimitiDolu } from './abonelik-mock';
import { duyuruEkDeposu } from './duyuru-ek-mock';
import { mockSimdi } from './mock-zaman';
import { mockYeniKurumKaydet, YENI_KURUM_KIMLIGI } from './yeni-kurum-mock';
import { YOGUN_OGRENCI_SAYISI, yogunDepoOnegi, yogunMu } from './yogun-senaryo';
