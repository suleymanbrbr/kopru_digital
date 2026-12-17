# Geliştirme Rehberi

Bu doküman `kopru_digital` monorepo'sunu yerelde kurmayı, çalıştırmayı ve genişletmeyi anlatır.

## Mimari özeti

- **Monorepo:** pnpm workspace + Turborepo. Çalışma alanları: `apps/*` (web/mobil, sonra gelecek), `services/*`, `packages/*`, `tools/*`.
- **Servisler:** `api` (çekirdek, modüler: `hesap`, `ders`, `finans`, `ogrenme`, `abonelik`), `motivasyon`, `bildirim`, `medya`. Her servisin kendi PostgreSQL veritabanı ve kullanıcısı vardır.
- **İletişim:** NATS JetStream olayları + transactional outbox. Servisler birbirini import edemez.
- **Çok kiracılık:** `kurum_id` + PostgreSQL RLS. `withTenant` her işlemde `app.kurum_id`, `app.kullanici_id`, `app.roller` oturum değişkenlerini ayarlar.
- **Paketler:** `@kopru/config` (tsconfig, ESLint, Prettier, Vitest), `@kopru/contracts` (Zod sözleşmeleri, olay zarfı), `@kopru/service-kit` (Fastify servis temeli).
- **Adlandırma:** alan terimleri Türkçe ASCII (`kurum`, `uyelik`, `yoklama`, `kurum_id`), teknik tanımlayıcılar İngilizce (`createService`, `healthCheck`). Kullanıcıya görünen metinler Türkçe.

## Mac kurulumu

1. Homebrew: <https://brew.sh>
2. Node 24 (LTS) ve pnpm 10:
   ```sh
   brew install nvm
   nvm install 24 && nvm use        # .nvmrc = 24
   corepack enable                  # packageManager alanındaki pnpm sürümünü kullanır
   ```
3. Docker Desktop: `brew install --cask docker`, ardından uygulamayı açın.
4. Mobil geliştirme için (uygulamalar geldiğinde): `brew install watchman cocoapods`, JDK 17 (`brew install --cask zulu@17`, `export JAVA_HOME=$(/usr/libexec/java_home -v 17)`), Xcode (App Store) ve Android Studio (`ANDROID_HOME=$HOME/Library/Android/sdk`).
5. Bağımlılıklar ve ortam değişkenleri:
   ```sh
   pnpm install
   cp .env.example .env
   pnpm run doctor                  # eksikleri Türkçe tablo ve çözüm komutlarıyla listeler
   ```

> `pnpm doctor` pnpm'in kendi (yerleşik) komutunu çalıştırır; projenin kontrolü için **`pnpm run doctor`** kullanın. macOS'a özgü kontroller Linux'ta "atlandı" olarak gösterilir.

## Altyapıyı çalıştırma

```sh
pnpm infra:up      # postgres, nats, minio, mailpit, grafana otel-lgtm
pnpm infra:down
docker compose -f infra/docker/compose.yaml ps   # sağlık durumu
```

| Servis        | Adres                                       | Not                                                                             |
| ------------- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| PostgreSQL 17 | `localhost:5432`                            | `api`, `motivasyon`, `bildirim`, `medya` db + kullanıcı (şifre = kullanıcı adı) |
| NATS          | `localhost:4222` (izleme: `8222`)           | JetStream açık, kalıcı volume                                                   |
| S3 (RustFS)   | S3 `9000`, konsol `http://localhost:9001`   | `medya` bucket'ı otomatik oluşur (MinIO imajları Docker Hub'dan kalktı)         |
| Mailpit       | SMTP `1025`, arayüz `http://localhost:8025` | Giden e-postalar burada görünür                                                 |
| Grafana       | `http://localhost:3030`                     | Loki, Tempo, Prometheus + OTLP `4317` / `4318`                                  |

5432 başka bir yerel Postgres tarafından kullanılıyorsa `KOPRU_PG_PORT=5433 pnpm infra:up` çalıştırın ve `.env` içindeki `localhost:5432` adreslerini `5433` yapın.

Postgres init betiği (`infra/docker/postgres/init/`) yalnızca veri dizini ilk oluşturulurken çalışır. Sıfırlamak için `pnpm infra:down` ve ardından `docker volume rm kopru_postgres_data`.

## Servisleri çalıştırma

```sh
pnpm dev                                   # tüm paketler/servisler (turbo, izleme modu)
pnpm --filter @kopru/api dev               # tek servis (tsx watch)
pnpm --filter @kopru/api dev:worker        # aynı servisin worker süreci
```

- Her servis kök `.env` dosyasını okur. `API_PORT`, `API_DATABASE_URL` gibi `<SERVİS>_<ANAHTAR>` değişkenleri `PORT`, `DATABASE_URL` değişkenlerinden önce okunur; üretimde konteyner yalnızca önekli olmayanları alır.
- Portlar: api `4000`, motivasyon `4001`, bildirim `4002`, medya `4003`.
- Uç noktalar: `GET /health` (liveness, bağımlılık kontrol etmez), `GET /ready` (DB ve NATS tanımlıysa kontrol eder, aksi halde 503), `GET /openapi.json` (production dışında). Kimlik doğrulama `AUTH_ENABLED=true` ile açılır; `/health`, `/ready`, `/openapi.json` her zaman açıktır.
- `TRUST_PROXY` (güvenilen proxy IP/CIDR listesi, [ADR 0009](adr/0009-guvenilir-proxy-istemci-ip.md)) yerelde **boş** bırakılır; doğrudan bağlanan istemcinin IP'si kullanılır. Üretimde yalnız özel ağdaki proxy/web adresleri verilir; `*`/`true` reddedilir.
- Geçersiz ortam değişkeni → servis açık bir hata mesajıyla hemen durur.
- Docker imajı: `docker build -f services/api/Dockerfile -t kopru/api .` (kök dizinden). Aynı imaj worker olarak `docker run kopru/api node dist/worker.js` ile çalışır.

## Test, lint, tip kontrolü, build

```sh
pnpm lint          # ESLint (tip-bilgili) + bağımlılık sınırları
pnpm typecheck
pnpm test
pnpm build
pnpm format        # Prettier (CI'da format:check)
```

Veritabanı gerektiren testler `DATABASE_URL` tanımlıysa çalışır, değilse uyarı basıp atlanır. Yerelde örnek:

```sh
pnpm infra:up
docker compose -f infra/docker/compose.yaml exec postgres psql -U postgres -c 'create database kopru_test'
DATABASE_URL=postgres://postgres:postgres@localhost:5432/kopru_test pnpm test
```

Performans testleri (`*-performans.test.ts`) paket içinde diğer testlerle paralel koşar; bu yüzden yalnız şartname çıtalarını (ör. panel 2 sn) zorunlu tutar. Rapor uçlarının uç başı 500 ms iç hedefi tek başına koşuda zorunludur: `RAPOR_PERF_KATI=1 pnpm --filter @kopru/api exec vitest run src/rapor-performans.test.ts`.

**Web e2e saat kuralı.** `apps/web` Playwright paketi (mock modu) gün saatinden ve haftanın gününden bağımsızdır: `playwright.config.ts` referans anı olarak koşu gününün İstanbul tarihiyle 12:00'yi seçer ve gerçek saate göre sabit kaymayı `E2E_KAYMA_MS` ile hem mock sunucuya (`src/sunucu/mock-zaman.ts` → `mockSimdi()`) hem tarayıcıya (`e2e/yardimcilar.ts` içindeki genişletilmiş `test` fixture'ı) verir. Spec dosyaları `test`'i `./yardimcilar`'dan almalı ve `Date.now()` yerine `simdi()` kullanmalı; mock dosyalarında `Date.now()` / `new Date()` yerine `mockSimdi()`.

**Web e2e durum yalıtımı.** Mock veri Next sunucu sürecinde bellekte ve tüm spec'lerce ortaktır; başka spec'lerin eylemleri (ödev teslimi, plan görevi, soru vb.) öğrencinin motivasyon XP'sini de değiştirir. Durumlu testler bu yüzden kendi durumunu kullanır: `abonelik` için `abonelikSenaryosu` (`mock_senaryo` çerezi); motivasyon, günlük soru ve değerlendirme/koçluk için `yardimcilar.ts` içindeki `durumluTest` (tek `mock_durum` çerezi; depolar `<anahtar>|<kurum>` ile tutulur, bkz. `src/sunucu/mock-durum.ts`). Anahtar `describe` (dosya + başlıklar), `--repeat-each` tekrarı ve işçi başına türetilir: seri `describe` içindeki testler durumu paylaşır; testin tekrarı ya da başarısız olup yeniden denenen grup (yeni işçi) temiz durumla başlar. Çerez yalnız mock modunda (`NEXT_PUBLIC_API_MOCK`) `vekil.ts` içinde okunur; üretimde istek gerçek servise gider. Yeni durumlu spec yazarken ortak `kurum-*` durumuna güvenme, `durumluTest`'i kullan; yeni durumlu mock deposunu `mockDurumDepoAnahtari(kurumId)` ile anahtarla.

Saat kuralı için başka bir an denemek: `E2E_SIMDI_ISO=2026-11-18T23:30:00+03:00 npx playwright test`.

Turbo, `DATABASE_URL` ve `NATS_URL` değerlerini test önbellek anahtarına katar. `lint`, `typecheck` ve `test`, bağımlı paketlerin derlenmiş çıktısına (`dist`) ihtiyaç duyduğu için önce `^build` çalışır.

## Bağımlılık sınırları (ESLint ile zorlanır)

1. Bir servis başka bir servisi import edemez (`@kopru/<servis>` veya göreli yol). İletişim NATS olayları (`@kopru/contracts`) ve HTTP üzerindendir.
2. `packages/*` hiçbir servise bağımlı olamaz.
3. `services/api` içinde bir modül başka modülün yalnızca `index.ts` dosyasını import edebilir; iç dosyalarına erişemez.

Kurallar `packages/config/eslint.js` içindeki `boundaryConfigs` ile `services/*` ve `services/api/src/modules/*` dizinlerinden otomatik üretilir; yeni servis/modül için kural dosyasını değiştirmek gerekmez.

## Yeni api modülü ekleme

1. `services/api/src/modules/<modul>/index.ts` oluşturun:
   ```ts
   import { defineModule } from '../define-module.js';

   export const <modul>Module = defineModule('<modul>'); // rotalar için ikinci argüman: ServicePlugin
   ```
