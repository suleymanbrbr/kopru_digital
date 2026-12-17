import { KatalogKoduSema } from '@kopru/contracts';
import { createDb } from '@kopru/service-kit';

import { loadServiceEnv } from './config.js';
import {
  MUFREDAT_KATALOGLARI,
  mufredatDosyaYolu,
  mufredatDosyasiOku,
  type MufredatDosyasi,
} from './mufredat-veri.js';
import { mufredatTaslakYukle } from './sistem/mufredat-yukle.js';

/**
 * Katalog dosyalarindan TASLAK mufredat surumu uretir (yayinlamaz). Kullanim:
 *   pnpm --filter @kopru/api mufredat:yukle -- <lgs|tyt|ayt|ydt|okul|hepsi> [--kuru] [--dosya <yol>]
 * `DATABASE_SISTEM_URL` (api_sistem) gerekir. Idempotent: taslakta/son yayinli surumde olan konular atlanir.
 * `--kuru`: veritabanina yazmaz, eklenecek konu sayilarini yazar. Yayin: admin > Mufredat editoru.
 */
const args = process.argv.slice(2).filter((a) => a !== '--');
const kuru = args.includes('--kuru');
const dosyaIndex = args.indexOf('--dosya');
const dosyaYolu = dosyaIndex >= 0 ? args[dosyaIndex + 1] : undefined;
const hedef = args.find((a, i) => !a.startsWith('--') && (dosyaIndex < 0 || i !== dosyaIndex + 1));

const kullanim = () => {
  console.error(
    'Kullanım: pnpm --filter @kopru/api mufredat:yukle -- <lgs|tyt|ayt|ydt|okul|hepsi> [--kuru] [--dosya <yol>]',
  );
  process.exit(2);
};
if (!hedef) kullanim();

let isler: { dosya: string | URL; ad: string; veri: MufredatDosyasi }[];
try {
  if (dosyaYolu) {
    isler = [{ dosya: dosyaYolu, ad: dosyaYolu, veri: mufredatDosyasiOku(dosyaYolu) }];
  } else {
    const kodlar = hedef === 'hepsi' ? MUFREDAT_KATALOGLARI : [KatalogKoduSema.parse(hedef)];
    isler = kodlar.map((k) => ({
      dosya: mufredatDosyaYolu(k),
      ad: `mufredat/${k}.json`,
      veri: mufredatDosyasiOku(mufredatDosyaYolu(k)),
    }));
  }
} catch (e) {
  console.error(`Katalog dosyası okunamadı: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}

const env = loadServiceEnv();
if (!env.DATABASE_SISTEM_URL) {
  console.error('DATABASE_SISTEM_URL (api_sistem) tanımlı değil.');
  process.exit(2);
}

const db = createDb({ url: env.DATABASE_SISTEM_URL, max: 2 });
try {
  for (const is of isler) {
    const r = await mufredatTaslakYukle(db, is.veri, { dosyaAdi: is.ad, kuru });
    const f = (s: { unite: number; konu: number; alt_konu: number }) =>
      `${String(s.unite)} ünite / ${String(s.konu)} konu / ${String(s.alt_konu)} alt konu`;
    console.log(`[${r.katalog_kodu}] ${is.ad}${kuru ? ' (kuru çalışma)' : ''}`);
    console.log(`  dosyada : ${f(r.dosyada)}`);
    console.log(`  zaten var: ${f(r.mevcut)}`);
    console.log(
      r.taslak_surum_no === null
        ? '  eklenen : yok (değişiklik yok, taslak açılmadı)'
        : `  eklenen : ${f(r.eklenen)} -> taslak sürüm ${String(r.taslak_surum_no)}${r.taslak_acildi ? ' (yeni açıldı)' : ' (mevcut taslak)'}`,
    );
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await db.close();
}
