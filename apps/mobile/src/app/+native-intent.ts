import { davetYolunaCevir } from '../davet/baglanti';

/** Sistem baglantilarini (evrensel baglanti dahil) uygulama yoluna cevirir; bkz. `davet/baglanti.ts`. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return davetYolunaCevir(path);
}
