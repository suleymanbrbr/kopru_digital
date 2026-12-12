/**
 * Gelen sistem baglantisini uygulama yoluna cevirir. Evrensel baglanti / app link
 * (`https://<alan>/davet/<belirtec>`) ile `kopru://davet/<belirtec>` ayni ekrana (`/davet/<belirtec>`) gider.
 * Belirtec yalniz yol parcasi olarak tasinir; baska yollara dokunulmaz. Alan adini isletim sistemi
 * zaten yalniz `associatedDomains` / `intentFilters` ile eslesenler icin uygulamaya verir.
 */
const DAVET = /^\/davet\/([A-Za-z0-9._~-]+)\/?$/;

export function davetYolunaCevir(girdi: string): string {
  let url: URL;
  try {
    url = new URL(girdi);
  } catch {
    return girdi; // zaten uygulama ici yol
  }
  if (url.protocol === 'https:') {
    const e = DAVET.exec(url.pathname);
    return e ? `/davet/${e[1]}` : '/';
  }
  // Ozel sema: `kopru://davet/<belirtec>` -> host `davet`, yol `/<belirtec>`.
  const e = DAVET.exec(`/${url.hostname}${url.pathname}`);
  return e ? `/davet/${e[1]}` : girdi;
}
