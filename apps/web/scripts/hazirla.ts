/**
 * Gelistirme ve build oncesi hazirlik:
 *  - Karakter katmanlarini (govde, kozmetik, ruh hali) assets/karakter/katmanlar.json -> src/lib/karakter/
 *    katmanlar.generated.ts olarak yazar (assets/karakter/uret_katmanlar.py uretir; depoya girer).
 *  - Tema CSS'ini @kopru/ui-tokens'tan uretir.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { temaCssUret } from './tema.ts';

const uygulama = join(import.meta.dirname, '..');
const kaynak = join(uygulama, '../../assets/karakter/katmanlar.json');
const hedef = join(uygulama, 'src/lib/karakter/katmanlar.generated.ts');

const katmanlar = JSON.parse(await readFile(kaynak, 'utf8')) as {
  taban: Record<string, string>;
  kozmetik: Record<string, unknown>;
};
await mkdir(join(uygulama, 'src/lib/karakter'), { recursive: true });
await writeFile(
  hedef,
  [
    '// OTOMATIK URETILDI: scripts/hazirla.ts (kaynak: assets/karakter/katmanlar.json). Elle duzenlemeyin.',
    "import type { KatmanVerisi } from './katman';",
    '',
    `export const KATMANLAR: KatmanVerisi = ${JSON.stringify(katmanlar)};`,
    '',
  ].join('\n'),
);
console.log(
  `karakter: ${String(Object.keys(katmanlar.taban).length)} govde, ${String(Object.keys(katmanlar.kozmetik).length)} kozmetik -> src/lib/karakter`,
);

await mkdir(join(uygulama, 'src/styles'), { recursive: true });
await writeFile(join(uygulama, 'src/styles/tema.generated.css'), temaCssUret());
console.log('tema: src/styles/tema.generated.css uretildi');
