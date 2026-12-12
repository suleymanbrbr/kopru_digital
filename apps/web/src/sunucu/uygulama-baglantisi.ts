/**
 * Evrensel baglanti (iOS) ve App Links (Android) dogrulama belgeleri. Degerler calisma zamaninda
 * ortamdan okunur; eksikse belge uretilmez (uc 404 doner). Gizli bilgi degildir ama depoya girmez.
 *  KOPRU_APPLE_TEAM_ID     Apple Developer Team ID (10 karakter)
 *  APP_BUNDLE_ID           iOS bundle id ve Android paket adi (mobil ile ayni; varsayilan com.koprudigital.app)
 *  KOPRU_ANDROID_SHA256    Android imza sertifikasi SHA-256 parmak izi (virgullu birden cok olabilir)
 */
type Ortam = Record<string, string | undefined>;

export const DAVET_YOL_ONEKI = '/davet';

/** Bos ya da yalniz bosluktan olusan deger de varsayilana duser. */
function paketAdi(env: Ortam): string {
  const deger = env.APP_BUNDLE_ID?.trim();
  if (deger) return deger;
  return 'com.koprudigital.app';
}

export function appleDogrulamaBelgesi(env: Ortam): object | null {
  const ekip = env.KOPRU_APPLE_TEAM_ID?.trim();
  if (!ekip || !/^[A-Z0-9]{10}$/.test(ekip)) return null;
  const bundleId = paketAdi(env);
  return {
    applinks: {
      details: [{ appIDs: [`${ekip}.${bundleId}`], components: [{ '/': `${DAVET_YOL_ONEKI}/*` }] }],
    },
  };
}

export function assetlinksBelgesi(env: Ortam): object[] | null {
  const parmakIzleri = (env.KOPRU_ANDROID_SHA256 ?? '')
    .split(',')
    .map((p) => p.trim().toUpperCase())
    .filter((p) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(p));
  if (parmakIzleri.length === 0) return null;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: paketAdi(env),
        sha256_cert_fingerprints: parmakIzleri,
      },
    },
  ];
}

/** Belge varsa JSON, yoksa 404; onbellek kisa tutulur ki ortam degisikligi hizla yansisin. */
export function belgeYaniti(belge: object | null): Response {
  if (!belge) return new Response('Not Found', { status: 404 });
  return new Response(JSON.stringify(belge), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  });
}