2. `services/api/src/modules/index.ts` içindeki `modules` listesine ekleyin. Rotalar `/v1/<modul>` altında kaydolur.
3. Modül kendi PostgreSQL şemasını kullanır (`<modul>` şeması). Dışarıya açılacak her şey `index.ts`'ten export edilir.
4. Tenant verisi yazan/okuyan kod `withTenant(app.db, { kurumId, kullaniciId, roller }, async (tx) => ...)` içinde çalışır. Tablolarda RLS politikası `current_setting('app.kurum_id', true)::uuid` ile yazılır; uygulama kullanıcısı tablo sahibiyse `alter table ... force row level security` gerekir.
5. Bir olay yayınlanacaksa `publishInTx(tx, event)` aynı transaction içinde outbox'a yazar. Olay tanımları `packages/contracts` içinde `defineEvent` ile yapılır.

## Yeni servis ekleme

Şimdilik mevcut bir servisin (örn. `services/motivasyon`) dizinini kopyalayarak başlayın (generator sonra gelecek):

1. `services/<ad>/` dizinini kopyalayın; `package.json` adını `@kopru/<ad>`, `src/config.ts` içindeki `serviceName` ve varsayılan portu, `Dockerfile` içindeki filtre ve port değerlerini güncelleyin.
2. `.env.example` dosyasına `<AD>_PORT` ve `<AD>_DATABASE_URL` ekleyin; `infra/docker/postgres/init/01-roles-and-databases.sql` içine veritabanı ve kullanıcıyı ekleyin.
3. `pnpm install`, ardından `pnpm lint typecheck test build`. Sınır kuralları yeni servisi otomatik tanır.
4. Gerekirse `src/app.ts` içinde `createService({ plugins: [...] })` ile rotaları, `src/worker.ts` içinde `runWorker({ setup })` ile arka plan işlerini ekleyin.

## api: veritabanı, migration ve yerel giriş

`api` üç veritabanı rolüyle çalışır ([ADR 0003](adr/0003-kiraci-izolasyonu-rls.md)): `api_owner` (tabloların sahibi, yalnızca migration), `api_app` (uygulama, `NOBYPASSRLS`) ve `api_sistem` (`BYPASSRLS`, yalnızca `withSistem()`). Docker Postgres init betiği bu rolleri oluşturur; `.env.example` üç bağlantıyı da içerir (`API_DATABASE_URL`, `API_DATABASE_SISTEM_URL`, `API_DATABASE_OWNER_URL`).

```sh
pnpm infra:up
pnpm --filter @kopru/api db:migrate          # bekleyen SQL migration'ları (services/api/migrations) uygular
pnpm --filter @kopru/api db:generate yeni_ad # siradaki numarayla bos migration dosyasi
pnpm --filter @kopru/api dev                 # API http://localhost:4000
```

- Migration'lar düz SQL'dir (RLS, roller ve yetkiler drizzle-kit ile üretilemediği için). Runner `SET ROLE api_owner` ile çalışır, uygulanmış dosyanın özetini (`ortak.migrasyonlar`) denetler ve rol/izin sözlüğünü `@kopru/contracts` sabitiyle eşitler. Drizzle tabloları `src/db/schema.ts` içindedir; `schema.test.ts` sütunların migration sonucuyla aynı olduğunu doğrular. Migration'ı değiştirmek yerine yeni dosya ekleyin.
- Tablo sahibi RLS'i atladığı için kiracı tablolarında `ortak.kiraci_tablosu_koru('sema', 'tablo')` çağrılır (RLS ENABLE + FORCE, politika, tetikleyiciler).
- `ortak.outbox` olayları iş verisiyle aynı işlemde yazılır; worker (`dev:worker`) `api_sistem` bağlantısıyla relay'i çalıştırır.

### Müfredat kataloğunu yükleme (LGS, TYT, AYT, YDT, okul taslağı)

