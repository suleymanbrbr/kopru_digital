import { z } from 'zod';

// Tarayicida (nonce tabanli CSP, 'unsafe-eval' yok; S1-12) Zod 4'un `Function("")` JIT denemesi konsolda CSP
// ihlali olarak raporlanir. Sema olusturulmadan once kapatilir; davranis ayni, yalniz JIT kullanilmaz.
// Node servislerinde (window yok) JIT acik kalir.
if ('document' in globalThis) z.config({ jitless: true });
