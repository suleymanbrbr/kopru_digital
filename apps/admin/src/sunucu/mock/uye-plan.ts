import { PLANLAR } from './abonelik';
import type { MockKurum } from './durum';
import { durum, sabitUuid } from './durum';
import type { MockYanit } from './yanit';
import { dogrulamaHatasi, hata } from './yanit';

/**
 * Kurum uyeleri (`GET /platform/kurumlar/:id/uyelikler`) ve plan katalogu
 * (`GET /platform/planlar`, `PATCH /platform/planlar/:kod/magaza-urun-kodlari`) mock'u.
 */

const AD = ['Ayşe', 'Mehmet', 'Elif', 'Can', 'Zeynep', 'Burak', 'Selin', 'Emre', 'Derya', 'Kerem'];
const SOYAD = ['Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Aydın', 'Öztürk', 'Arslan'];
const ROL_SIRASI = ['sahip', 'yonetici', 'ogretmen', 'ogrenci', 'veli'] as const;

interface MockUye {
  uyelik_id: string;
  kullanici_id: string;
  rol: string;
  durum: string;
  gorunen_ad: string;
  telefon_maskeli: string | null;
  eposta_maskeli: string | null;
  created_at: string;
}

function uyeleriUret(k: MockKurum): MockUye[] {
  const kurumNo = durum().kurumlar.indexOf(k) + 1;
  const uyeler: MockUye[] = [];
  let n = 0;
  const ekle = (rol: string, uyeDurum: string, kullaniciId?: string) => {
    n += 1;
    const ad = `${AD[(n + kurumNo) % AD.length]} ${SOYAD[(n * 3 + kurumNo) % SOYAD.length]}`;
    uyeler.push({
      uyelik_id: sabitUuid('700', kurumNo * 1000 + n),
      kullanici_id: kullaniciId ?? sabitUuid('800', kurumNo * 1000 + n),
      rol,
      durum: uyeDurum,
      gorunen_ad: ad,
      telefon_maskeli: `+90 5${String(30 + (n % 9))}*** ** ${String(10 + (n % 80))}`,
      eposta_maskeli: null,
      created_at: new Date(Date.UTC(2026, 0, 6 + n, 10, 0)).toISOString(),
    });
  };
  for (const rol of ROL_SIRASI) {
    const adet = k.roller[rol] ?? 0;
    for (let i = 0; i < adet; i++) {
      ekle(rol, 'aktif', rol === 'sahip' && i === 0 ? k.sahip.kullanici_id : undefined);
    }
  }
  for (let i = 0; i < k.diger; i++) ekle('ogrenci', i % 2 === 0 ? 'davetli' : 'ayrildi');
  // Listeler yeniden eskiye (UUIDv7 azalan) gelir.
  return uyeler.reverse();
}

/** Kurumun aktif uyesi (taklit hedefi dogrulamasi); yoksa `undefined`. */
export function aktifUyeBul(k: MockKurum, kullaniciId: string): MockUye | undefined {
  return uyeleriUret(k).find((u) => u.kullanici_id === kullaniciId && u.durum === 'aktif');
}

export function uyelikleriListele(k: MockKurum, sorgu: URLSearchParams): MockYanit {
  const limit = Math.min(200, Math.max(1, Number(sorgu.get('limit') ?? 50)));
  const bas = Number(sorgu.get('imlec') ?? 0) || 0;
  const rol = sorgu.get('rol');
  const uyelikDurum = sorgu.get('durum');
  const ad = (sorgu.get('ad') ?? '').toLocaleLowerCase('tr');
  const sonuc = uyeleriUret(k).filter(
    (u) =>
      (!rol || u.rol === rol) &&
      (!uyelikDurum || u.durum === uyelikDurum) &&
      (!ad || u.gorunen_ad.toLocaleLowerCase('tr').includes(ad)),
  );
  return {
    durum: 200,
    govde: {
      uyelikler: sonuc.slice(bas, bas + limit),
      sonraki_imlec: bas + limit < sonuc.length ? String(bas + limit) : null,
    },
  };
}

