import { z } from 'zod';

import type { ModulKodu } from './moduller.js';

/**
 * Rol -> izin -> kapsam sozlugu (ADR 0004). Tek dogruluk kaynagi bu dosyadir:
 *  - api, migrate sirasinda `hesap.roller / izinler / rol_izinleri` tablolarini bundan esitler,
 *  - servisler izin kararini bu sabitten verir (veritabani sorgusu yapmaz).
 * Degisiklik `IZIN_SOZLUGU_SURUMU` (JWT `pv` claim'i) degerini artirir.
 */
export const IZIN_SOZLUGU_SURUMU = 15;

export const ROLLER = ['sahip', 'yonetici', 'ogretmen', 'ogrenci', 'veli'] as const;
export const RolSema = z.enum(ROLLER);
export type Rol = z.infer<typeof RolSema>;

/** Genislik sirasiyla: kendi < grup < sube < kurum. */
export const KAPSAMLAR = ['kendi', 'grup', 'sube', 'kurum'] as const;
export const KapsamSema = z.enum(KAPSAMLAR);
export type Kapsam = z.infer<typeof KapsamSema>;

/** Izin anahtari -> ait oldugu modul (null: cekirdek, kapatilamaz) ve aciklama. */
export const IZINLER = {
  'kurum.oku': { modul: null, aciklama: 'Kurum temel bilgilerini görme' },
  'kurum.ayar.yaz': { modul: null, aciklama: 'Kurum bilgilerini ve görünümünü düzenleme' },
  'kurum.kapat': { modul: null, aciklama: 'Kurumu kapatma' },
  'uyelik.oku': { modul: null, aciklama: 'Üyeleri listeleme' },
  'uyelik.yaz': { modul: null, aciklama: 'Üyelik ekleme, rol ve durum değiştirme' },
  'ogrenci.profil.oku': {
    modul: null,
    aciklama: 'Öğrenci profilini (hedef sınav, notlar, 18 yaş altı bayrağı, maskeli telefon) görme',
  },
  'ogrenci.profil.yaz': {
    modul: null,
    aciklama: 'Öğrenci profilini (hedef sınav, notlar, 18 yaş altı bayrağı) düzenleme',
  },
  'rol.yonet': { modul: null, aciklama: 'Sahip ve yönetici atama' },
  'kademe.oku': { modul: null, aciklama: 'Kademeleri görme' },
  'kademe.yaz': { modul: null, aciklama: 'Kademe ekleme ve düzenleme' },
  'grup.oku': { modul: null, aciklama: 'Grupları görme' },
  'grup.yaz': { modul: null, aciklama: 'Grup ve atama yönetimi' },
  'davet.yaz': { modul: null, aciklama: 'Davet oluşturma' },
  'modul.ayar.oku': { modul: null, aciklama: 'Modül ayarlarını görme' },
  'modul.ayar.yaz': { modul: null, aciklama: 'Modülleri açıp kapatma' },
  'rapor.oku': {
    modul: null,
    aciklama: 'Yönetici paneli göstergelerini ve kurum raporlarını görme, Excel dışa aktarma',
  },
  'mufredat.oku': { modul: null, aciklama: 'Müfredat kütüphanesini görme' },
  'mufredat.konu.yaz': { modul: null, aciklama: 'Kuruma özel müfredat konusu ekleme ve düzenleme' },
  'takvim.oku': { modul: 'takvim', aciklama: 'Ders takvimini görme' },
  'takvim.yaz': { modul: 'takvim', aciklama: 'Ders planlama ve düzenleme' },
  'yoklama.oku': { modul: 'yoklama', aciklama: 'Yoklamayı görme' },
  'yoklama.yaz': { modul: 'yoklama', aciklama: 'Yoklama alma' },
  'geri_bildirim.ver': { modul: 'geri_bildirim', aciklama: 'Derse geri bildirim verme' },
  'geri_bildirim.oku': {
    modul: 'geri_bildirim',
    aciklama: 'Ders sonu geri bildirimlerini ve oranlarını görme',
  },
  'kayit.oku': { modul: 'kayitlar', aciklama: 'Ders kayıt ve materyallerini görme' },
  'kayit.yaz': { modul: 'kayitlar', aciklama: 'Ders kayıt ve materyali ekleme' },
  'finans.oku': { modul: 'finans', aciklama: 'Kredi ve bakiye bilgisini görme' },
  'finans.tahsilat.yaz': { modul: 'finans', aciklama: 'Tahsilat ve paket satışı kaydetme' },
  'finans.paket.yaz': {
    modul: 'finans',
    aciklama: 'Paket şablonu, ücret tarifesi, kredi politikası ve finans ayarı düzenleme',
  },
  'odev.oku': { modul: 'odev', aciklama: 'Ödevleri görme' },
  'odev.ver': { modul: 'odev', aciklama: 'Ödev verme' },
  'odev.teslim': { modul: 'odev', aciklama: 'Ödev teslim etme' },
  'odev.incele': { modul: 'odev', aciklama: 'Teslim edilen ödevi inceleme' },
  'plan.oku': { modul: 'haftalik_plan', aciklama: 'Haftalık planı görme' },
  'plan.gorev.yaz': {
    modul: 'haftalik_plan',
    aciklama: 'Haftalık plan, plan görevi ve şablon oluşturma, düzenleme (hedefler)',
  },
  'plan.gerceklesen.yaz': {
    modul: 'haftalik_plan',
    aciklama: 'Plan görevinin gerçekleşen miktarını girme ve görevi devretme (yalnız öğrenci)',
  },
  // Gunluk soru takibi (kocluk): ayri modul kodu yoktur, cekirdek izinlerdir (docs/schema/api.md).
  'gunluk_soru.yaz': {
    modul: null,
    aciklama: 'Günlük soru kaydı girme, aynı gün düzeltme ve silme (yalnız öğrenci)',
  },
  'gunluk_soru.oku': {
    modul: null,
    aciklama: 'Günlük soru kayıtlarını, konu analizini ve haftalık özeti görme',
  },
  // Ogretmen degerlendirmeleri ve kocluk gorunumu: cekirdek izinler (docs/schema/api.md). Ogrenci yalniz
  // kendisine gorunur olanlari okur; `kocluk.oku` personele ozgudur.
  'degerlendirme.yaz': {
    modul: null,
    aciklama: 'Öğrenci hakkında değerlendirme yazma, düzenleme (yazar, 7 gün) ve geri çekme',
  },
  'degerlendirme.oku': {
    modul: null,
    aciklama: 'Öğrenci değerlendirmelerini görme (öğrenci yalnız kendisine görünür olanları)',
  },
  'kaynak_onerisi.yaz': { modul: null, aciklama: 'Öğrenciye kaynak önerme ve geri çekme' },
  'kaynak_onerisi.oku': {
    modul: null,
    aciklama: 'Önerilen kaynakları görme (öğrenci yalnız kendisine önerilenleri)',
  },
  'kocluk.oku': { modul: null, aciklama: 'Öğrenci koçluk görünümü ve değerlendirme hatırlatması' },
  'kaynak_kitap.oku': { modul: null, aciklama: 'Kaynak kitap ve test listesini görme' },
  'kaynak_kitap.yaz': { modul: null, aciklama: 'Kaynak kitap ve test tanımlama, düzenleme' },
  'deneme.oku': { modul: 'deneme', aciklama: 'Deneme sonuçlarını görme' },
  'deneme.yaz': { modul: 'deneme', aciklama: 'Deneme sonucu girme' },
  'soru.sor': { modul: 'soru_sor', aciklama: 'Soru sorma' },
  'soru.cevapla': { modul: 'soru_sor', aciklama: 'Soruları cevaplama' },
  'soru.yonet': {
    modul: 'soru_sor',
    aciklama:
      'Soru masaları, kota ayarları, kurumdaki tüm soru yazışmaları, uygunsuz içerik bildirimleri ve ölçüm',
  },
  'oyunlastirma.oku': { modul: 'oyunlastirma', aciklama: 'XP, seri ve rozetleri görme' },
  // Motivasyon yazma islemleri (surum 13): onceden rol + kapsamla karar veriliyordu, simdi sozlukte.
  'oyunlastirma.yaz': {
    modul: 'oyunlastirma',
    aciklama:
      'Kendi odak oturumunu, karakterini, kozmetiklerini ve rozet vitrinini yönetme (yalnız öğrenci)',
  },
  'oyunlastirma.yildiz.ver': {
    modul: 'oyunlastirma',
    aciklama: 'Haftanın yıldızı seçme (öğretmen atandığı grupta, yönetim kurumda)',
  },
  'oyunlastirma.seri.duraklat': {
    modul: 'oyunlastirma',
    aciklama: 'Grup için seri duraklatması başlatma, görme ve iptal etme',
  },
  'duyuru.oku': { modul: 'duyuru', aciklama: 'Duyuruları görme' },
  'duyuru.yaz': { modul: 'duyuru', aciklama: 'Duyuru yazma' },
  // Abonelik yalniz sahibindir; askida/sona_erdi kurumda da (kontrol sirasi adim 4 muafiyeti) calisir.
  'abonelik.oku': { modul: null, aciklama: 'Abonelik, plan ve kullanım durumunu görme' },
  'abonelik.yonet': {
    modul: null,
    aciklama: 'Fatura bilgisi, otomatik yenileme iptali ve plan değiştirme',
  },
} as const satisfies Record<string, { modul: ModulKodu | null; aciklama: string }>;