Gerçek konu listesi `services/api/mufredat/{lgs,tyt,ayt,ydt,okul}.json` dosyalarındadır (resmî kaynaklar, değişiklikler ve belirsiz kalanlar: [mufredat-kaynaklari.md](urun/mufredat-kaynaklari.md)) (insan tarafından gözden geçirilen kaynak; bkz. [müfredat şeması](schema/api.md#müfredat-kataloğu)). Dosya: katalog > branş (`brans_kodu`, `ortak.bransler`'deki kod) > ünite > konu > alt konu; `sira` dosya sırasından türer; `kazanim_kodu` yalnız emin olunan kodlar için doldurulur (şu an boş). Betik **taslak** sürüm üretir, yayınlamaz:

```sh
# api_sistem bağlantısı gerekir (RLS'i atlayan rol; uygulama rolü global konu yazamaz)
export API_DATABASE_SISTEM_URL=postgres://api_sistem:api_sistem@localhost:5433/<veritabani>
pnpm --filter @kopru/api mufredat:yukle -- hepsi --kuru   # yazmadan: eklenecek sayılar
pnpm --filter @kopru/api mufredat:yukle -- lgs            # lgs | tyt | ayt | ydt | okul | hepsi
```

- `okul` MEB Maarif programlarından 5-12. sınıf konularıdır; aynı branş her sınıf için ayrı bölümdür (`sinif_seviyesi`) ve konu anahtarı `brans@sinif/...` biçimindedir. `ydt` yalnız İngilizce'dir (soru türü/dilbilgisi bölümü resmî liste olmadığından yaygın hazırlık kaynağına dayanır). Kaynak bağlantıları dosyaların `aciklama` alanında. Yayından önce branş öğretmeni kontrolü şarttır.
- Platform editörüyle aynı yolu kullanır (`taslakAc` + `konuEkle`): her konu `mufredat_degisiklikleri`ne `ekle` olarak ve işlem `hesap.denetim_kayitlari`na `sistem.mufredat_yukle` olarak düşer. Taslak açıksa ona, yoksa yeni taslağa yazar.
- **Idempotent:** taslakta (taslak yoksa son yayınlı sürümde) `branş / ünite / konu / alt konu` yoluyla (ad büyük/küçük harf ve boşluk duyarsız) eşleşen konular atlanır; yalnız eksikler eklenir. İkinci çalıştırma taslak bile açmaz.
- **Güncelleme akışı:** dosyayı düzenle (yeni konu ekle), testi koş (`pnpm --filter @kopru/api exec vitest run src/mufredat-veri.test.ts`), betiği çalıştır; yeni konular açık taslağa eklenir. Dosyadan silmek ya da yeniden adlandırmak betikle yapılmaz (betik yalnız ekler); bunlar admin **Müfredat editörü**ndedir (adlandır, taşı, birleştir, kaldır).
- **Yayın:** admin > Müfredat editörü > taslağı gözden geçir (fark) > yayınla. Yayından önce branş öğretmeni kontrolü gerekir; kurumlar atamaları gereği eski sürümde kalabilir ("Kurumları yeni sürüme taşı").
- Yerel yığın: `mufredat-tohum.sql` yalnız yapıyı gösteren 5 konuluk örnektir; gerçek katalog için önce tohum (ya da boş veritabanı) sonra `mufredat:yukle -- hepsi`, ardından editörden yayın.
- Prod imajında dosyalar `mufredat/` altında gelir (`files`); betik aynı `pnpm`/`tsx` komutuyla ya da derlenmiş `dist/mufredat-yukle-cli.js` ile çalışır.

### Yerelde giriş ve kurum oluşturma (curl)

OTP kodu `API_SMS_SAGLAYICI=log` iken API loguna `[DEV SMS]` satırı olarak düşer (`dev_telefon`/`dev_kod` alanları; normal `telefon`/`kod` alanları log redaksiyonuyla maskelenir). `NODE_ENV=production` iken içerik hiç loglanmaz. Gerçek Netgsm gönderimi `bildirim` servisiyle gelecek (`SmsGonderici` arayüzü).

```sh
B=localhost:4000; H='content-type: application/json'
curl -s -XPOST $B/auth/otp/gonder -H "$H" -d '{"telefon":"0532 111 22 33"}'
# loglardaki 6 haneli kodu alin
curl -s -XPOST $B/auth/otp/dogrula -H "$H" -d '{"telefon":"05321112233","kod":"123456"}'   # -> oturum_belirteci
curl -s -XPOST $B/auth/token -H "authorization: Bearer <oturum_belirteci>" -H "$H" -d '{}' # -> access_token (15 dk)
curl -s $B/v1/hesap/rizalar/guncel -H "authorization: Bearer <access_token>"                # KVKK metni
curl -s -XPOST $B/v1/hesap/rizalar -H "authorization: Bearer <access_token>" -H "$H" -d '{"riza_metni_id":"<id>"}'
curl -s -XPOST $B/v1/hesap/kurumlar -H "authorization: Bearer <access_token>" -H "$H" -d '{"ad":"Deneme","tur":"kurum"}'
curl -s -XPOST $B/auth/token -H "authorization: Bearer <oturum_belirteci>" -H "$H" -d '{"kurum_id":"<kurum_id>"}' # kuruma bagli token
```

- Rıza verilmeden `riza_gerekli` (403) döner; muaf uç noktalar: `/auth/*`, `/.well-known/*`, `/v1/hesap/ben`, `/v1/hesap/rizalar*`.
- Diğer servisler `JWKS_URL=http://localhost:4000/.well-known/jwks.json`, `JWT_ISSUER`, `JWT_AUDIENCE=kopru` ile `AUTH_ENABLED=true` çalıştırır.
- Yetki kapısı: rotada `preHandler: requirePermission('izin.kodu', { scope })` ([ADR 0004](adr/0004-kimlik-dogrulama-ve-yetkilendirme.md) kontrol sırası). Rol -> izin -> kapsam sözlüğü `packages/contracts/src/hesap/izinler.ts` içindedir.
- Testler: `DATABASE_URL` (superuser) verildiğinde `vitest` global kurulumu sıfırdan migrate edilmiş geçici bir veritabanı oluşturur ve sonunda siler; verilmezse DB testleri atlanır.

## medya: dosya yükleme, işleme ve depolama

`services/medya`: dosya kayıtları, presigned yükleme, doğrulama/işleme (görsel yeniden kodlama, küçük resimler, ses süresi), saklama/silme, kota ve api için iç okuma ucu. Şema ve kurallar: [docs/schema/medya.md](schema/medya.md).

```sh
# veritabani (ilk kez): yeni cluster'da roller init betigiyle gelir; var olan cluster'da migrator rolleri olusturur
pnpm --filter @kopru/medya db:migrate     # MEDYA_DATABASE_OWNER_URL (db sahibi) ile; MEDYA_APP_PASSWORD/MEDYA_SISTEM_PASSWORD istege bagli
pnpm --filter @kopru/medya dev            # API (4003)
pnpm --filter @kopru/medya dev:worker     # isleme, silme, zamanlanmis isler, olay tuketicileri, outbox relay
```

- **Roller:** `medya_owner` (tablo sahibi, nologin), `medya_app` (NOBYPASSRLS; API ve olay tüketicileri), `medya_sistem` (BYPASSRLS; worker işleri ve outbox relay). Her kiracı tablosunda `kurum_id` + RLS; izolasyon testleri `medya_app` ile bağlanır.
- **Ortam:** `MEDYA_DATABASE_URL`/`MEDYA_DATABASE_SISTEM_URL`, `MEDYA_S3_ENDPOINT` (servis içi), `MEDYA_S3_GENEL_ENDPOINT` (istemciye verilen presigned adresin ana makinesi), `MEDYA_S3_ACCESS_KEY_ID/SECRET_ACCESS_KEY`, `S3_BUCKET` (varsayılan `medya`), `MEDYA_AUTH_ENABLED=true` + `JWKS_URL` (api'nin JWKS'i), `MEDYA_VARSAYILAN_KOTA_BAYT` (varsayılan 5 GiB). Geliştirmede açılışta kova ve CORS (`CORS_ORIGINS`) idempotent ayarlanır (RustFS `PutBucketCors` destekler; üretimde varsayılan kapalı).
- **İstemci akışı:** (1) `POST /v1/dosyalar` `{tur, mime_tipi, boyut_bayt, sha256, istemci_anahtari}` → `yukleme.url` + `yukleme.basliklar`; (2) `PUT yukleme.url` gövde = ham bayt, başlıklar **aynen** (`Content-Type`; `Content-Length` istemci kitaplığı koyar, ikisi de imzalıdır, farklı değer 403 `SignatureDoesNotMatch`); (3) `POST /v1/dosyalar/{id}/tamam` (PUT bitince; 409 `yukleme_bulunamadi` ise kısa süre sonra tekrar); (4) `GET /v1/dosyalar/{id}` ile `durum=hazir` olana kadar 1–2 sn aralıkla yokla (`islenemedi` ise `hata_kodu`). Zayıf bağlantıda aynı `istemci_anahtari` ile (UUID, istemci üretir) `POST` tekrarlanabilir: aynı kayıt ve yeni PUT adresi döner; 15 dk geçtiyse 409 `yukleme_suresi_doldu` → yeni anahtarla yeniden başla. HEIC kabul edilmez: istemci JPEG'e çevirir. Ses azami 180 sn / 5 MB; süre bilgisi içermeyen kayıtlar (ör. başlıksız MediaRecorder webm) süresi doğrulanamadığı için reddedilir.
- **Görsel kodlama (ölçüm):** fotoğraf türleri EXIF/ICC silinerek ve yön düzeltilerek uzun kenar 2000 px, JPEG kalite 78 (mozjpeg, 4:2:0) ile yeniden kodlanır; çizim PNG kalır (256 renk palet); logo uzun kenar 1024, avatar 1024 JPEG q80; küçük resimler WebP 256 px (q72) ve 1024 px (q78). `pnpm --filter @kopru/medya olc:gorsel` 12 MP (4032x3024) sentetik defter sayfası ve (`--dosya`) verilen gerçek fotoğraf için boyut/süre/ortalama piksel farkı tablosu basar. Ölçülen: sentetik sayfa q78 → 1600 px 97 KB, **2000 px 137 KB**, 2400 px 189 KB; 4K manzara fotoğrafı (yüksek ayrıntı) 2000 px q78 → 203 KB (q85: 262 KB). Yüksek gürültülü 3000x2000 sentetik JPEG (3,4 MB) uçtan uca denemede 391 KB'a (2000 px, q78) indi. Gerçek telefon fotoğrafları sensör gürültüsü ve ayrıntı nedeniyle daha ağırdır; 2000 px/q78 hedef bandı (250–400 KB) için seçildi, metin 2000 px'te okunur kalır (sayfa görseli incelendi). Gerçek defter fotoğraflarıyla yeniden ölçülmeli; ortalama 250 KB altında kalırsa kalite 85'e çıkarılabilir (`gorsel.ts` `FOTOGRAF_PROFILI`).
- **Testler:** `DATABASE_URL` (superuser) verilirse veritabanı testleri, ayrıca `S3_ENDPOINT`+`S3_ACCESS_KEY_ID`+`S3_SECRET_ACCESS_KEY` ile yükleme/silme/iç uç testleri (rastgele adlı geçici kova açılır ve silinir), `NATS_URL` ile olay tüketicisi testleri çalışır; yoksa uyarıyla atlanır. Dosyalar sırayla koşar (silme işi kiracılar arası çalışır). Docker'ın NATS portu bazı Mac'lerde `localhost` (IPv6) üzerinden takılıp "Hook timed out" verebilir; testlerde `NATS_URL=nats://127.0.0.1:4222` kullanın.
  ```sh
  DATABASE_URL=postgres://postgres:postgres@localhost:5433/kopru_test NATS_URL=nats://localhost:4222 \
  S3_ENDPOINT=http://localhost:9000 S3_ACCESS_KEY_ID=kopru S3_SECRET_ACCESS_KEY=kopru-dev-secret \
  pnpm --filter @kopru/medya test
  ```
- **Uçtan uca deneme:** `services/medya/scripts/yukleme-akisi.sh` (api 4267 + medya 4263 + worker; ayrıntı betiğin başında).
- **Docker:** `docker build -f services/medya/Dockerfile -t kopru/medya .`; aynı imaj worker olarak `node dist/worker.js` çalıştırır. `sharp` platforma uygun yerel ikilisini (`@img/sharp-linux-*`) kurulumda alır.

## motivasyon: XP, seviye, rozet

`services/motivasyon`: olaylardan beslenen oyunlaştırma çekirdeği (XP defteri, günlük tavanlar, seviye, rozet, kozmetik, karakter aşaması) ve okuma uçları. Seri, odak, karakter ve haftanın yıldızı mantığı sonraki paketlerde (tabloları hazır). Şema, kararlar ve seviye eğrisi: [docs/schema/motivasyon.md](schema/motivasyon.md).

```sh
pnpm --filter @kopru/motivasyon db:migrate   # MOTIVASYON_DATABASE_OWNER_URL (db sahibi) ile; roller yoksa olusturulur
pnpm --filter @kopru/motivasyon dev          # API (4001): GET /v1/motivasyon/kurumlar/{kurum_id}/benim ve .../ogrenciler/{id}/ozet
pnpm --filter @kopru/motivasyon dev:worker   # tuketiciler (motivasyon.kopya, motivasyon.xp), outbox relay, haftalik sifirlama
pnpm --filter @kopru/motivasyon egri         # seviye egrisi ve hedef tablosu (migration tohumunun kaynagi)
```

- **Roller:** `motivasyon_owner` (nologin), `motivasyon_app` (NOBYPASSRLS; API ve olay tüketicileri), `motivasyon_sistem` (BYPASSRLS; outbox relay, haftalık `bu_hafta_xp` sıfırlama, `processed_events` temizliği). Yapılandırma tabloları (kurallar, tavanlar, seviyeler, rozetler) `motivasyon_app`'e salt okunurdur. Var olan Postgres'te init betiği yeniden çalışmaz; `db:migrate` rolleri (`motivasyon_owner/app/sistem`) süper kullanıcı bağlantısıyla oluşturur.
- **Ortam:** `MOTIVASYON_DATABASE_URL` / `MOTIVASYON_DATABASE_SISTEM_URL` / `MOTIVASYON_DATABASE_OWNER_URL`, `MOTIVASYON_AUTH_ENABLED=true` + `JWKS_URL`, `NATS_URL`.
- **Tüketiciler:** worker açılışta yeni tüketicinin stream'in başından okumasını bekler (`baslangic: 'hepsi'`); aynı NATS'a bağlı iki farklı veritabanı aynı adlı tüketiciyi (`motivasyon_xp`) paylaşır, yerel denemede ayrı NATS kullanın. Hesap verisini kopyalara doldurmak için api'nin `olaylari-yeniden-yayimla` komutu kullanılır.
- **Testler:** `DATABASE_URL` (superuser) ile veritabanı/XP/RLS testleri, `NATS_URL` ile tüketici testleri (tüketici adlarına rastgele sonek, `baslangic: 'yeni'`; paylaşılan `EVENTS`/`DLQ` stream'lerine dokunulmaz):
  ```sh
  DATABASE_URL=postgres://postgres:postgres@localhost:5433/kopru_test NATS_URL=nats://localhost:4222 \
  pnpm --filter @kopru/motivasyon test
  ```
- **Uçtan uca deneme:** `services/motivasyon/scripts/xp-akisi.sh` (api + motivasyon + worker'lar; ayrıntı betiğin başında).

## bildirim: gelen kutusu ve push

`services/bildirim`: olaylardan bildirim üreten çekirdek (kutu + push), cihaz/tercih/ayar API'si ve gönderim işi. Şema, kurallar ve sapmalar: [docs/schema/bildirim.md](schema/bildirim.md). Olay eşlemeleri `src/eslemeler/` altındadır (yeni olay = bir dosya + `index.ts` kaydı + `src/sablonlar.ts` şablonu).

```sh
pnpm --filter @kopru/bildirim db:migrate   # BILDIRIM_DATABASE_OWNER_URL (db sahibi) ile; roller yoksa olusturulur
pnpm --filter @kopru/bildirim dev          # API (4002): /v1/bildirim/cihazlar, .../kurumlar/{kurum_id}/kutu|tercihler|ayarlar
pnpm --filter @kopru/bildirim dev:worker   # tuketiciler (bildirim.kopya, bildirim.uretim), gonderim.isle (5 sn), bakim, outbox relay
```

- `pnpm dev` yalnız servis API'sini başlatır (turbo `dev`); worker her serviste olduğu gibi ayrıca `dev:worker` ile çalışır.
- **Roller:** `bildirim_owner` (nologin), `bildirim_app` (NOBYPASSRLS; API ve olay tüketicileri), `bildirim_sistem` (BYPASSRLS; gönderim işi, bakım, outbox relay). Var olan Postgres'te init betiği yeniden çalışmaz; `db:migrate` rolleri süper kullanıcı bağlantısıyla oluşturur.
- **Ortam:** `BILDIRIM_DATABASE_URL` / `BILDIRIM_DATABASE_SISTEM_URL` / `BILDIRIM_DATABASE_OWNER_URL`, `BILDIRIM_AUTH_ENABLED=true` + `JWKS_URL`, `NATS_URL`; `BILDIRIM_PUSH_SAGLAYICI=log|expo` (varsayılan `log`: gönderimi loga yazar, `push gönderimi (log sağlayıcı)` satırı), `BILDIRIM_EXPO_ERISIM_BELIRTECI`, `BILDIRIM_GONDERIM_ARALIK_MS`. Web BFF: `BILDIRIM_URL` (varsayılan `http://localhost:4002`).
- **Tüketiciler:** `bildirim.uretim` alıcı üyelik kopyası yoksa gecikmeli yeniden dener (`YenidenDene`); hesap verisini kopyalara doldurmak için api'nin `olaylari-yeniden-yayimla` komutu kullanılır. Aynı NATS'a bağlı iki farklı veritabanı aynı adlı tüketiciyi paylaşır, yerel denemede ayrı NATS kullanın.
- **Testler:** `DATABASE_URL` (süper kullanıcı) ile veritabanı/RLS/üretim/gönderim/API testleri, `NATS_URL` ile tüketici testleri (rastgele sonekli tüketici adları, `baslangic: 'yeni'`):
  ```sh
  DATABASE_URL=postgres://postgres:postgres@localhost:5433/postgres NATS_URL=nats://localhost:4222 \
  pnpm --filter @kopru/bildirim test
  ```
- **Uçtan uca deneme:** `services/bildirim/scripts/bildirim-akisi.sh` (api + bildirim + worker'lar + NATS; ayrıntı betiğin başında).

## Outbox ve olay akışı

- Tablo şablonu: `packages/service-kit/migrations/outbox.sql` (api'de `ortak.outbox`, migration içinde `-- @outbox-sablonu ortak` satırıyla eklenir) (`renderOutboxMigration(schema)` ile şema adı doldurulur). Her servis bunu kendi migration'larına dahil eder.
- Worker süreci (`src/worker.ts`) `DATABASE_URL` ve `NATS_URL` tanımlıysa `EVENTS` stream'ini (`evt.>`) oluşturur ve `startOutboxRelay` ile bekleyen olayları `FOR UPDATE SKIP LOCKED` kullanarak JetStream'e yayınlar. `Nats-Msg-Id` olay id'sidir; tekrar gönderimler JetStream'in duplicate penceresinde elenir.
- Outbox tablosu migration ile oluşturulmadan worker çalıştırılırsa relay her saniye hata loglar; önce migration'ı uygulayın.
- **Hesap olaylarını yeniden yayımlama.** Tüketici servislerin (`motivasyon`, `medya`, `bildirim`) `hesap` kopyaları boşsa ya da bozulduysa mevcut durumu olay olarak yeniden yazın ([ADR 0002](adr/0002-olay-sozlesmesi-outbox-idempotent-tuketici.md) "yeniden yayımlama"):
  ```sh
  export API_DATABASE_SISTEM_URL=postgres://api_sistem:...@localhost:5432/kopru   # BYPASSRLS rolü
  pnpm --filter @kopru/api olaylari-yeniden-yayimla -- --kapsam hesap --kuru                 # yalnız sayar
  pnpm --filter @kopru/api olaylari-yeniden-yayimla -- --kapsam hesap                        # tüm kurumlar
  pnpm --filter @kopru/api olaylari-yeniden-yayimla -- --kapsam hesap --kurum <uuid> --parca 200
  ```
  Olaylar outbox'a yazılır; api worker'ının relay'i yayımlar. Olaylar `actor.id = 'olay-yeniden-yayimla'` ve `correlationId = 'yeniden-yayimla:<id>'` ile ayırt edilir. Komut tekrar çalıştırılabilir; hata alan kurum raporlanır ve çıkış kodu 1 olur.

## CI

`.github/workflows/ci.yml`: PR ve `main` push'larında Node 24 + pnpm ile `format:check`, `lint`, `typecheck`, `test` (postgres:17 service container, `DATABASE_URL` ile) ve `build` çalışır.

## Performans ölçümleri (web)

Şartname hedefleri: takvim 200 dersle açılışta 300 ms içinde; 30 öğrencilik tablo girişi (yoklama, deneme) klavyeyle akıcı. Ölçümler tekrarlanabilir Playwright testleridir (`apps/web/perf/`, normal e2e koşusuna girmez). Yoğun veri senaryosu yalnız ölçüm içindir: `mock_durum` çerezi `yogun` ile başlarsa (testler `yogun1` kullanır) mock'lar ayrı bir depo kurar: sınıf grubunda 30 öğrenci, önceki/bu/sonraki haftanın her biri 200 ders (`src/sunucu/yogun-senaryo.ts`). Çerezsiz istekler varsayılan veriyi görür.

```bash
cd apps/web
# Mock modda build + start (ya da build hazırsa E2E_HAZIR=1); E2E_MOCK_PORT boş bir port olmalı.
CI=1 E2E_MOCK_PORT=3471 PLAYWRIGHT_CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  pnpm perf                      # hepsi (1x ve 4x CPU)
pnpm perf takvim                 # yalnız takvim (200 ders)
pnpm perf tablo-giris            # yoklama ve deneme tablosu (30 öğrenci)
PERF_CPU=1 PERF_TEKRAR=10 pnpm perf takvim   # CPU yavaşlatma oranları (varsayılan 1,4) ve tekrar sayısı (5)
PERF_AYRINTI=1 pnpm perf takvim  # geçişte ağ isteklerinin zaman çizelgesi
PERF_GECIS=1 pnpm perf gecis     # menü geçişlerinin h1 görünme süresi (tanılama)
PERF_PROFIL=1 pnpm perf profil   # CDP CPU profili (tanılama)
```

Mock'ta bir "yeniden build" gerekirse: `NEXT_PUBLIC_API_MOCK=1 pnpm build` (aksi halde `next start` mock'suz derlemeyi sunar).

**Yöntem.** Takvim: bir eylemden (menü tıklaması, hafta düğmesi) 200. ders düğmesi çizilip boyanana kadar geçen süre (`MutationObserver` + `requestAnimationFrame`/`setTimeout`); `soguk` tam sayfa yüklemeyi (gezinme başlangıcından), `gecis` Bugün'den Takvim'e uygulama içi geçişi, `sonraki` ağ + çizimi, `onceki` önbellekten salt çizimi ölçer. Takvimde yalnız hafta görünümü vardır (gün/ay görünümü yok): görünüm değişimi = hafta gezinmesi. Tablo girişi: her `keydown`'dan bir sonraki boyamaya gecikme (p50/p95/maks) ve uzun görev (>50 ms) sayısı; "tüm tablo" süresi Playwright'ın tuş gönderme turunu da içerir (gerçek kullanıcıdan hızlı, gecikmelerin toplamı değil).

Mac (Apple Silicon), headless Chrome, mock sunucu, n=5 ortanca (ms):

| Ölçüm (200 ders)                     | Önce 1x | Sonra 1x | Önce 4x CPU | Sonra 4x CPU |
| ------------------------------------ | ------- | -------- | ----------- | ------------ |
| Bugün → Takvim geçişi (`gecis`)      | 343     | 41       | 480         | 172          |
| Sonraki hafta (`sonraki`)            | 35      | 21       | 153         | 90           |
| Önceki hafta, önbellekten (`onceki`) | 34      | 19       | 114         | 59           |
| Tam sayfa açılış (`soguk`)           | 199     | 164      | 713         | 734          |

Bulgular ve düzeltmeler:

- **Her menü geçişinde sabit ~300 ms.** Takvimin 200 dersle çizimi hızlıydı; gecikme `app/(app)/[kurumId]/loading.tsx`'ten geliyordu: segment `loading.tsx` dosyası her sayfa geçişinde Suspense yedeği olarak görünür ve React yedek gösterimini en az 300 ms'de bir tazeler, hazır sayfa bu süre dolana kadar bekler. Tüm menü geçişleri (Yoklama, Gruplar, Takvim ...) ~305 ms → ~15 ms. İskelet `components/kabuk/kurum-iskeleti.tsx`'e taşındı ve yalnız düzenin kendi oturum/kurum yüklemesinde gösterilir. Not: yavaş ağda geçiş sırasında eski sayfa görünür kalır (Next'in varsayılan davranışı).
- **Her hücrede pahalı tarih biçimleme.** `saat.ts` her `yerelTarih`/`yerelSaat` çağrısında yeni `Intl.DateTimeFormat` oluşturuyordu (200 ders için ~600 kez); saat dilimi başına tek örnek önbelleğe alındı. Hafta değişimi çizimi ~%40 hızlandı.
- Tam sayfa açılış (`soguk`): 1x'te 164 ms (hedef 300 ms içinde). 4x yavaşlatmada 734 ms, ders çiziminden çok uygulama açılışına (JS çözümleme, oturum/kurum istekleri) bağlıdır; düşük seviye cihaz için ileride bakılabilir.

Tablo girişi (30 öğrenci, düzeltme gerekmedi):

| Tablo                             | Tuş | 1x p50 / p95 / maks | 4x p50 / p95 / maks | Uzun görev             |
| --------------------------------- | --- | ------------------- | ------------------- | ---------------------- |
| Yoklama (30 radyo grubu, ok tuşu) | 30  | 19 / 66 / 73        | 27 / 48 / 49        | 0 (1x), 1 × 67 ms (4x) |
| Deneme (30 × 12 hücre, rakam)     | 360 | 10 / 33 / 63        | 20 / 28 / 35        | 0 (1x), 1 × 71 ms (4x) |

Tüm 30 satır 1x'te yoklamada 0,3 sn, denemede 5 sn (720 tuş vuruşu, çoğu Playwright turu) sürdü; en yüksek tuş gecikmesi 73 ms. Tuş başına yeniden çizim 100 ms'nin çok altında olduğundan memo/kontrolsüz girişe geçilmedi.

**Gerçek api (takvim aralık sorgusu).** `services/api/scripts/takvim-performans.sh` (kullanımı betiğin başında): ayrı veritabanında api açar, bir haftaya 200 ders tohumlar, `GET /v1/ders/kurumlar/:id/dersler?baslangic&bitis&limit=200` süresini ve `EXPLAIN (ANALYZE, BUFFERS)` planını (uygulama rolü `api_app`, RLS açık) yazar. n=30: sahip (kurum kapsamı) p50 8,9 / p95 10,4 ms; öğretmen (grup kapsamı) 8,7 / 9,6 ms; öğrenci (kendi dersleri) 5,3 / 6,1 ms. Plan: `dersler_kurum_id_baslangic_at_idx` ile indeks taraması, çalıştırma 0,16 ms; katılımcı sayıları 0,8 ms (`ders_katilimcilari` indeksi, 200 döngü). İndeks eksiği yok, migration eklenmedi.

## Mobil uygulama (`apps/mobile`)

Expo SDK 58 (React Native 0.88, Expo Router, NativeWind 4, Reanimated 4, MMKV, TanStack Query), iOS + Android tek kod tabanı. Yerel modüller (MMKV, Rive, Nitro) nedeniyle **Expo Go değil, geliştirme derlemesi (development build)** gerekir. Faz 1 rolleri: sahip, yönetici, öğretmen, öğrenci (veli arayüzü yok).

### Çalıştırma (Mac: Xcode + iOS simülatörü / Android emülatörü)

```sh
pnpm install
cp apps/mobile/.env.example apps/mobile/.env      # EXPO_PUBLIC_API_MOCK=1 -> backend gerekmez
cd apps/mobile
pnpm ios          # ilk seferde: prebuild + pod install + Xcode derlemesi + simülatörde açar (npx expo run:ios)
pnpm android      # Android emülatörü açıkken (npx expo run:android)
pnpm start        # sonraki günlerde yalnızca Metro (dev client'a bağlanır)
```

- `pnpm ios` "Resolve Package Graph" aşamasında donuyorsa Swift paket yöneticisi Keychain erişim izni bekliyordur (ör. `gh auth login` sonrası `github.com` kaydı; Rive binary paketi indirilirken sorulur). Çözüm: Keychain penceresine izin verin ya da komut satırından `cd apps/mobile/ios && xcodebuild -workspace Kopru.xcworkspace -scheme Kopru -sdk iphonesimulator -packageAuthorizationProvider netrc build` ile derleyin.
- `ios/` ve `android/` dizinleri git'e girmez; `app.config.ts` + config plugin'lerden üretilir (`pnpm prebuild:native`, kimlik/plugin değişince `--clean`).
- `pnpm ios/android/start` önce `@kopru/ui-tokens`, `@kopru/i18n` ve `@kopru/markdown` paketlerini derler (Metro `dist` çıktısını okur). `packages/i18n`, `ui-tokens` ya da `markdown` değişince Metro'yu yeniden başlatın.
- Uygulama kimliği `app.config.ts` içinde ortamdan okunur: `APP_BUNDLE_ID` (varsayılan `com.koprudigital.app`, yer tutucu), `APP_ADI`, `APP_SCHEME`.
- Hızlı UI denemesi için tarayıcıda: `pnpm --filter @kopru/mobile web` (Rive/MMKV/SecureStore web karşılıklarıyla çalışır; yalnızca geliştirme amaçlı).

### Mock modu

`EXPO_PUBLIC_API_MOCK=1` iken `AuthAdapter`/`VeriAdapter` sahte uygulamaları devrede (`src/api/mock.ts`). Giriş kodu her zaman `123456`. Telefonun **son hanesi** rolü seçer: `...1` öğretmen, `...2` öğrenci, `...3` yönetici, `...4` sahip (+ öğretmen üyeliği), `...5` çok kurumlu (öğretmen/öğrenci/veli; "Atlas" kurumunda vurgu rengi yeşil ve "Soru sor" modülü kapalı). `...6` üyeliksiz kullanıcı (sınıf koduyla katılma akışı). Mock sınıf kodları: `MATEM234` (başarılı), `ZATEN234` (zaten üye), `BEKLE234` (429). Davet derin bağlantısı `kopru://davet/<belirtec>`. Mock kapalıyken gerçek `packages/api-client` bağlanana kadar adaptörler `yapilandirma` hatası verir (`src/api/index.ts`, `TODO(orkestrator)`).

### Mimari notları

- **Yönlendirme:** Expo Router; oturum durumuna göre `Stack.Protected` ile korunan gruplar: `(auth)` -> KVKK onayı (kabul edilmeden uygulamaya geçilemez) -> kurum seçimi -> `(uygulama)`. Sunucu `403 riza_gerekli` dönerse oturum yöneticisi KVKK ekranına geri alır, `401` oturumu kapatır.
- **Rol -> sekme:** tek yapılandırma `src/nav/yapilandirma.ts`; her sekmenin bir modül anahtarı vardır (`hesap.modul_ayarlari` kodları). Kapalı ya da bilinmeyen modülün sekmesi gizlenir.
- **Tema:** `tailwind.config.js` renkleri `@kopru/ui-tokens` anahtarlarından CSS değişkenine (`--renk-*`) bağlar; değerleri `TemaSaglayici` çalışma anında (açık/koyu + kurum `vurgu` rengi) atar. Vurgu üzerindeki metin rengi kontrasta göre seçilir.
- **Oturum:** belirteçler `expo-secure-store` (Keychain/Keystore); TanStack Query önbelleği MMKV'de kalıcı (çıkışta ve kurum değişiminde temizlenir).
- **Çevrimdışı kuyruk:** `src/offline/kuyruk.ts` kalıcı, sıralı bir mutasyon kuyruğudur. Her iş istemcide üretilen `istek_id` (UUIDv7) taşır ve her denemede aynı gönderilir (sunucu idempotent işler). Bağlantı gelince NetInfo ile boşaltılır; ağ/5xx hatalarında üstel geri çekilme, 4xx'te `basarisiz` listesi. Yoklama gibi akışlar `kuyruk.kaydet('yoklama.kaydet', isleyici)` + `kuyruk.ekle(...)` ile kullanır.
- **Yol arkadaşı (`Companion`):** Faz 1'de SVG (ADR 0011): gövde, kuşanılan kozmetik katmanları ve ruh hali ifadesi `assets/karakter/katmanlar.json`'dan birleştirilir. Çizim kaynağı `assets/karakter/uret.py` + `uret_katmanlar.py` (`python3 assets/karakter/uret_katmanlar.py`); sonra mobil için `pnpm --filter @kopru/mobile karakter:uret`, web için `pnpm --filter @kopru/web hazirla` (elle çoğaltma yok; üretilen `katmanlar.generated.ts` dosyaları depodadır). Nefes ve sevinç animasyonu hareket azaltma (işletim sistemi ya da Profil > Animasyonlar) açıkken çalışmaz. Rive (`CompanionRive.tsx`) Faz 2'ye ertelendi, hiçbir ekran `riveKaynagi` vermez. Geliştirmede Profil > "Geliştirici: Bileşenler" ekranı 15 çizimi ruh hallerine göre gösterir; tüm kozmetikler için `assets/karakter/onizleme.html`.

### Soru sor (mobil)

Modül `soru_sor`; kapalıysa öğrenci "Soru sor", öğretmen "Sorular" sekmesi ve Bugün kartları gizlenir. Giriş noktaları: öğrenci Bugün ("Soru sor" düğmesi, "Cevaplanan sorularım"), "Soru sor" sekmesi → `soru-yeni`, `sorularim`, `soru/[id]`; öğretmen Bugün ("Cevap bekleyen sorular (N)"), "Sorular" sekmesi (kuyruk, cevapladıklarım, "Bugün cevap veremiyorum") → `soru/[id]` → `soru-cevap/[id]`.

- **Ortam:** `EXPO_PUBLIC_MEDYA_URL` medya servisinin adresidir (boşsa `EXPO_PUBLIC_API_URL`; canlıda iki servis aynı alan adındadır). Yerelde medya 4272'de çalışırsa `EXPO_PUBLIC_MEDYA_URL=http://localhost:4272`; presigned PUT adresi `MEDYA_S3_GENEL_ENDPOINT` ile simülatörün ulaşabileceği bir ana makine olmalıdır.
- **Yeni yerel modüller:** `@shopify/react-native-skia` (çizim ve düzleştirme), `expo-audio`, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`. Kurulumdan sonra yeni geliştirme derlemesi gerekir (`pnpm ios` ya da `docs/gelistirme.md` Mobil'deki xcodebuild yolu; `pod install` için süreçte `LANG=en_US.UTF-8`).
- **Yükleme hattı** (`src/yukleme/`): her dosya kalıcı bir kayıttır (`bekliyor → izin_alindi → yukleniyor → tamam → hazir | hata`); `istemci_anahtari` dosyanın ömrü boyunca sabittir. PUT `expo-file-system/legacy` `uploadAsync` ile **iOS arka plan oturumunda** (`FileSystemSessionType.BACKGROUND`) yapılır: uygulama arka plandayken sürer, sunucu/bağlantı kesikse sistem yeniden dener. Uygulama öldürülürse Promise kaybolur; açılışta `yukleniyor` kayıtlar için önce `tamam` sorulur (nesne varsa PUT tekrarlanmaz, yoksa 409 `yukleme_bulunamadi` ile yeni izinle bastan yüklenir). Tek PUT bayt düzeyinde sürdürülemez (S3 tek PUT); "kaldığı yerden" = tamamlanmış adımlar tekrarlanmaz. Soru/cevap/takip, tüm dosyalar `hazir` olunca `soru.gonder` işi olarak `OfflineKuyruk`a `istek_id` ile girer; `409 dosya_hazir_degil` kısa aralıkla yeniden denenir, kalıcı hata (`kota_asildi` dahil) `OfflineKuyruk.basarisiz` listesine düşmez, gönderim "hata" olur.
- **Çizim verisi** (`cizim_verisi`, en çok 256 KB; ayrıntı `src/cizim/model.ts`): `{ v:1, oran, zamanli, sure_ms?, cizgiler:[{ a:"kirmizi|mavi|siyah|silgi", k, n:[x,y(,t)…] }] }`; x,y 0..10000 izgara, `t` mini anlatımda ses kaydının başlangıcına göre ms. Düzleştirilmiş JPEG (`soru_cizim`) asıl gösterimdir; vektör veri yalnız mini anlatım oynatıcısı içindir.
- **Kamera/kırpma ve otomatik kenar algılama:** sistem kamerası/galeri (`expo-image-picker`) + kendi kırp/döndür ekranı (`src/soru/FotoDuzenle.tsx`, soru, takip ve öğretmen cevabı fotoğrafı). Fotoğraf seçilince (galeri dahil, simülatörde de) sayfa dörtgeni aranır; bulunursa dört serbest köşe tutamacıyla önerilir, "Tamam" perspektifi düzeltir ("Elle kırp" / "Sayfayı algıla" ile ikisi arasında geçilir). Bulunamazsa, algılama yoksa ya da yerel modül çağrısı hata verirse eski elle kırpma (eksen hizalı dikdörtgen) aynen çalışır; düzeltme başarısız olursa dörtgenin sınır kutusuyla kırpılır. Düzeltilmiş görüntü mevcut hazırlama hattına (`fotoHazirla`: 2000 px, JPEG, 250-400 KB hedefi, yükleme hattı) gider.
  - **Yerel modül `apps/mobile/modules/kopru-belge-tarayici`** (Expo Modules API; `expo-module-gradle-plugin`/autolinking `modules/` dizinini kendisi bulur). **Yeni yerel modül = yeni dev build gerekir** (`expo prebuild` + `pod install` + derleme; EAS'ta yeni derleme). JS tarafı `src/foto/{belgeModulu,belge,dortgen}.ts` (saf mantık `dortgen.ts`: köşe sıralama, sınırlama, konvekslik, en az alan, döndürme, geri düşüş; jest testli).
  - **iOS:** `VNDetectDocumentSegmentationRequest` (yoksa `VNDetectRectanglesRequest`) ile dörtgen, Core Image `CIPerspectiveCorrection` ile düzeltme (algılama 1280 px küçük görüntüde, düzeltme tam çözünürlükte). Gerçek cihazda ayrı "Sayfayı tara" düğmesi: VisionKit `VNDocumentCameraViewController` (yalnız `isSupported` ise görünür; simülatörde yok; ilk sayfa alınır, kamera kendisi düzelttiği için otomatik algılama atlanır).
  - **Android:** ayrı "Sayfayı tara" düğmesi Google ML Kit Document Scanner ile çalışır (`com.google.android.gms:play-services-mlkit-document-scanner:16.0.0`, `modules/kopru-belge-tarayici/android/build.gradle`'da sabit; Google Play Hizmetleri tabanlı, model APK'ya gömülmez). Tarayıcı kendi arayüzünde kenar algılama, kırpma ve perspektif düzeltmeyi yapar; ilk sayfa JPEG olarak döner (galeri içe aktarma kapalı) ve iOS'taki taranmış fotoğraf gibi mevcut hazırlama hattına girer. `kameraTarayiciDestekli` yalnız Play Hizmetleri varsa `true` (yoksa düğme görünmez). **Galeri/kamera fotoğrafında köşe önerisi YOK:** ML Kit hazır bir fotoğraf için köşe veren API sunmaz, OpenCV gibi büyük bağımlılık eklenmedi; `algilamaDestekli` `false` kalır ve akış doğrudan elle kırpmadır.
  - **Sınırlar:** tek sayfa; Vision zemin/sayfa kontrastı düşükse ya da sayfa kadrajda küçükse (alan < %10) "algılanamadı" der; köşeler her zaman elle düzeltilebilir. Gerçek cihaz kamerasıyla, simülatör arayüz akışıyla ve Android'de denenmedi; algoritma eğik test görüntülerinde ana makinede doğrulandı (`docs/ekranlar/belge-algilama-*`). Belgesiz sahnede Vision tüm kareyi dörtgen verebilir; alan > %97 ise "algılanamadı" sayılır.

### Tarih seçici ve öğretmen ekleri (mobil)

- **Yeni yerel modüller (yeni dev build gerekir):** `@react-native-community/datetimepicker` (ders formu ve ders taşıma: gün, saat, bitiş tarihi) ve `expo-document-picker` (öğretmenin ödev/duyuruya PDF eklemesi). İkisi de `app.config.ts` eklentilerine girdi; sürümler `pnpm-workspace.yaml` kataloğunda SDK 58'in önerdiğine (`expo/bundledNativeModules.json`) sabit. Kurulumdan sonra `pnpm ios` / `pnpm android` ile yeniden derle (Metro'yu yenilemek yetmez; açık simülatördeki eski derleme `DateTimePicker`/`DocumentPicker` native modülünü bulamaz). iOS belge seçici izin metni istemez; `expo-image-picker` fotoğraf izin metni ek kullanımını da anlatacak şekilde güncellendi.
- **Tarih/saat:** seçici Türkçe yerel ayar, 24 saat ve kurum saat dilimiyle (`timeZoneName`) açılır; seçilen an `lib/saat` ile kurum yerel tarih/saatine (`YYYY-MM-DD`, `SS:DD`) çevrilir, UTC'ye çeviri formda eskisi gibi `yerelDenUtc` ile yapılır (cihaz saat dilimine güvenilmez). iOS'ta alanın altında satır içi, Android'de sistem diyaloğu. Bileşen: `src/ui/TarihSaatSecici.tsx`.
- **Ek yükleme** (`src/ek/`): ödev (en çok 10, `odev_eki`) ve duyuru (en çok 5, `duyuru_eki`) PDF (`expo-document-picker`) ve galeriden fotoğraf (`expo-image-picker` → `fotoHazirla` ile JPEG) ekler. Yükleme, soru fotoğrafıyla aynı kalıcı yükleme hattından (`YuklemeKuyrugu`: izin → presigned PUT → `tamam` → `hazir`) geçer; tür/boyut/adet kuralları ve hata metinleri web ile aynıdır (`contracts` + `ogrenme.ek.hata.*`). Dosyalar `hazir` olmadan ödev/duyuru kaydedilemez. Jest'te yerel modüller `jest.setup.js` içinde sahtelenir.

### Bildirimler (mobil)

Bildirim servisi çekirdeğinin (`services/bildirim`) mobil yüzü: push kaydı, gelen kutusu, derin bağlantı ve tercihler. Kod `src/bildirim/` (yönetici, saf eşleme, platform sarmalı), `src/ekranlar/bildirim/` (zil, izin kartı, kutu, tercihler, afiş), `src/uygulama/bildirim.ts` (sorgular).

- **Yerel modül:** `expo-notifications` (katalogda `~58.1.8`; config eklentisi `app.config.ts`, iOS `aps-environment`: `APP_PUSH_MODU=production` değilse `development`). Native modül olduğundan **yeni geliştirme derlemesi** gerekir (`npx expo prebuild --platform ios --no-install --clean`, `pod install` için `LANG=en_US.UTF-8`, sonra yukarıdaki xcodebuild yolu ya da `pnpm ios`).
- **Ortam:** `EXPO_PUBLIC_BILDIRIM_URL` bildirim servisinin adresidir (boşsa `EXPO_PUBLIC_API_URL`; yerelde `http://localhost:4002`). `EXPO_PUBLIC_EAS_PROJE_ID` gerçek Expo push belirteci için EAS proje kimliğidir (yoksa `app.config` `extra.eas.projectId` aranır). **`EXPO_PUBLIC_PUSH_SAHTE=1`** (yalnız `__DEV__`): gerçek belirteç alınamayan simülatörde cihazı `ExponentPushToken[sahte-<cihaz kimliği>]` ile kaydeder; servis `BILDIRIM_PUSH_SAGLAYICI=log` ile çalışırken gönderim "başarılı" sayılır (gerçek `expo` sağlayıcısı sahte belirteci reddeder).
- **İzin zamanı (karar):** ilk açılışta sorulmaz. Giriş + KVKK + kurum seçiminden sonra **Bugün**'de bir açıklama kartı görünür ("Ödev ve cevap bildirimlerini kaçırma"); "Bildirimleri aç" sistem izin penceresini açar, "Şimdi değil" kartı 3 gün gizler. İzin reddedilmişse aynı yerde nazik bir kart ("Bildirimler kapalı") "Ayarları aç" ile iOS/Android ayarlarını açar (sistem penceresi ikinci kez çıkmaz); "Kapat" 14 gün gizler. Profil > Bildirim tercihleri'nde de izin durumu ve aynı eylem vardır.
- **Cihaz kaydı:** kalıcı cihaz kimliği (UUIDv7, MMKV `kopru.bildirim.cihaz`, çıkışta silinmez). İzin verilmişse giriş + KVKK + kurum seçimi tamamlanınca (kullanıcı başına bir kez), Expo belirteci değişince ve uygulama 6 saatten uzun sonra öne gelince `PUT /v1/bildirim/cihazlar`; belirteç alınamazsa kayıt atlanır (hata gösterilmez). Çıkışta `DELETE .../cihazlar/{cihaz_kimligi}` oturum belirteci hâlâ geçerliyken gider (`oturum.cikis` önce `cikisOncesi` kancasını bekler, en çok 8 sn, hata çıkışı engellemez). Oturum 401 ile düşerse silme yapılamaz; aynı cihazı başka kullanıcı kaydedince sunucu eski kaydı pasifler.
- **Bildirime dokunma:** `data: { derin_baglanti, bildirim_id }` → `baglantiRotasi` (saf; `src/bildirim/baglanti.test.ts`). `kopru://soru/<id>` → soru detayı; `odev/<id>` → öğrenci teslim, personel özet; `ders`/`yoklama` → Dersler (öğrenci Bugün; `yoklama/<dersId>` personel yoklama ekranı); `kayit` → Kayıtlarım; `karakter`/`motivasyon`/`seri` → Karakterim (modül kapalıysa Bugün); `bugun` → Bugün; `duyuru` ve bilinmeyenler (ya da rol/modül uymuyorsa) → gelen kutusu. Uygulama kapalıyken dokunma, oturum/kurum hazır olana kadar (en çok 5 dk) bekler. Veride `kurum_id` varsa (servis şimdilik yollamaz) o kuruma geçilir; yoksa mevcut kurum kullanılır. Dokunulan bildirim okundu işaretlenir; uygulama öndeyken gelen bildirim sistem afişi yerine uygulama içi afiş olur.
- **Rozet:** Bugün'deki zil, etkin kurumun okunmamış sayısını gösterir ve uygulama simgesi rozetini aynı sayıya eşitler (sunucu push'ta tüm kurumların toplamını yollar).
- **Simülatörde push denemesi:** `xcrun simctl push <udid> <bundle-id> yük.json` (yük: `{"aps":{"alert":{"title":"…","body":"…"}},"derin_baglanti":"kopru://soru/<id>","bildirim_id":"<id>"}`). Veri doğrudan gerçek APNs bildirimlerinin `userInfo`'su gibi gelir. Uçtan uca veri için `apps/mobile/scripts/bildirim-akisi.sh` (kullanım başlığında; servisler `services/bildirim/scripts/bildirim-akisi.sh` başlığındaki gibi kurulur, ayrı NATS ve portlarla).

### Duyurular ve Bugün (mobil)

- **Duyurular:** `src/ekranlar/duyuru/` (liste, detay, yazma, Bugün kartı), `src/uygulama/duyuru.ts` (sorgular), `src/duyuru/metin.ts` (bağlantı ayrıştırma). Adaptör `adaptorler.bildirim.duyuru*` (`gercekBildirim.ts`, mock `mockDuyuru.ts`). Rotalar `/duyurular`, `/duyuru/[id]`, `/duyuru-yaz` (`?id=` taslak düzenler). Giriş noktaları: Bugün kartı, Profil > Duyurular, bildirim kutusu başlığı. `duyuru` modülü kapalıysa hepsi gizli; `kopru://duyuru/<id>` modül kapalıysa kutuya düşer.
- **Alıcı:** sabitler üstte, okunmamış vurgusu (renk + nokta + metin), çek-yenile, çevrimdışıyken kalıcı sorgu önbelleğinden. Detay açılınca bir kez okundu (yazar kendi duyurusunda saymaz). Gövde düz metin; yalnız `http/https` bağlantıları uygulama içi tarayıcıda açılır.
- **Yazar:** öğretmen kendi grupları, yönetici/sahip grup ya da tüm kurum (roller: öğrenci/öğretmen). Taslak kaydet ya da onaylı yayınla; "Yazdıklarım" listesinde ve detayda "okunan / alıcı". Okuyanlar listesi (adlarla) mobilde yok.
- **Bugün:** her kart kendi sorgusunu yönetir (`KartHatasi`/`KartYukleniyor`); bir servis yanıt vermezse yalnız o kart hata gösterir. Öğrenci: kompakt karakter+seri+hedef, hemen altında Odaklan/Soru sor, sonra duyuru, görevler, ödevler. Öğretmen: saat sıralı dersler (yoklaması alınmamış olan işaretli, birebirde tek dokunuşla "Geldi"), cevap bekleyen sorular, hızlı eylemler (ders ekle, ödev ver, öğrenci ekle), önceki derslerin yoklaması.
- **Soğuk açılış ölçümü:** `src/lib/olcum.ts` (yalnız `__DEV__`) Metro'ya `[olcum] ...` yazar; `apps/mobile/scripts/soguk-acilis-olcumu.sh <metro-log>` uygulamayı öldürüp yeniden açar ve toplam süreyi basar. Soğuk açılışta kalıcı sorgu önbelleği artık silinmez (`uyelikSec` yalnız uyelikten uyelige geçişte temizler). Gelişmiş: Metro dosya izleyicisi bu Mac'te güvenilmez; kod değişince Metro'yu yeniden başlat.
- **Elle deneme:** `apps/mobile/scripts/duyuru-bugun-akisi.sh` (başlıktaki kurulum: ayrı NATS, api, bildirim, motivasyon + worker'lar).

### Abonelik, limit ve platform mesajı (mobil)

- **Ekran:** Profil > Abonelik (yalnız sahip; diğer roller bu uçları hiç çağırmaz). Plan, durum (deneme kalan gün, ek süre, askıda, iptal -> bitiş), kullanım çubukları, mağaza planları (`/planlar` + mağaza teklifleri), satın al, "satın alımları geri yükle", "aboneliği yönet" (App Store / Google Play ayar sayfası; web satın alma bağlantısı yok, Apple kuralı). Kurum iyzico/kurumsal ya da başka mağaza kanalından aboneyse satın alma kapalıdır ve açıklama görünür.
- **Mağaza arayüzü** (`src/magaza/`): `MagazaSaglayici` (`logIn(kurumId)`, `teklifleriGetir`, `satinAl`, `geriYukle`). Gerçek `react-native-purchases` (katalog 10.16.0) yalnız `EXPO_PUBLIC_REVENUECAT_IOS` / `_ANDROID` doluysa, iOS/Android'de ve Expo Go'da değilken **tembel** yüklenir; aksi halde sahte sağlayıcı (geliştirme, testler, simülatör). Config eklentisi gerekmez; native modül olduğundan **yeni geliştirme derlemesi** (`expo prebuild`/`pnpm ios`) şarttır. Mağaza ürünü api'nin `/planlar` yanıtındaki `magaza_urun_kodlari` (`{apple?, google?} | null`) ile plana eşlenir; alan boşsa plan "Yakında" görünür (Google ürün kimliğinde `:temelplan` eki yok sayılır). Sahte sağlayıcının teklifleri (`kopru.<plan>.<aylik|yillik>`) yalnız mock/geliştirme içindir.
- **Satın alma sonrası:** sunucu aktivasyonu RevenueCat webhook'uyla olur; istemci `GET .../abonelik`'i en çok 15 sn yoklar, aktif olmazsa "işleniyor" mesajı + "durumu yenile".
- **Limit/askı:** her adaptör hatası izlenir (`abonelik/uyari.ts`): `402 plan_limiti` -> "Planını yükselt" sayfası (sahibe abonelik ekranı, diğer rollere "kurum sahibine bildir"), `402 abonelik_gerekli` -> salt okunur şeridi, `403 kurum_askida` -> askı ekranı. Sahibe deneme bitimine <= 3 gün kala şerit.
- **Platform mesajı:** açılışta ve öne gelişte `GET /v1/platform-mesaji`; kapatılan mesajın kimliği cihazda saklanır.
- **Mock senaryoları:** `EXPO_PUBLIC_MOCK_ABONELIK=deneme_bitiyor,mesaj` (virgüllü): deneme, deneme_bitiyor, ek_sure, askida, iptal, aktif_apple, aktif_google, aktif_iyzico, kurumsal, limit_dolu, salt_okunur, kurum_askida, mesaj.
- **Gerçek api denemesi:** `apps/mobile/scripts/abonelik-akisi.sh` (kullanıcı + kurum açar, `webhook` ile RevenueCat INITIAL_PURCHASE gönderir; başlığındaki adımlara bakın).

### Hesabım: verilerimi indir ve hesabımı sil (mobil)

App Store 5.1.1(v) ve KVKK m.11 için Profil > "Hesabım ve verilerim" (`src/ekranlar/hesabim/Hesabim.tsx`, rota `/hesabim`). Uçlar ve kurallar: [schema/kvkk-silme.md](schema/kvkk-silme.md) bölüm 6; adaptör `hesap.silme*` / `hesap.verilerimiIndir` (gerçek ve mock).

- **Verilerimi indir:** `GET /v1/hesap/ben/verilerim` JSON'u iOS'ta geçici `.json` dosyası olarak paylaş sayfasına verilir (sayfa kapanınca dosya silinir; `src/hesap/veriDisaAktar.ts`), Android'de `Share` yalnız metin paylaşır, JSON metin olarak gider. `eksik_servisler` doluysa kullanıcıya "bazı bölümler eksik olabilir" uyarısı çıkar.
- **Hesabımı sil:** durum ucu (`GET .../silme-talebi`) -> engel varsa açıklama + destek bağlantısı (`EXPO_PUBLIC_DESTEK_URL`, yer tutucu) -> yeniden doğrulama (yalnız telefon OTP: `kod-gonder`) -> onay adımı (30 gün, geri alınır, mağaza aboneliği ayrıca iptal edilmeli) -> `POST`. Bekleyen talep varsa ekran "silinmek üzere" + "Talebi geri al" (`DELETE`) gösterir; Bugün ekranlarında (öğrenci, öğretmen) üstte bilgi şeridi (`SilmeSeridi`) çıkar.
- **Dikkat:** yanlış kod `401 kod_gecersiz` döner ama oturum düşmemiştir; adaptör bunu `otp_gecersiz`e çevirir ve `401` yenileme/tekrar akışına sokmaz (yoksa kullanıcı çıkışa atılır ve yanlış deneme ikiye katlanır). `DELETE` ve `kod-gonder` gövdesizdir, `content-type` gönderilmez (testli).
- **Mock:** telefon `…7` ile bitenler kurum sahibi engelini, diğerleri yalnız OTP görür; OTP `123456`.
- **Gerçek api denemesi:** ayrı veritabanı + NATS ile api'yi ayağa kaldır, `/auth/otp/*` ile kullanıcı aç (`scripts/abonelik-akisi.sh` başlığı), uygulamayı `EXPO_PUBLIC_API_URL` ile derle; engel için kurumda ikinci bir üye (sınıf koduyla katılım) gerekir. Ekran görüntüleri: `apps/mobile/docs/ekranlar/hesabim-*.png`.

### Mağaza derlemesi (EAS, App Store / Google Play)

Dosyalar: `apps/mobile/eas.json` (profiller), `apps/mobile/app.config.ts` (kimlik, izinler, iOS gizlilik bildirimi), beyanlar [isletim/magaza-gizlilik.md](isletim/magaza-gizlilik.md), liste metinleri [isletim/magaza-listesi.md](isletim/magaza-listesi.md).

**Profiller**

| Profil        | Amaç                                              | Dağıtım  | Not                                                          |
| ------------- | ------------------------------------------------- | -------- | ------------------------------------------------------------ |
| `development` | Geliştirme istemcisi (simülatör)                  | internal | `EXPO_PUBLIC_API_MOCK=1` yalnız burada                       |
| `preview`     | Test kullanıcıları (TestFlight dışı ad hoc / APK) | internal | staging api (`EXPO_PUBLIC_API_URL`, yer tutucu), APNs üretim |
| `production`  | Mağaza                                            | store    | üretim api (yer tutucu), `autoIncrement`, APNs üretim        |

**Sürüm stratejisi:** `version` (kullanıcıya görünen, semver) `app.config.ts`'te elle artırılır; iOS `buildNumber` ve Android `versionCode` EAS tarafından uzaktan (`appVersionSource: remote`) ve production'da `autoIncrement` ile artar. `runtimeVersion` politikası `appVersion`: native bağımlılık/izin/eklenti değişince `version` artırılmalı (OTA güncelleme `expo-updates` ile gelecek; paket **kurulu değil**, ayrı karar).

**Üretim güvenliği (otomatik):** `eas.json` production profilinde `EXPO_PUBLIC_API_MOCK`, `EXPO_PUBLIC_PUSH_SAHTE`, `EXPO_PUBLIC_OLCUM_URL` bulunmaz (jest testi `src/eas.test.ts` bunu denetler). Ayrıca EAS `EAS_BUILD_PROFILE=production` verdiğinde `app.config.ts` > `uretimDenetimi` bu üçünün tanımlı olmasını ve `EXPO_PUBLIC_API_URL`'in `https://` dışında olmasını **derlemeyi durdurarak** reddeder (EAS ortam değişkeni ya da sırrı yanlışlıkla eklense bile).

**Hesaplar gelince yapılacaklar (sıra):**

1. Apple Developer Program (şirket, D-U-N-S) ve Google Play Console hesapları; App Store Connect'te uygulama kaydı (bundle id), Play Console'da uygulama oluşturma.
2. Kimlik: `APP_BUNDLE_ID` (varsayılan `com.koprudigital.app` yer tutucudur; mağazaya gönderildikten sonra değişmez), `APP_ADI`, `APP_SCHEME` değerlerini kesinleştir (EAS ortam değişkeni ya da `eas.json` `env`).
3. `eas login` + `cd apps/mobile && eas init` (proje kimliği oluşur) -> `EAS_PROJE_KIMLIGI` (`app.config.ts` `extra.eas.projectId`) ve `EXPO_PUBLIC_EAS_PROJE_ID` olarak ayarla (Expo push belirteci için gerekli).
4. `eas.json` yer tutucularını doldur: `EXPO_PUBLIC_API_URL` (preview ve production), `submit.production.ios.ascAppId` / `appleTeamId`, Android servis hesabı anahtarı (`google-play-servis-hesabi.json`, **depoya girmez**; EAS sırrı ya da yerel dosya).
5. Kimlik bilgileri: `eas credentials` (iOS dağıtım sertifikası/profil: EAS yönetsin; Android upload keystore: EAS üretsin ve yedeğini güvenli yerde sakla). Push: APNs anahtarı (`.p8`) ve FCM v1 hizmet hesabı EAS'a yüklenir; `APP_PUSH_MODU=production` zaten profillerde.
6. RevenueCat: iOS/Android genel SDK anahtarları (`EXPO_PUBLIC_REVENUECAT_IOS` / `_ANDROID`), mağaza ürünleri ve `/planlar` `magaza_urun_kodlari` eşlemesi; ayrıntı yukarıdaki Abonelik bölümünde. RevenueCat'i yurt dışı işleyici olarak KVKK envanterine ekle (magaza-gizlilik.md).
7. Mağaza içeriği: gizlilik politikası, destek ve hesap silme URL'leri canlıya al; `magaza-listesi.md` yer tutucularını doldur; App Privacy / Data safety formlarını `magaza-gizlilik.md`'ye göre gir; yaş derecelendirmesi anketleri; ekran görüntüleri; inceleme hesapları.
8. Derleme: `eas build --profile preview --platform all` (cihazlarda dene), sonra `eas build --profile production --platform all` ve `eas submit --profile production`. Android'de ilk gönderim Play Console'da elle (ilk APK/AAB yüklemesi), dahili test kanalı (`track: internal`) önerilir.
9. Doğrulama: yerelde `EAS_BUILD_PROFILE=production EXPO_PUBLIC_API_URL=https://api.kopru.example npx expo config --type public` temiz çıkmalı; `npx expo prebuild --no-install --clean` sonrası `ios/Kopru/PrivacyInfo.xcprivacy` ve `android/app/src/main/AndroidManifest.xml` (izin listesi) gözle denetlenir.

**Yerel Release derlemesi (simülatör):** `cd apps/mobile && LANG=en_US.UTF-8 CI=1 EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo run:ios --configuration Release --device <udid> --no-bundler` (JS paketi uygulamaya gömülür; Metro yok). Soğuk açılış ölçümü için bkz. aşağıda.

### Soğuk açılış ve oturum anlığı (mobil)

Hedef: soğuk açılışta ilk dolu "Bugün" karesi <= 1 sn. Ölçüm Release derlemesinde `scripts/soguk-acilis-release.sh` ile yapılır (derleme `EXPO_PUBLIC_OLCUM_URL` ile; `olcum.ts` isaretçiyi yerel dinleyiciye gönderir, üretimde yasak). Dev derlemesi için eski `scripts/soguk-acilis-olcumu.sh` (Metro log) kalır.

- **Ölçümler (iPhone 17 simülatörü, Release, `simctl launch`'tan ilk dolu "Bugün" karesine; `simctl launch` komutunun kendi yükü ~0,33 sn dahildir, düşülürse gerçek süre o kadar kısadır; 6-7 deneme ortalaması):**

  | Durum                                      | Önce     | Sonra    | Dağılım (sonra)                                 |
  | ------------------------------------------ | -------- | -------- | ----------------------------------------------- |
  | Ağ gecikmesi yok (localhost)               | ~1,47 sn | ~1,35 sn | native+paket ~1,15 sn, JS ~0,19 sn (önce ~0,30) |
  | ~230 ms/istek (4G benzeri, gecikme vekili) | ~2,05 sn | ~1,34 sn | JS ~0,19 sn (önce ~0,89)                        |

  Düzeltilmiş (simctl yükü düşülmüş) gerçek soğuk açılış: gecikmesiz ~1,0 sn, ağ gecikmeliyken ~1,0 sn (önceden 1,7 sn). **En büyük kalem artık JS değil: native süreç başlangıcı + React Native/Hermes + 9,7 MB paketin yüklenmesi (~0,8 sn, JS'ten önce)**; ağdan bağımsızdır. Sonraki adaylar: `inline requires`/paket küçültme, Skia/Rive/RevenueCat'in tembel yüklenmesi, gerçek cihazda ölçüm (simülatör cihazdan yavaştır). Ağ gecikmesini taklit eden vekil: yerel TCP vekili (api'yi başka porta alıp uygulamanın adresindeki portu vekille dinlemek).

- **Oturum anlığı (`src/oturum/anlik.ts`):** açılışta önce `oturumBilgisi` -> `uyelikSec` -> modül ayarları ağ çağrıları sırayla bekleniyordu. Artık son oturum özeti cihazda tutulur; belirteç (güvenli depoda) ve anlık varsa durum **ağ beklenmeden** `giris` + etkin kurum olarak kurulur ve ilk çizim kalıcı sorgu önbelleğinden yapılır; sunucu doğrulaması arka planda gelir (`tazele`): 401 -> çıkış, ağ hatası -> anlık korunur (çevrimdışı açılış), üyelik kalkmışsa ya da yeni KVKK metni gerekiyorsa etkin kurum kalkar.
- **Saklanan alanlar (MMKV `kopru.oturum-anligi`, sorgu önbelleğiyle aynı koruma):** kullanıcı `id` ve `adSoyad` (**telefon/e-posta saklanmaz**); üyelikler (`uyelikId`, `kurumId`, `kurumAd`, `kurumTur`, `rol`); KVKK kabul edilen sürüm etiketi; etkin üyelik kimliği, `moduller`, `vurgu`. Belirteç yok. Çıkışta, oturum kapanınca, 401'de ve KVKK onayı bekleyen oturumda **silinir/yazılmaz**.

### Doğrulama

```sh
pnpm --filter @kopru/mobile typecheck
pnpm --filter @kopru/mobile lint
pnpm --filter @kopru/mobile test
cd apps/mobile && npx expo-doctor
EXPO_PUBLIC_API_MOCK=1 npx expo export --platform ios     # paket derlenir mi
npx expo prebuild --no-install --clean                    # native yapılandırma üretilir mi
```

Ekran görüntüleri: `apps/mobile/docs/ekranlar/`.

## Geliştirmede OTP kodu ve betikler

Geliştirmede SMS sağlayıcısı `log`'dur: OTP kodu api'nin günlüğüne `[DEV SMS]` satırıyla (`dev_telefon`, `dev_kod` alanları) yazılır; sabit kod yoktur. Üretim kipinde kod loga yazılmaz. Web/admin mock modunda kod `123456`'dır. Uçtan uca betikler (`services/*/scripts/*.sh`) ortak yardımcıyı kullanır: `services/api/scripts/otp-giris.sh` (`otp_oturum <anahtar> [ad]`); kodu `API_LOG` (varsayılan `/tmp/api<port>.log`) dosyasından okur, bu yüzden api `> /tmp/api<port>.log 2>&1 &` ile başlatılır. OTP hız sınırına (IP başına saatte 20) takılmamak için api `API_TRUST_PROXY=127.0.0.1,::1` ile başlatılır; yardımcı her istekte rastgele `X-Forwarded-For` gönderir. Web e2e-gerçek yardımcıları kodu veritabanından (`hesap.dogrulamalar`), admin e2e-gerçek ise `GERCEK_API_LOG` dosyasından okur.

## api: güvenlik (oturum iptali, `withSistem`, e-posta doğrulama)

- **Oturum iptali.** `POST /auth/cikis` aynı `sid`'li erişim belirteçlerini NATS KV `iptal` kovasına yazar; `@kopru/service-kit` her serviste istek başına kontrol eder ([ADR 0008](adr/0008-erisim-belirteci-iptali-sid-listesi.md)). `NATS_URL` yoksa süreç içi depo kullanılır (yalnızca tek süreç). NATS erişilemezse okuma fail-open'dır.
- **`withSistem()`** yalnızca `services/<servis>/src/sistem/**` altında çağrılır (ESLint `kopru/sistem-siniri`, test dosyaları muaf). Modül kodu, `src/sistem/` altındaki adlandırılmış bir fonksiyonu (örn. `kurumOlusturSistem`) iş gövdesiyle çağırır; eylem adı ve neden orada sabittir.
- **E-posta.** `API_EPOSTA_SAGLAYICI=smtp` ile doğrulama ve davet e-postaları SMTP'ye (yerelde Mailpit `localhost:1025`, arayüz `http://localhost:8025`) gider; varsayılan `log` hiçbir şey göndermez. Doğrulama bağlantısı `${API_WEB_URL}/eposta-dogrula?belirtec=...`; yeniden gönderme `POST /auth/eposta/dogrulama-gonder`. Doğrulama durumu `GET /v1/hesap/ben` yanıtında `kullanici.eposta_dogrulandi`. E-posta giriş yöntemi değil profil alanıdır: tek giriş yöntemi telefon OTP'dir (ADR 0004, 2026-12-04; `eposta/kayit`, `eposta/giris`, sosyal giriş ve `API_EPOSTA_KAYIT_DOGRULAMALI`, `API_GOOGLE_*`, `API_APPLE_*` kalktı). `API_OTURUM_YENILEME_TOLERANS_SN` (varsayılan 30) oturum belirteci dönüşümü toleransıdır (S1-11).
- **Web adresi.** `API_WEB_URL` (varsayılan `http://localhost:3000`) davet bağlantılarının tabanıdır: `${API_WEB_URL}/davet/<belirtec>`. E-posta doğrulama bağlantısı şimdilik `API_PUBLIC_URL` (api) üzerinden gider.
- **Oturum yönetimi.** `GET /v1/hesap/oturumlar`, `DELETE /v1/hesap/oturumlar/:id`, `POST /v1/hesap/oturumlar/tumunu-kapat`: sonlandırılan oturumun satırı silinir ve `sid` iptal listesine yazılır (erişim belirteci anında 401); denetim kaydı `hesap.denetim_kayitlari`na yazılır.
- Oturum, toplu davet ve toplu modül akışı: `services/api/scripts/oturum-akisi.sh` (başındaki açıklamaya bak; ayrı `api_g` veritabanı, port 4300).
- Uçtan uca deneme: `services/api/scripts/guvenlik-akisi.sh` (başındaki açıklamaya bak; ayrı `api_d` veritabanı, port 4200).
