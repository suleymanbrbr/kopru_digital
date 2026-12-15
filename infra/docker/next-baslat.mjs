// web/admin imajlarinin baslatici (/app/next-baslat.mjs): uretimde sahte/eksik yapilandirmayla acilmayi engeller.
//
// Kontroller YALNIZ imajin icinde calisir (yerel `next start` ve e2e akisi etkilenmez). Eksiklerin HEPSI tek
// seferde listelenir. Servislerin `uretimYapilandirmasiniDenetle` denetiminin web/admin karsiligidir (yer tutucu
// saglayici yoktur, `URETIM_YER_TUTUCU_IZINLI` burada kullanilmaz).
//
//  - NEXT_PUBLIC_API_MOCK tanimliysa BFF gercek kimlik yerine sahte kimlige duser: yalniz gelistirme/e2e icindir.
//  - API_URL (+ web: MEDYA_URL, BILDIRIM_URL, MOTIVASYON_URL; admin: MOTIVASYON_URL) acikca verilmeli; varsayilan
//    `http://localhost:...` uretimde calismaz ve sessizce hata verir.
//  - <WEB|ADMIN>_GUVENILEN_PROXY_SAYISI >= 1 (ADR 0009): 0 ise gercek istemci IP'si api'ye iletilmez.
//  - WEB_CSP_EK_KAYNAKLAR: S3 uyumlu depolamanin genel adresi; yoksa foto/ses yukleme CSP'ye takilir.
//
// Kullanim: node next-baslat.mjs apps/web/server.js
const sunucu = process.argv[2];
if (!sunucu) {
  console.error('Kullanim: node next-baslat.mjs <server.js yolu>');
  process.exit(2);
}

const uygulama = sunucu.includes('admin') ? 'admin' : 'web';
const env = process.env;
const eksikler = [];

if (env.NEXT_PUBLIC_API_MOCK) {
  eksikler.push(
    'NEXT_PUBLIC_API_MOCK: üretim imajında tanımlanamaz (BFF sahte kimliğe düşer); değişkeni kaldırın',
  );
}

const adresler =
  uygulama === 'admin'
    ? ['API_URL', 'MOTIVASYON_URL']
    : ['API_URL', 'MEDYA_URL', 'BILDIRIM_URL', 'MOTIVASYON_URL'];
for (const ad of adresler) {
  const deger = env[ad];
  if (!deger) {
    eksikler.push(`${ad}: üretimde iç servis adresi verilmeli (ör. http://api:4000)`);
  } else if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)([:/]|$)/.test(deger)) {
    eksikler.push(`${ad}: yerel adres (${deger}) üretimde kullanılamaz`);
  }
}

const proxyAdi =
  uygulama === 'admin' ? 'ADMIN_GUVENILEN_PROXY_SAYISI' : 'WEB_GUVENILEN_PROXY_SAYISI';
const proxySayisi = Number(env[proxyAdi] ?? '0');
if (!Number.isInteger(proxySayisi) || proxySayisi < 1) {
  eksikler.push(
    `${proxyAdi}: önündeki güvenilen proxy sıçrama sayısı (>= 1) verilmeli; 0 iken istemci IP'si api'ye iletilmez (ADR 0009)`,
  );
}

if (!env.WEB_CSP_EK_KAYNAKLAR) {
  eksikler.push(
    'WEB_CSP_EK_KAYNAKLAR: S3 uyumlu depolamanın genel adresi verilmeli (CSP; yoksa dosya yükleme/önizleme engellenir)',
  );
}

if (eksikler.length > 0) {
  console.error(
    `Üretim yapılandırması geçersiz (${uygulama}):\n${eksikler.map((e) => `  - ${e}`).join('\n')}`,
  );
  process.exit(1);
}

await import(new URL(sunucu, `file://${process.cwd()}/`).href);