export type IzinKodu = keyof typeof IZINLER;
export const IZIN_KODLARI = Object.keys(IZINLER) as IzinKodu[];
export const IzinKoduSema = z.enum(IZIN_KODLARI as [IzinKodu, ...IzinKodu[]]);

type Esleme = Partial<Record<IzinKodu, Kapsam>>;

/** Verilen izinlerin hepsine ayni kapsami atar. */
const hepsi = (kapsam: Kapsam, haric: IzinKodu[] = []): Esleme =>
  Object.fromEntries(IZIN_KODLARI.filter((k) => !haric.includes(k)).map((k) => [k, kapsam]));

/**
 * Rol -> izin -> en genis kapsam. Kapsam kisitlari daralir: `kurum` izni `sube`/`grup`/`kendi`yi kapsar.
 * `sube` kapsamli rol: yonetici uyeliginin `sube_id` dolu ise uygulanir (uyelik daraltir).
 */
export const ROL_IZINLERI: Record<Rol, Esleme> = {
  // Gerceklesen yalniz ogrencinin kendi girisidir: sahip/yonetici de yazamaz.
  sahip: hepsi('kurum', ['plan.gerceklesen.yaz', 'gunluk_soru.yaz', 'oyunlastirma.yaz']),
  yonetici: hepsi('kurum', [
    'rol.yonet',
    'kurum.kapat',
    'plan.gerceklesen.yaz',
    'gunluk_soru.yaz',
    'oyunlastirma.yaz',
    'abonelik.oku',
    'abonelik.yonet',
  ]),
  ogretmen: {
    'kurum.oku': 'kurum',
    'uyelik.oku': 'grup',
    // Ogretmen atandigi gruplardaki ogrencinin profilini gorur ve duzenler (kapsam sunucuda zorlanir).
    'ogrenci.profil.oku': 'grup',
    'ogrenci.profil.yaz': 'grup',
    'kademe.oku': 'kurum',
    'grup.oku': 'grup',
    // Ogretmen yalniz atandigi gruba ogrenci davet eder (kapsam sunucuda zorlanir).
    'davet.yaz': 'grup',
    'modul.ayar.oku': 'kurum',
    // Ogretmen paneli yalniz atandigi gruplar icin gorur (kapsam sunucuda zorlanir).
    'rapor.oku': 'grup',
    'mufredat.oku': 'kurum',
    'mufredat.konu.yaz': 'grup',
    'takvim.oku': 'grup',
    'takvim.yaz': 'grup',
    'yoklama.oku': 'grup',
    'yoklama.yaz': 'grup',
    'geri_bildirim.oku': 'grup',
    'kayit.oku': 'grup',
    'kayit.yaz': 'grup',
    // Ogretmen kendi ogrencilerinde paket satar ve tahsilat alir; sablon/tarife/politika yonetemez.
    'finans.oku': 'grup',
    'finans.tahsilat.yaz': 'grup',
    'odev.oku': 'grup',
    'odev.ver': 'grup',
    'odev.incele': 'grup',
    'plan.oku': 'grup',
    'plan.gorev.yaz': 'grup',
    'deneme.oku': 'grup',
    'deneme.yaz': 'grup',
    'gunluk_soru.oku': 'grup',
    'degerlendirme.yaz': 'grup',
    'degerlendirme.oku': 'grup',
    'kaynak_onerisi.yaz': 'grup',
    'kaynak_onerisi.oku': 'grup',
    'kocluk.oku': 'grup',
    // Ogretmen kaynak kitabi kendi adina tanimlar; baskasinin kitabini degistiremez (uygulama).
    'kaynak_kitap.oku': 'kurum',
    'kaynak_kitap.yaz': 'grup',
    'soru.cevapla': 'grup',
    // Ogretmen atandigi gruplardaki ogrencinin motivasyon ozetini (seviye, beceriler, seri) gorur.
    'oyunlastirma.oku': 'grup',
    'oyunlastirma.yildiz.ver': 'grup',
    'oyunlastirma.seri.duraklat': 'grup',
    'duyuru.oku': 'kurum',
    'duyuru.yaz': 'grup',
  },
  ogrenci: {
    'kurum.oku': 'kurum',
    'uyelik.oku': 'kendi',
    // Ogrenci yalniz uyesi oldugu gruplarin kademelerini gorur (baska kademelerin adlari kurum ici bilgi).
    'kademe.oku': 'kendi',
    'grup.oku': 'kendi',
    'modul.ayar.oku': 'kurum',
    'mufredat.oku': 'kurum',
    'takvim.oku': 'kendi',
    'yoklama.oku': 'kendi',
    'geri_bildirim.ver': 'kendi',
    'kayit.oku': 'kendi',
    'finans.oku': 'kendi',
    'odev.oku': 'kendi',
    'odev.teslim': 'kendi',
    'plan.oku': 'kendi',
    'plan.gerceklesen.yaz': 'kendi',
    'deneme.oku': 'kendi',
    'deneme.yaz': 'kendi',
    'gunluk_soru.yaz': 'kendi',
    'gunluk_soru.oku': 'kendi',
    // Ogrenci yalniz kendisine gorunur degerlendirmeleri ve onerilen kaynaklari okur (sunucuda ayrica suzulur).
    'degerlendirme.oku': 'kendi',
    'kaynak_onerisi.oku': 'kendi',
    'kaynak_kitap.oku': 'kurum',
    'soru.sor': 'kendi',
    'oyunlastirma.oku': 'kendi',
    'oyunlastirma.yaz': 'kendi',
    'duyuru.oku': 'kurum',
  },
  // Faz 1'de veli arayuzu ve uc noktasi yok; yalnizca temel erisim.
  veli: {
    'kurum.oku': 'kurum',
    'uyelik.oku': 'kendi',
    'mufredat.oku': 'kurum',
  },
};

