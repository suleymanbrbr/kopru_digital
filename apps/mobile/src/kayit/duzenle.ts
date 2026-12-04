import type { KaynakDetayi, KaynakGuncelleGirdisi } from '../api/kayitTipleri';
import { bugunTarihi, yerelDenUtc, yerelTarih } from '../lib/saat';
import { baglantiyiCoz } from './saglayici';

export interface KaynakFormu {
  baslik: string;
  url: string;
  parola: string;
  /** Kurum yerel gunu `YYYY-MM-DD`; bos: suresiz. */
  sonErisim: string;
  /** `secili_ogrenciler` ise mobilde degistirilemez; deger yok sayilir. */
  gorunurluk: 'grup' | 'ogretmen';
}

export type KaynakFormHatasi = 'baslik' | 'url' | 'tarihGecmis';

export function kaynakFormuOlustur(k: KaynakDetayi, tz: string): KaynakFormu {
  return {
    baslik: k.baslik,
    url: k.url,
    parola: k.parola ?? '',
    sonErisim: k.gecerlilikBitis ? yerelTarih(k.gecerlilikBitis, tz) : '',
    gorunurluk: k.gorunurluk === 'ogretmen' ? 'ogretmen' : 'grup',
  };
}

/**
 * Formu ile okunan kaynak arasindaki farki PATCH govdesine cevirir; yalniz degisen alanlar gider.
 * Gecersizse hata kodu, degisiklik yoksa bos nesne doner.
 */
export function kaynakFarki(
  k: KaynakDetayi,
  f: KaynakFormu,
  tz: string,
  simdi: number = Date.now(),
): { hata: KaynakFormHatasi } | { girdi: KaynakGuncelleGirdisi } {
  const girdi: KaynakGuncelleGirdisi = {};
  const baslik = f.baslik.trim();
  if (baslik === '') return { hata: 'baslik' };
  if (baslik !== k.baslik) girdi.baslik = baslik;

  if (f.url.trim() !== k.url) {
    const c = baglantiyiCoz(f.url);
    if (!c.gecerli) return { hata: 'url' };
    if (c.url !== k.url) girdi.url = c.url;
  }

  if (f.parola !== (k.parola ?? '')) girdi.parola = f.parola.trim() === '' ? null : f.parola.trim();

  const ilkTarih = k.gecerlilikBitis ? yerelTarih(k.gecerlilikBitis, tz) : '';
  if (f.sonErisim !== ilkTarih) {
    if (f.sonErisim !== '' && f.sonErisim < bugunTarihi(tz, simdi)) return { hata: 'tarihGecmis' };
    girdi.gecerlilikBitis = f.sonErisim === '' ? null : yerelDenUtc(f.sonErisim, '23:59', tz);
  }

  // Secili ogrenciler mobilde duzenlenmez: gorunurluk o durumda hic gonderilmez.
  if (k.gorunurluk !== 'secili_ogrenciler' && f.gorunurluk !== k.gorunurluk) {
    girdi.gorunurluk = f.gorunurluk;
  }
  return { girdi };
}
