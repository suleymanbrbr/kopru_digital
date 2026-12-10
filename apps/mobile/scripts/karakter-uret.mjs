// assets/karakter/katmanlar.json dosyasindan src/karakter/katmanlar.generated.ts uretir.
// katmanlar.json, assets/karakter/uret_katmanlar.py ile uretilir (govde, kozmetik ve ruh hali SVG parcalari).
// Metro JSON/SVG birlestirmesini calisma aninda degil, burada statik veri olarak alir (elle cogaltma yok).
// Kullanim: pnpm --filter @kopru/mobile karakter:uret
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const burasi = dirname(fileURLToPath(import.meta.url));
const kaynak = join(burasi, '../../../assets/karakter/katmanlar.json');
const hedef = join(burasi, '../src/karakter/katmanlar.generated.ts');

const veri = JSON.parse(readFileSync(kaynak, 'utf8'));
const govde = Object.keys(veri.taban).length;
const kozmetik = Object.keys(veri.kozmetik).length;

const cikti = [
  '// OTOMATIK URETILDI: scripts/karakter-uret.mjs (kaynak: assets/karakter/katmanlar.json). Elle duzenlemeyin.',
  "import type { KatmanVerisi } from './katman';",
  '',
  `export const KATMANLAR: KatmanVerisi = ${JSON.stringify(veri)};`,
  '',
].join('\n');

writeFileSync(hedef, cikti);
console.log(`${String(govde)} govde, ${String(kozmetik)} kozmetik -> ${hedef}`);