const kapsamSirasi: Record<Kapsam, number> = { kendi: 0, grup: 1, sube: 2, kurum: 3 };

/** `a` kapsami `b` kapsamindan en az ayni genislikte mi? */
export function kapsamYeterli(a: Kapsam, b: Kapsam): boolean {
  return kapsamSirasi[a] >= kapsamSirasi[b];
}

/** Rolun izin icin sahip oldugu kapsam; izin yoksa `null`. */
export function izinKapsami(rol: Rol, izin: IzinKodu): Kapsam | null {
  return ROL_IZINLERI[rol][izin] ?? null;
}

/** Izin verilmis ve kapsam `enAz` kadar genis mi? */
export function izinVarMi(rol: Rol, izin: IzinKodu, enAz: Kapsam = 'kendi'): boolean {
  const kapsam = izinKapsami(rol, izin);
  return kapsam !== null && kapsamYeterli(kapsam, enAz);
}

/** Izne ait modul kodu (cekirdek izinler icin null). */
export function izinModulu(izin: IzinKodu): ModulKodu | null {
  return IZINLER[izin].modul;
}

export const ROL_ADLARI: Record<Rol, string> = {
  sahip: 'Sahip',
  yonetici: 'Yönetici',
  ogretmen: 'Öğretmen',
  ogrenci: 'Öğrenci',
  veli: 'Veli',
};