function planlariUret() {
  const kodlar = durum().planMagazaKodlari;
  const surumler = [
    ...Object.keys(PLANLAR).map((kod) => ({ kod, surum: kod === 'ekip' ? 2 : 1, aktif: true })),
    { kod: 'ekip', surum: 1, aktif: false },
  ];
  return surumler.map(({ kod, surum, aktif }) => {
    const p = PLANLAR[kod];
    const magaza = kodlar[kod];
    return {
      id: sabitUuid('600', kod.length * 10 + surum),
      kod,
      surum,
      aktif,
      ad: p?.ad ?? kod,
      kurum_turu: p?.kurum_turu ?? 'kurum',
      aylik_fiyat_kurus: aktif ? (p?.aylik ?? 0) : (p?.aylik ?? 0) - 10000,
      yillik_fiyat_kurus: p?.yillik ?? null,
      kdv_orani: 20,
      limitler: {
        max_ogrenci: kod === 'kurum' ? 500 : 60,
        max_ogretmen: kod === 'kurum' ? 40 : 5,
        max_sube: 1,
        medya_kota_bayt: 53687091200,
        sms_aylik: 0,
        soru_aylik_ogrenci: -1,
      },
      moduller: ['yoklama', 'odev'],
      magaza_urun_kodlari:
        magaza && (magaza.apple || magaza.google)
          ? {
              ...(magaza.apple ? { apple: magaza.apple } : {}),
              ...(magaza.google ? { google: magaza.google } : {}),
            }
          : null,
      created_at: new Date(Date.UTC(2026, 5, surum, 9, 0)).toISOString(),
    };
  });
}

export const planlariListele = (): MockYanit => ({
  durum: 200,
  govde: { planlar: planlariUret() },
});

const URUN_KODU = /^[A-Za-z0-9._:-]{3,200}$/;

/** `denetle` geri cagrisi: (eylem, neden, ayrinti). */
export function magazaKodlariniAyarla(
  kod: string,
  g: Record<string, unknown>,
  neden: string,
  denetle: (eylem: string, neden: string, ayrinti: Record<string, unknown>) => void,
): MockYanit {
  if (!(kod in PLANLAR)) return hata(404, 'bulunamadi', 'Plan bulunamadı.');
  const alanlar: { path: string; message: string }[] = [];
  for (const m of ['apple', 'google'] as const) {
    const d = g[m];
    if (d !== undefined && d !== null && (typeof d !== 'string' || !URUN_KODU.test(d.trim()))) {
      alanlar.push({ path: m, message: 'Ürün kodu geçersiz (harf, rakam ve . _ : -).' });
    }
  }
  if (alanlar.length > 0) return dogrulamaHatasi(...alanlar);
  if (g.apple === undefined && g.google === undefined) {
    return dogrulamaHatasi({ path: 'apple', message: 'apple ya da google verin.' });
  }
  const guncel = { ...durum().planMagazaKodlari[kod] };
  const ayrinti: Record<string, unknown> = { plan_kodu: kod };
  for (const m of ['apple', 'google'] as const) {
    const d = g[m];
    if (d === undefined) continue;
    ayrinti[m] = d;
    if (d === null) guncel[m] = '';
    else if (typeof d === 'string') {
      const deger = d.trim();
      const baska = Object.entries(durum().planMagazaKodlari).find(
        ([k, v]) => k !== kod && v[m] === deger,
      );
      if (baska) {
        return hata(409, 'conflict', `Bu ürün kodu başka bir planda kullanılıyor (${baska[0]}).`);
      }
      guncel[m] = deger;
    }
  }
  durum().planMagazaKodlari[kod] = guncel;
  denetle('platform.plan_magaza_kodlari', neden, ayrinti);
  return {
    durum: 200,
    govde: { planlar: planlariUret().filter((p) => p.kod === kod) },
  };
}
