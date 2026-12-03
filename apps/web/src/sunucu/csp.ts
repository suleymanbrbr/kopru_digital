/**
 * Icerik Guvenligi Politikasi (CSP) ve ek guvenlik basliklari (guvenlik denetimi S1).
 *
 * Politika `proxy.ts` icinde her sayfa yanitina eklenir; calisma zamani ortamini okur
 * (`WEB_CSP_EK_KAYNAKLAR`: bosluk/virgulle ayrilmis origin listesi; S3 uyumlu depolamanin genel adresi gibi).
 *
 * `script-src` istek basina uretilen nonce + `'strict-dynamic'` kullanir (S1-12): satir ici betik yalniz nonce'u
 * olanlar calisir; nonce'lu betigin yukledigi betikler guvenilir sayilir. Bunun icin sayfalar dinamik cizilir
 * (kok duzende `headers()`), ki Next.js nonce'u onyukleme betiklerine yazabilsin. `'self'` ve odeme host'lari
 * `strict-dynamic` bilmeyen eski tarayicilar icin yedektir (CSP3 tarayicilarda yok sayilir).
 *
 * `style-src` `'unsafe-inline'` KALIR: React/Tailwind `style=""` ozellikleri nonce alamaz ve stil enjeksiyonu
 * betik calistirmaz (betik kaynagi nonce'la kilitli; `object`, `base`, form hedefi ve cerceveleme kapali).
 * Dis betik kaynagi, `eval` (uretimde) kapali.
 */

/** Odeme formu (iyzico) `srcdoc` iframe'inde calisir ve ust sayfanin politikasini miras alir. */
const ODEME_KAYNAKLARI = ['https://*.iyzipay.com', 'https://*.iyzico.com'];

export interface CspSecenekleri {
  uretim: boolean;
  /** Istek basina rastgele nonce (base64). */
  nonce: string;
  /** Medya depolamasi vb. ek origin'ler (img, media, connect). */
  ekKaynaklar?: readonly string[];
}

export function ekKaynaklariOku(ham: string | undefined, uretim: boolean): string[] {
  const liste = (ham ?? '')
    .split(/[\s,]+/)
    .map((k) => k.trim())
    // Yalniz http(s) origin'i; `*`, `data:` veya yol/sema enjeksiyonu kabul edilmez.
    .filter((k) => /^https?:\/\/[A-Za-z0-9.*-]+(:\d+)?$/.test(k));
  if (!uretim && liste.length === 0) return ['http://localhost:9000'];
  return liste;
}

/** Istek basina 128 bit rastgele nonce (base64). */
export function nonceUret(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

/**
 * Odeme saglayicisinin form HTML'indeki `<script>` etiketlerine nonce ekler (iframe `srcdoc` ust sayfanin
 * politikasini miras alir; nonce'suz satir ici betik calismaz). Yalniz kendi api'mizin dondurdugu icerik icin.
 */
export function betiklereNonceEkle(html: string, nonce: string): string {
  if (!/^[A-Za-z0-9+/=]+$/.test(nonce)) return html;
  return html.replace(/<script(?![^>]*\snonce=)/gi, `<script nonce="${nonce}"`);
}

/** Tarayicida: kok duzenin `<meta name="csp-nonce">` ile verdigi nonce (yoksa bos). */
export function cspNonceOku(): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector('meta[name="csp-nonce"]')?.getAttribute('content') ?? '';
}

export function cspOlustur({ uretim, nonce, ekKaynaklar = [] }: CspSecenekleri): string {
  const ek = [...ekKaynaklar];
  const yonergeler: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(uretim ? [] : ["'unsafe-eval'"]),
      ...ODEME_KAYNAKLARI,
    ],
    'style-src': ["'self'", "'unsafe-inline'", ...ODEME_KAYNAKLARI],
    'img-src': ["'self'", 'data:', 'blob:', ...ek, ...ODEME_KAYNAKLARI],
    'media-src': ["'self'", 'blob:', ...ek],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...ek, ...(uretim ? [] : ['ws:', 'wss:']), ...ODEME_KAYNAKLARI],
    'frame-src': ["'self'", ...ODEME_KAYNAKLARI],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'", ...ODEME_KAYNAKLARI],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(yonergeler)
    .map(([ad, degerler]) => `${ad} ${degerler.join(' ')}`)
    .join('; ');
}

/** Tum yanitlara (`next.config.ts`) eklenen sabit basliklar. */
export function sabitBasliklar(uretim: boolean): { key: string; value: string }[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value:
        'camera=(self), microphone=(self), geolocation=(), payment=(self), usb=(), interest-cohort=()',
    },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
    ...(uretim
      ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
      : []),
  ];
}
