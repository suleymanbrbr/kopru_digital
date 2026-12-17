# Dağıtım ve işletim: Docker imajları ve Kamal

Karar kaydı: [ADR 0005](../adr/0005-dagitim-docker-kamal.md) (topoloji, sağlayıcı koşulları, değişiklik notu), [ADR 0009](../adr/0009-guvenilir-proxy-istemci-ip.md) (güvenilir proxy). Barındırma sağlayıcısı **henüz seçilmedi**; sunucu adresleri, kayıt defteri ve alan adları yapılandırmada `<YER_TUTUCU>` olarak durur ve ilk dağıtımdan önce doldurulur.

## Özet

| Parça                 | Nerede                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Altı imaj             | `services/{api,motivasyon,bildirim,medya}/Dockerfile`, `apps/{web,admin}/Dockerfile` (bağlam: repo kökü)                                |
| Kamal yapılandırması  | `config/deploy.yml` (ortak) + `config/deploy.staging.yml` / `config/deploy.production.yml` (hedefe özel)                                |
| Servis seçimi         | `KOPRU_SERVIS=api\|motivasyon\|bildirim\|medya\|web\|admin` (her uygulama ayrı bir Kamal service'i)                                     |
| Sırlar                | `.kamal/secrets-common`, `.kamal/secrets.<hedef>` (git'e girmez; örnek: `.kamal/secrets.example`)                                       |
| Göç                   | `.kamal/hooks/pre-deploy` (owner rolü, yeni imajdan)                                                                                    |
| Sıralı dağıtım        | `infra/scripts/dagit.sh <hedef> [servis...]`                                                                                            |
| Demo (tek makine)     | `config/deploy.demo.yml`, [demo-kurulumu.md](demo-kurulumu.md) (kapalı grup, yalnız web, ücretsiz)                                      |
| Staging provası       | `scripts/staging-prova/` (Docker içinde sunucu + Kamal; bkz. "Staging provası"); sağlayıcı: [karşılaştırma](saglayici-karsilastirma.md) |
| Yerel üretim denemesi | `infra/docker/compose.prod-yerel.yaml` + `infra/scripts/duman-testi.sh`                                                                 |

Roller: her servis uygulamasında `web` (HTTP, kamal-proxy önünde) ve `worker` (aynı imaj, `node dist/worker.js`, HTTP yok). `web` ve `admin` yalnız `web` rolü çalıştırır.

## İmajlar

- Çok aşamalı: `manifestler` (yalnız `package.json` + kilit dosyası; bağımlılık katmanı kaynak değişince yeniden kurulmaz) → `build` (`pnpm install --frozen-lockfile --filter '<paket>...'`, `pnpm run build` bağımlılık sırasıyla) → `runtime` (`node:24-slim`, kullanıcı `node`).
- Servisler: `pnpm deploy --prod --legacy` yalnız üretim bağımlılıklarını ve derlenmiş çıktıyı (`dist`, `migrations`) çıkarır. Kilit dosyası, `better-auth` gibi paketlerin isteğe bağlı eş bağımlılıklarını (next, playwright, vitest...) çözdüğü için bunlar deploy'a girer; Dockerfile sunucuda hiç yüklenmeyen bu paketleri siler ve yalnız glibc ikililerini kurar (`supportedArchitectures`). `sharp` (medya) önceden derlenmiş glibc ikilisiyle gelir; derleme araçları gerekmez.
- Web ve admin: Next.js `output: 'standalone'`, yalnız `NEXT_STANDALONE=1` ile (imaj derlemesi). Yerel geliştirme, e2e ve `next start` akışı değişmez. `NEXT_PUBLIC_*` değerleri **derleme zamanında** gömülür; üretim imajında `NEXT_PUBLIC_API_MOCK` verilmez. `API_URL`, `MEDYA_URL`, `BILDIRIM_URL`, `MOTIVASYON_URL` çalışma zamanında okunur.
- Aynı imaj üç iş yapar (komutla seçilir):

  ```sh
  docker run kopru/api                                      # HTTP: node dist/main.js
  docker run kopru/api node dist/worker.js                  # worker
  docker run kopru/api node dist/db/migrate-cli.js migrate  # göç (DATABASE_OWNER_URL ile)
  ```

  Diğer yönetim komutları da imajdadır: `node dist/platform-yonetici-ekle-cli.js`, `node dist/olaylari-yeniden-yayimla-cli.js`, `node dist/abonelik-kurumsal-cli.js` (api; `kamal app exec --reuse` ile).

- `HEALTHCHECK` (`infra/docker/saglik.mjs`, kabuk/curl gerekmez): HTTP süreçlerinde `GET /health` (web/admin: `/api/saglik`), worker'da `WORKER_SAGLIK_DOSYASI` dosyasının son 60 saniyede güncellenmiş olması.
- Build: `docker build -f services/api/Dockerfile -t kopru/api .` (repo kökünden). `.dockerignore` sırları (`.env*`, `.kamal/secrets*`), testleri, dokümanları ve mobil uygulamayı bağlamdan çıkarır.

## Sağlık uçları

| Uç                | Anlam                                                      | Kim kullanır                                |
| ----------------- | ---------------------------------------------------------- | ------------------------------------------- |
| `GET /health`     | Canlılık; bağımlılık denetlemez                            | Docker `HEALTHCHECK`                        |
| `GET /ready`      | Hazırlık: DB ve NATS (tanımlıysa); 200 ya da 503           | kamal-proxy dağıtım kapısı, yük dengeleyici |
| `GET /api/saglik` | web/admin canlılığı                                        | Docker `HEALTHCHECK`, kamal-proxy           |
| worker dosyası    | `WORKER_SAGLIK_DOSYASI` (`/tmp/worker-canli`) 10 sn'de bir | Docker `HEALTHCHECK` (worker rolünde)       |

kamal-proxy yeni sürümü `/ready` 200 verene kadar trafiğe almaz; eski sürüm sürerken yenisi yoksa dağıtım başarısız olur ve eskisi kalır.

## İlk kurulum (bir kez)

1. **Sanal makineler** (staging 1, production 2; ADR 0005): Ubuntu LTS, özel ağda. `deploy` kullanıcısı, `docker` grubunda, SSH anahtarıyla; parola girişi kapalı; yalnız yük dengeleyiciden 80/443 ve yönetim ağından 22 açık. Docker Engine kurulumu `kamal setup` ile otomatik yapılır (root ya da sudo gerekir); elle kurarsanız `docker` grubuna `deploy`'u ekleyin.
2. **Veri katmanı** (uygulama VM'lerinde değil): PostgreSQL (birincil + replika, pgBackRest), NATS JetStream (`-js`, dosya depolamalı), S3 uyumlu depolama (`medya-ozel` kovası; kovada tarayıcı PUT için CORS kuralı: izinli origin web alan adı, yöntemler `GET, PUT, HEAD`). Bu repoda altyapı kurulumu yoktur; gereksinimler ADR 0005'te.
3. **PostgreSQL rolleri ve veritabanları**: her servis için `<servis>` veritabanı ve `<servis>` (sahip, giriş yapabilen), `<servis>_owner` (girişsiz), `<servis>_app` (`NOBYPASSRLS`), `<servis>_sistem` (`BYPASSRLS`) rolleri; yerel örnek `infra/docker/postgres/init/01-roles-and-databases.sql`. Göç koşucusu rolleri `if not exists` oluşturmayı dener ama üretimde yetkiyi altyapı verir; şifreleri sır deposundan atayın (`ALTER ROLE ... PASSWORD`). `<servis>_APP_PASSWORD` göç değişkenleri yalnız geliştirme içindir, üretimde **verilmez**.
4. **Kayıt defteri** (Türkiye'de, özel): `KAYIT_DEFTERI_ADRESI` ve `KAYIT_DEFTERI_KULLANICI` ortam değişkenlerini verin (`config/deploy.yml` bunları okur; `pre-deploy` hook'u da aynı değişkeni kullanır; verilmezse yer tutucu kalır ve hook durur), parolayı `KAMAL_REGISTRY_PASSWORD` sırrına koyun. Kayıt defterine yalnız CI/dağıtım makinesi yazar, sunucular okur.
5. **Alan adları ve TLS**: staging'de değerler ortam değişkenlerinden gelir (`STAGING_ALAN_ADI`, `STAGING_TLS`, ... aşağıdaki "Staging" bölümü); production'da `deploy.production.yml` başındaki `<ALAN_ADI>` yer tutucularını doldurun. Production'da TLS yük dengeleyicide sonlanır (`ssl: false`; iki sunucuda Kamal Let's Encrypt desteklemez). Staging tek sunucuda varsayılan olarak Let's Encrypt kullanır (`STAGING_TLS=letsencrypt`); önünde yük dengeleyici varsa `STAGING_TLS=yok`.
6. **Kamal**: dağıtım makinenize Kamal 2 kurun (`gem install kamal` ya da `docker run ghcr.io/basecamp/kamal`; sürüm 2.12 ile doğrulandı). `kamal config -d staging` komutuyla şema doğrulanır (hata yoksa yapı geçerlidir):

   ```sh
   KOPRU_SERVIS=api kamal config -d staging --version deneme
   ```

7. **Ağ ve güvenilir proxy** (ADR 0009): **ilk dağıtımdan önce**, sunucuda `kamal` ağını sabit bir alt ağla kendiniz oluşturun (Kamal ağı yoksa kendisi yaratır, alt ağı Docker seçer ve `TRUST_PROXY` için dağıtımdan sonra öğrenmek gerekirdi):

   ```sh
   ssh deploy@<sunucu> docker network create --subnet 172.30.0.0/16 kamal
   ```

   Sonra aynı değeri `STAGING_KAMAL_AG` (production: `deploy.production.yml` içindeki `<KAMAL_AG_ALT_AGI>`) olarak verin. `*`, `true` ve `/0` kabul edilmez; servis açılışta durur. Servisler genel internete doğrudan açılmaz, yalnız kamal-proxy üzerinden. Alt ağ, sağlayıcının özel ağıyla (VPC) çakışmamalıdır.

8. **Sırlar**: `.kamal/secrets.example`'ı kopyalayıp `sir-oku` yer tutucularını sır yöneticinizin komutuyla değiştirin (aşağıdaki liste).
9. `kamal setup` her servis için bir kez (`KOPRU_SERVIS=<servis> kamal setup -d <hedef>`): Docker'ı, `kamal` ağını ve `kamal-proxy`'yi sunucuya kurar. kamal-proxy sunucu başına bir kez çalışır; sonraki servisler aynı proxy'ye kaydolur.

### Yönlendirme

Tek alan adında yol tabanlı yönlendirme (ADR 0005 uygulama notu): `api_alan` → `api`; `/v1/dosyalar` → `medya`; `/v1/bildirim` → `bildirim`; `/v1/motivasyon` → `motivasyon` (kamal-proxy `path_prefix`, en uzun önek kazanır). `/ic/*` yolları hiçbir önekle dışarı açılmaz; **api'de ise** kök önek tüm yolları kapsar; `/platform/*` yalnız `PLATFORM_IP_IZINLI` ile korunur. İsterseniz `/platform` yolunu yük dengeleyicide de engelleyin. Presigned yükleme adresi doğrudan S3'e gider (`S3_GENEL_ENDPOINT`). Web ve admin ayrı alt alan adlarındadır; **admin için kaynak IP kısıtını yük dengeleyicide uygulayın** (kamal-proxy IP filtresi sunmaz).

## İlk dağıtım ve sürümler

```sh
infra/scripts/dagit.sh staging                  # api -> motivasyon -> bildirim -> medya -> web -> admin
infra/scripts/dagit.sh production api web        # yalnız belirtilenler
KOPRU_SERVIS=api kamal deploy -d production      # tek servis
```

Her `kamal deploy`: imajı derler ve kayıt defterine iter (etiket: git sha; temiz ve işlenmiş ağaç ister) → `pre-deploy` hook'u göçü çalıştırır → yeni konteyner kalkar, `/ready` 200 verene kadar beklenir → trafik yeniye geçer, eskisi durur (sıfır kesinti) → `worker` rolü yenilenir. Çok sunuculu production'da Kamal sunucuları sırayla (rolling) günceller; kısa süre iki sürüm bir arada çalışır.

**Sıra kuralı:** olay üreticisi/şema sahibi önce (api), tüketiciler sonra. Olay sözleşmesi değişirse yeni alanlar önce tüketicide isteğe bağlı kabul edilir, sonra üretici yayınlar.

## Geri alma

```sh
KOPRU_SERVIS=api kamal rollback <git_sha> -d production   # son 5 sürüm konteyneri tutulur (retain_containers)
KOPRU_SERVIS=api kamal app details -d production          # çalışan sürümler
```

Geri alma yalnız uygulamayı döndürür, **göçü geri almaz**. Bu yüzden göçler genişlet-daralt kuralına uymalıdır: bir önceki sürüm, güncel şemayla çalışabilmelidir.

## Göç kuralları (genişlet-daralt)

- Göç `<servis>_owner` rolüyle, **yeni imajdan**, uygulama konteynerleri başlamadan önce çalışır; başarısızsa dağıtım durur ve eski sürüm kalır. Owner bağlantısı (`<SERVIS>_DATABASE_OWNER_URL`) uygulama ortamına girmez.
- **Genişlet:** yeni sütun/tablo/indeks eklenir (sütun `NULL` ya da varsayılanlı), yeni kod hem eski hem yeni şemayla çalışır. **Daralt:** eski sütunu kaldırma, bir sonraki sürümde (eski kod artık çalışmıyorken).
- Uzun kilit tutan göç yasak: `ALTER TABLE ... TYPE`, kilitleyen indeks. `CREATE INDEX CONCURRENTLY` kullanılır (göç koşucusu işlem dışı çalıştırmayı desteklemiyorsa ayrı, elle uygulanan bir adım olarak planlayın ve göçe not düşün).
- Göçü değiştirmeyin, yeni dosya ekleyin: uygulanmış dosyanın özeti denetlenir.
- Her tablo `kurum_id` + RLS + izolasyon testi taşır (ADR 0003).
- Çok sunuculu rolling güncellemede göç birincil sunucuda bir kez çalışır; iki sürüm aynı şemayla bir arada çalışabilmelidir.

## Sırlar ve ortam değişkenleri

Sır dosyasındaki ad `<SERVIS>_<DEĞİŞKEN>` biçimindedir, konteyner öneksiz görür. **Örnek değer yazılmaz.** "Z" zorunlu, "İ" isteğe bağlı. Tüm servislerde ortak (deploy yapılandırmasındaki düz değerler): `NODE_ENV=production`, `PORT`, `LOG_LEVEL`, `HOST`, `NATS_URL` (Z), `TRUST_PROXY` (Z, Kamal ağı alt ağı; boş bırakılırsa proxy'ye güvenilmez ve hız sınırları ortaklaşır), `AUTH_ENABLED` (motivasyon, bildirim ve medya için üretimde **zorunlu `true`**; `true` olmadan açılmazlar), `JWKS_URL` (Z, api dışı; `http://api:4000/.well-known/jwks.json`), `JWT_ISSUER` (api'nin `PUBLIC_URL`i ile aynı), `JWT_AUDIENCE`, `CORS_ORIGINS`, `RATE_LIMIT_MAX`, `DATABASE_POOL_MAX`, `OPENAPI_ENABLED` (üretimde varsayılan kapalı), `OTEL_EXPORTER_OTLP_ENDPOINT` (İ; yoksa telemetri kapalı), `WORKER_SAGLIK_DOSYASI` (yalnız worker rolü), `URETIM_YER_TUTUCU_IZINLI` (İ; yalnız staging, production'da **verilmez**; bkz. "Üretim yapılandırma denetimi").

| Servis     | Değişken (sır adı: `<SERVIS>_...`)                                                   | Tür | Durum | Not                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------ | --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tümü       | `KAMAL_REGISTRY_PASSWORD`                                                            | sır | Z     | Kayıt defteri parolası                                                                                                                                                                                                                                                                                                                       |
| tümü (göç) | `<SERVIS>_DATABASE_OWNER_URL`                                                        | sır | Z     | Yalnız `pre-deploy` hook'u; owner rolüne geçebilen kullanıcı                                                                                                                                                                                                                                                                                 |
| api        | `DATABASE_URL`                                                                       | sır | Z     | `api_app` (RLS'e tabi)                                                                                                                                                                                                                                                                                                                       |
| api        | `DATABASE_SISTEM_URL`                                                                | sır | Z     | `api_sistem` (BYPASSRLS; worker, outbox relay)                                                                                                                                                                                                                                                                                               |
| api        | `BETTER_AUTH_SECRET`                                                                 | sır | Z     | >= 32 karakter; üretimde varsayılanla açılmaz                                                                                                                                                                                                                                                                                                |
| api        | `KAYNAK_PAROLA_ANAHTARI`                                                             | sır | Z\*   | 32 bayt base64; yoksa ders kaydı parolası uçları 503 (\*kayıt özelliği için)                                                                                                                                                                                                                                                                 |
| api        | `PUBLIC_URL`, `WEB_URL`                                                              | düz | Z     | Herkese açık api adresi (JWT iss, Better Auth), web adresi (davet bağlantıları)                                                                                                                                                                                                                                                              |
| api        | `MEDYA_URL`                                                                          | düz | İ     | `http://medya:4003`; yoksa soru ekleri adressiz döner                                                                                                                                                                                                                                                                                        |
| api        | `MOTIVASYON_URL`, `BILDIRIM_URL`                                                     | düz | Z     | KVKK veri dışa aktarma/silme için iç adresler (`http://motivasyon:4001`, `http://bildirim:4002`); `KVKK_SERVIS_ZAMAN_ASIMI_MS` (İ, varsayılan 3000)                                                                                                                                                                                          |
| api        | `API_KVKK_ARALIK_MS`                                                                 | düz | İ     | KVKK işi aralığı (ms, worker); **önekli adla** okunur, varsayılan 3600000                                                                                                                                                                                                                                                                    |
| api        | `EPOSTA_SAGLAYICI`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `EPOSTA_GONDEREN`       | düz | Z     | Üretimde `smtp`; `log` e-posta göndermez ve yalnız `URETIM_YER_TUTUCU_IZINLI=eposta` ile kabul edilir. **E-posta kodu girişi yalnız `smtp` iken açılır** (`GET /auth/yontemler` → `eposta:true`); `log` iken `POST /auth/eposta-otp/*` `503 eposta_girisi_kapali` döner ve web/mobil e-posta sekmesini göstermez (telefon girişi etkilenmez) |
| api        | `SMTP_USER`, `SMTP_PASS`                                                             | sır | İ     | SMTP kimliği                                                                                                                                                                                                                                                                                                                                 |
| api        | `PLATFORM_IP_IZINLI`                                                                 | düz | Z     | `/platform/*` için IP/CIDR; **boşsa üretimde api açılmaz** (fail-fast)                                                                                                                                                                                                                                                                       |
| api        | `ODEME_IYZICO`                                                                       | düz | İ     | `kapali` \| `gercek` (`sahte` üretimde reddedilir)                                                                                                                                                                                                                                                                                           |
| api        | `IYZICO_API_KEY`, `IYZICO_SECRET_KEY`                                                | sır | İ     | `gercek` iken zorunlu                                                                                                                                                                                                                                                                                                                        |
| api        | `IYZICO_BASE_URL`, `IYZICO_PLAN_KODLARI`                                             | düz | İ     | Üretim adresi; `{"<plan>:<aylik\|yillik>": "<referans>"}`                                                                                                                                                                                                                                                                                    |
| api        | `REVENUECAT_WEBHOOK_SIRRI`                                                           | sır | İ     | Yoksa mağaza webhook'u kapalı (503)                                                                                                                                                                                                                                                                                                          |
| api        | `EARSIV_SAGLAYICI`                                                                   | düz | İ     | Şimdilik yalnız `log` (yer tutucu): üretimde `URETIM_YER_TUTUCU_IZINLI` içinde `earsiv` gerekir                                                                                                                                                                                                                                              |
| api        | `SMS_SAGLAYICI`                                                                      | düz | İ     | `log` (yer tutucu; üretimde `sms` izni gerekir) ya da `demo` (SMS gönderilmez, izin listesindeki numaralar `DEMO_GIRIS_KODU` ile girer; `GIRIS_IZIN_LISTESI=zorunlu` ister)                                                                                                                                                                  |
| api        | `GIRIS_IZIN_LISTESI`                                                                 | düz | İ     | `kapali` (varsayılan) \| `zorunlu`: yalnız giriş izni olanlar (platform listesi, etkin üyelik ya da bekleyen telefonlu davet) OTP alır/girer (`403 giris_izinli_degil`); liste yalnız istisnalar içindir                                                                                                                                     |
| api        | `KURUM_ACMA`                                                                         | düz | İ     | `platform` (üretim varsayılanı) \| `herkes` (geliştirme varsayılanı): `platform` iken `POST /v1/hesap/kurumlar` `403 kurum_acma_kapali`; kurumu yalnız platform yöneticisi açar (ADR 0012). Deploy yapılandırmaları açıkça `platform` yazar                                                                                                  |
| api        | `GIRIS_IZINLI_TELEFONLAR`                                                            | sır | İ     | Virgüllü E.164 tohum listesi (ilk giriş); etkin izin = bu liste ∪ `hesap.giris_izinleri`. Kişisel veri: Kamal sırrı                                                                                                                                                                                                                          |
| api        | `DEMO_GIRIS_KODU`                                                                    | sır | İ     | 6 hane; `SMS_SAGLAYICI=demo` iken zorunlu; üretimde zayıf kod (000000, 123456...) reddedilir                                                                                                                                                                                                                                                 |
| motivasyon | `DATABASE_URL`, `DATABASE_SISTEM_URL`                                                | sır | Z     | `motivasyon_app`, `motivasyon_sistem`                                                                                                                                                                                                                                                                                                        |
| motivasyon | `PLATFORM_IP_IZINLI`                                                                 | düz | Z     | **Boşsa üretimde motivasyon açılmaz** (fail-fast)                                                                                                                                                                                                                                                                                            |
| motivasyon | `HAFTALIK_ARALIK_MS`                                                                 | düz | İ     | Varsayılan 600000                                                                                                                                                                                                                                                                                                                            |
| bildirim   | `DATABASE_URL`, `DATABASE_SISTEM_URL`                                                | sır | Z     | `bildirim_app`, `bildirim_sistem`                                                                                                                                                                                                                                                                                                            |
| bildirim   | `PUSH_SAGLAYICI`                                                                     | düz | Z     | Üretimde `expo`; `log` yalnız `URETIM_YER_TUTUCU_IZINLI=push` ile (push göndermez)                                                                                                                                                                                                                                                           |
| bildirim   | `EXPO_ERISIM_BELIRTECI`                                                              | sır | İ     | Expo "enhanced security"                                                                                                                                                                                                                                                                                                                     |
| bildirim   | `EXPO_PUSH_URL`, `GONDERIM_ARALIK_MS`, `ZAMANLANMIS_ARALIK_MS`                       | düz | İ     | Varsayılanlar yeterli                                                                                                                                                                                                                                                                                                                        |
| medya      | `DATABASE_URL`, `DATABASE_SISTEM_URL`                                                | sır | Z     | `medya_app`, `medya_sistem`                                                                                                                                                                                                                                                                                                                  |
| medya      | `S3_ENDPOINT`                                                                        | düz | Z     | Servis içi S3 adresi (üretimde zorunlu)                                                                                                                                                                                                                                                                                                      |
| medya      | `S3_GENEL_ENDPOINT`                                                                  | düz | Z     | İstemciye verilen presigned adresin ana makinesi (genel erişilebilir olmalı)                                                                                                                                                                                                                                                                 |
| medya      | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                                           | sır | Z     |                                                                                                                                                                                                                                                                                                                                              |
| medya      | `S3_BUCKET`, `S3_REGION`, `S3_FORCE_PATH_STYLE`                                      | düz | Z/İ   | Kova `medya-ozel`; kova ve CORS altyapıdan (`S3_KOVA_YAPILANDIR` üretimde kapalı; demo ve staging `true`)                                                                                                                                                                                                                                    |
| medya      | `VARSAYILAN_KOTA_BAYT`, `ISLEME_ESZAMANLILIK`, `ISLEME_ARALIK_MS`, `BAKIM_ARALIK_MS` | düz | İ     | Varsayılanlar yeterli                                                                                                                                                                                                                                                                                                                        |
| web        | `API_URL`, `MEDYA_URL`, `BILDIRIM_URL`, `MOTIVASYON_URL`                             | düz | Z     | Kamal ağı adları (`http://api:4000` ...)                                                                                                                                                                                                                                                                                                     |
| web        | `WEB_CSP_EK_KAYNAKLAR`                                                               | düz | Z     | S3 uyumlu depolamanın **genel** adresi (CSP connect/img/media; presigned yükleme ve okuma için)                                                                                                                                                                                                                                              |
| web        | `WEB_GUVENILEN_PROXY_SAYISI`                                                         | düz | Z     | Önündeki güvenilen sıçrama sayısı (yük dengeleyici + kamal-proxy = 2); doğru değilse IP yanlış (ADR 0009)                                                                                                                                                                                                                                    |
| admin      | `WEB_CSP_EK_KAYNAKLAR`                                                               | düz | Z     | web ile aynı değer (S3 genel adresi)                                                                                                                                                                                                                                                                                                         |
| admin      | `API_URL`, `MOTIVASYON_URL`, `ADMIN_GUVENILEN_PROXY_SAYISI`                          | düz | Z     | Yukarıdakiyle aynı mantık                                                                                                                                                                                                                                                                                                                    |

Not: web ve admin `NEXT_PUBLIC_*` değişkenlerini derleme zamanında okur; çalışma zamanı sırrı taşımazlar. **`NEXT_PUBLIC_API_MOCK` üretimde asla tanımlanmaz** (BFF sahte kimliğe düşer): imaj derlemesi `--build-arg NEXT_PUBLIC_API_MOCK=...` ile hata verir, imaj başlatıcısı (`next-baslat.mjs`) ortamda tanımlıysa açılmayı reddeder. Denetim yalnız imajın içindedir; yerel `next start` ve e2e akışı etkilenmez.

## Üretim yapılandırma denetimi (fail-fast)

`NODE_ENV=production` iken her servis (api, motivasyon, bildirim, medya; HTTP ve worker süreci) açılışta yapılandırmasını denetler (`packages/service-kit/src/uretim.ts`: `uretimYapilandirmasiniDenetle`; her servis kuralını kendi `config.ts: uretimKurallari`'nda verir). Sahte/yer tutucu/geliştirme değeri varsa süreç **açılmaz** ve **tüm** ihlaller tek hatada Türkçe listelenir (`Ortam değişkenleri geçersiz: - SMS_SAGLAYICI: ...`). Geliştirmede ve testte denetim etkisizdir. web/admin imajlarında karşılığı `infra/docker/next-baslat.mjs`'tir.

İki tür ihlal vardır:

- **Güvenlik** (dev sırrı, sahte ödeme, `AUTH_ENABLED` kapalı, boş `PLATFORM_IP_IZINLI`/`TRUST_PROXY`, dev S3 kimlikleri...): hiçbir ayarla atlanamaz.
- **Yer tutucu sağlayıcı** (`log`): gerçek hesap henüz yokken bilerek kabul edilebilir. **Production'da kullanılmaz**; staging'de Netgsm, e-Arşiv ve push hesapları gelene kadar kullanılır.

**Kaçış: `URETIM_YER_TUTUCU_IZINLI`** (virgüllü; geçerli adlar `sms`, `eposta`, `earsiv`, `push`; yazım hatası açılışı durdurur). Adı geçen ve gerçekten yer tutucu olan her sağlayıcı için açılışta (HTTP ve worker) yüksek sesli `warn` yazılır (`ÜRETİMDE YER TUTUCU SAĞLAYICI AKTİF (sms)`), `GET /health` gövdesine `yer_tutucu_saglayicilar` eklenir (örn. `{"status":"ok","yer_tutucu_saglayicilar":["earsiv","sms"]}`; yer tutucu yoksa alan yoktur) ve `kopru_yer_tutucu_saglayici{saglayici="sms"} 1` metriği yayınlanır. Kişisel veri içermez. **Staging** değeri `config/deploy.staging.yml`'de `STAGING_YER_TUTUCU_IZINLI` ortam değişkeninden gelir, varsayılanı `sms,earsiv,push`'tur. **Production** hedefi bu değişkeni bilerek vermez: gerçek hesaplar gelmeden production açılmaz.

| Servis            | Değişken                                                         | Üretimde davranış                                                                                       | İzin listesiyle atlanır mı |
| ----------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------- |
| tümü              | `AUTH_ENABLED`                                                   | `true` olmalı (api varsayılanı `true`)                                                                  | hayır                      |
| tümü              | `TRUST_PROXY`                                                    | Boş olamaz (Kamal ağı alt ağı, ADR 0009)                                                                | hayır                      |
| tümü              | `URETIM_YER_TUTUCU_IZINLI`                                       | Yalnız `sms,eposta,earsiv,push`; başka ad açılışı durdurur (her ortamda)                                | (kaçışın kendisi)          |
| api               | `BETTER_AUTH_SECRET`                                             | Geliştirme sırrı/varsayılan kabul edilmez                                                               | hayır                      |
| api               | `KAYNAK_PAROLA_ANAHTARI`                                         | `.env.example` geliştirme anahtarı kabul edilmez (yoksa özellik 503, açılır)                            | hayır                      |
| api               | `ODEME_IYZICO`                                                   | `sahte` kabul edilmez                                                                                   | hayır                      |
| api               | `IYZICO_BASE_URL`                                                | `ODEME_IYZICO=gercek` iken sandbox adresi kabul edilmez                                                 | hayır                      |
| api, motivasyon   | `PLATFORM_IP_IZINLI`                                             | Boş olamaz                                                                                              | hayır                      |
| api               | `PUBLIC_URL`, `WEB_URL`                                          | `localhost` varsayılanı kabul edilmez                                                                   | hayır                      |
| api               | `SMTP_HOST`                                                      | `EPOSTA_SAGLAYICI=smtp` iken `localhost`/`127.0.0.1` kabul edilmez                                      | hayır                      |
| api               | `SMS_SAGLAYICI=log`                                              | Reddedilir; izinle uyarıyla kabul                                                                       | evet (`sms`)               |
| api               | `SMS_SAGLAYICI=demo`                                             | Yalnız `GIRIS_IZIN_LISTESI=zorunlu` ve güçlü `DEMO_GIRIS_KODU` ile; kabulde `warn` + `/health`'te `sms` | hayır (kendi koşulları)    |
| api               | `EARSIV_SAGLAYICI=log`                                           | Reddedilir; izinle uyarıyla kabul                                                                       | evet (`earsiv`)            |
| api               | `EPOSTA_SAGLAYICI=log`                                           | Reddedilir; izinle uyarıyla kabul                                                                       | evet (`eposta`)            |
| bildirim          | `PUSH_SAGLAYICI=log`                                             | Reddedilir; izinle uyarıyla kabul                                                                       | evet (`push`)              |
| medya             | `S3_ENDPOINT`                                                    | Zorunlu ve `localhost` olamaz                                                                           | hayır                      |
| medya             | `S3_GENEL_ENDPOINT`                                              | Zorunlu                                                                                                 | hayır                      |
| medya             | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                       | MinIO/RustFS geliştirme kimlikleri (`kopru`, `kopru-dev-secret`, `minioadmin`)                          | hayır                      |
| web, admin (imaj) | `NEXT_PUBLIC_API_MOCK`                                           | Tanımlıysa açılmaz                                                                                      | hayır                      |
| web, admin (imaj) | `API_URL`, `MOTIVASYON_URL` (web: + `MEDYA_URL`, `BILDIRIM_URL`) | Zorunlu, `localhost` olamaz                                                                             | hayır                      |
| web, admin (imaj) | `WEB_GUVENILEN_PROXY_SAYISI` / `ADMIN_GUVENILEN_PROXY_SAYISI`    | >= 1 olmalı (ADR 0009)                                                                                  | hayır                      |
| web, admin (imaj) | `WEB_CSP_EK_KAYNAKLAR`                                           | Zorunlu (S3 genel adresi)                                                                               | hayır                      |

Bilinen sınır: ortak şema hataları (tür/biçim, `AUTH_ENABLED`, `JWKS_URL`) ile üretim kuralı hataları iki aşamada raporlanır; ilk aşama düzeltilince ikincisi listelenir. Kimlik bilgilerinin gerçek olup olmadığı (ör. gerçek bir S3 anahtarı) denetlenemez, yalnız bilinen geliştirme değerleri reddedilir.

## Ölçekleme notu

- Otomatik ölçekleme yoktur (ADR 0005). Yatay ölçek: sunucu eklemek için `deploy.<hedef>.yml` içindeki `makineler` listesine yeni IP eklenir, `kamal deploy` ya da `kamal app boot` çalıştırılır; yük dengeleyiciye eklenir. Tüm roller her makinede çalıştığı için `network-alias` yerel çözülür.
- **Worker çoğaltma güvenliği:** outbox relay satırları `for update skip locked` ile çeker; iki makinede iki worker güvenle çalışır (olay sırası aynı kurum içinde garanti değildir, tüketiciler idempotenttir ve olay kimliğiyle tekilleştirir). Zamanlanmış işler (`api`: ders serisi, abonelik geçişleri, ödeme işleri; `bildirim`: gönderim; `medya`: bakım) idempotent ve çoklu worker güvenli olacak şekilde yazılmıştır; yine de yeni bir zamanlanmış iş eklerken bu kuralı koruyun.
- Kubernetes geçiş ölçütleri ADR 0005'tedir; imajlar, sağlık uçları ve ortam değişkenleri aynen taşınır.

## Staging (tek sanal makine)

`config/deploy.staging.yml` hedefe özel değerleri **ortam değişkenlerinden** okur; verilmeyen değişken `<ADI>` yer tutucusu olarak kalır ve yer tutucuyla dağıtım yapılmaz.

| Değişken                                                         | Anlamı                                                                                                                                              |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STAGING_VM_IP`                                                  | Sunucu adresi (ssh `deploy@...`)                                                                                                                    |
| `STAGING_ALAN_ADI`                                               | Kök alan adı: `api.staging.<alan>`, `staging.<alan>`, `admin.staging.<alan>`, `s3.staging.<alan>` bu makineye çözülmeli                             |
| `STAGING_TLS`                                                    | `letsencrypt` (varsayılan), `ozel` (kendi sertifikan; sırlar `STAGING_TLS_SERTIFIKA`/`STAGING_TLS_ANAHTAR`), `yok` (TLS önündeki yük dengeleyicide) |
| `STAGING_KAMAL_AG`                                               | Kamal docker ağı alt ağı (ADR 0009), ör. `172.30.0.0/16`                                                                                            |
| `STAGING_SMTP_ADRESI`, `STAGING_PLATFORM_IP`, `STAGING_OTEL_URL` | SMTP sunucusu, `/platform/*` için izinli IP/CIDR, OTLP toplayıcı                                                                                    |
| `STAGING_S3_BOLGE`                                               | S3 bölgesi (varsayılan `us-east-1`)                                                                                                                 |
| `STAGING_YER_TUTUCU_IZINLI`                                      | `URETIM_YER_TUTUCU_IZINLI` değeri (varsayılan `sms,earsiv,push`): Netgsm, e-Arşiv ve push hesabı olmadığı için staging'de bilerek `log` kalanlar    |
| `KAYIT_DEFTERI_ADRESI`, `KAYIT_DEFTERI_KULLANICI`                | Kayıt defteri (`config/deploy.yml`, `pre-deploy` hook'u)                                                                                            |
| `KOPRU_BUILD_ARCH`, `KOPRU_BUILD_DRIVER`                         | Derleme mimarisi (varsayılan `amd64`) ve sürücüsü (`docker-container`); yalnız arm64 Mac'ten derlerken/yerel kayıt defterinde değiştirilir          |

**Veri katmanı** staging'de aynı makinede Kamal accessory'leridir (yalnız `api` service'inde tanımlı): `postgres` (17; roller ilk açılışta `config/staging/postgres-roller.sh` ile geliştirme betiğinden, parolalar sırdan), `nats` (`-js`, dosya depolamalı), `s3` (RustFS; `s3.staging.<alan>` adında kamal-proxy arkasında; kova elle oluşturulur). Ağ adları `postgres`, `nats`, `s3`; veri `kopru_pgdata`, `kopru_natsdata`, `kopru_s3data` Docker hacimlerindedir. Accessory'ler dağıtımla güncellenmez ve sıfır kesintili değildir. Sürüm yükseltmesi `kamal accessory reboot <ad>` ile ve planlı yapılır. Production'da veri katmanı ayrı makinelerdedir; accessory yoktur.

**Sıra (ilk kurulum, staging):**

```sh
export STAGING_VM_IP=... STAGING_ALAN_ADI=... STAGING_KAMAL_AG=172.30.0.0/16 STAGING_SMTP_ADRESI=... STAGING_PLATFORM_IP=... \
       KAYIT_DEFTERI_ADRESI=... KAYIT_DEFTERI_KULLANICI=...
ssh deploy@$STAGING_VM_IP docker network create --subnet 172.30.0.0/16 kamal     # bir kez
export KOPRU_SERVIS=api
kamal proxy boot -d staging                                   # accessory'lerden ve dağıtımdan ÖNCE (s3 accessory'si proxy ister)
kamal accessory boot postgres -d staging && kamal accessory boot nats -d staging
kamal deploy -d staging                                       # api: göç + /ready kapısı
kamal accessory boot s3 -d staging
# kova: curl --aws-sigv4 "aws:amz:us-east-1:s3" --user ANAHTAR:GIZLI -X PUT http://s3:9000/medya-ozel   (kamal ağından)
infra/scripts/dagit.sh staging motivasyon bildirim medya web admin
```

`kamal setup` yerine bu sıra kullanılır: `setup` accessory'leri proxy'den önce açmaya çalışır ve `s3` (proxy'li) `No such container: kamal-proxy` ile düşer. Kova CORS kuralı (tarayıcı PUT: `GET, PUT, HEAD`, izinli origin web alanı) sağlayıcı/RustFS aracıyla ayrıca verilir; yerel provada denenmedi.

## Demo (tek makine)

Kapalı kullanıcı grubuna yönelik, **yalnız web** ve ücretsiz demo için ayrı bir hedef vardır: `kamal -d demo` (`config/deploy.demo.yml`; ADR 0005'ten bilinçli sapma, bkz. ADR "Değişiklik notu (2026-12-16)"). Staging düzeninin (tek VM, veri katmanı Kamal accessory, Let's Encrypt, exporter'lar) açık kopyasıdır; farkları: `DEMO_*` değişkenleri, `staging.` önekisiz alan adları (`app.<alan>`, `api.<alan>`, `admin.<alan>`, `s3.<alan>`), `URETIM_YER_TUTUCU_IZINLI=earsiv,push,eposta`, `ODEME_IYZICO=kapali`, `EPOSTA_SAGLAYICI=log`, giriş izin listesi + sabit demo kodu (SMS yok), `DEMO_PLATFORM_IP` zorunlu. Yedek pgBackRest değil günlük `pg_dump` + sağlayıcı snapshot'ıdır (`config/demo/yedek.sh`); pgBackRest'e bağlı alarmlar (`KopruYedekYasli`, `KopruYedekMetrigiYok`, `KopruWalArsivHatasi`) demoya yüklenmez. KVKK metinleri, silme kararları ve dış pentest demo için **bilerek ertelenmiştir; genel açılıştan önce şarttır**. Kurulum, sunucu boyutu, güncelleme/geri alma ve production'a geçiş: [demo-kurulumu.md](demo-kurulumu.md).

## Staging provası (yerel, Docker içinde)

`scripts/staging-prova/` Kamal dağıtımını yerelde, "sunucu" rolünde bir Docker konteynerine karşı uçtan uca dener; Mac'e hiçbir sistem yazılımı kurulmaz.

```sh
scripts/staging-prova/senaryo.sh            # hazırla + kurulum + 6 servis + denemeler (ilk çalıştırma ~30-40 dk: imaj derlemeleri)
scripts/staging-prova/yedek-denemesi.sh     # yedek alma / geri yükleme (senaryodan sonra)
scripts/staging-prova/senaryo.sh temizle    # kendi konteyner, ağ, hacim, anahtar ve sırlarını kaldırır
scripts/staging-prova/prova.sh kamal api deploy --version s2     # elle kamal (otomatik -d staging)
scripts/staging-prova/prova.sh curl api.staging.kopru.test /ready
```

Düzenek: `kopru-prova` ağında (1) `kopru-prova-sunucu` (Ubuntu 24.04 + sshd + Docker Engine, `--privileged`; Kamal ona gerçek bir VM gibi `deploy` kullanıcısıyla ssh yapar), (2) `registry:2` (Mac'te `127.0.0.1:15000`; sunucuda aynı adres `socat` ile iletilir; ad `localhost` değil `127.0.0.1` olmalı, çünkü Kamal `localhost:` kayıt defterini kendi yerel kayıt defteri/tünel moduna alır), (3) Kamal `ghcr.io/basecamp/kamal:v2.12.0` imajıyla her komutta tek seferlik konteyner (Docker soketi ve depo bağlı). Tüm istekler `127.0.0.1:18443` (HTTPS) ve `:18080` (HTTP) üzerinden `--resolve` ile `*.staging.kopru.test` adlarıyla yapılır; sertifika kendinden imzalı (`STAGING_TLS=ozel`). Kullanılan portlar: 15000, 18022, 18080, 18443.

Prova sırları `.kamal/secrets.staging` ve `.kamal/secrets-common` dosyalarına yazılır (ilk satırı `# prova.sh tarafından üretilir`); başka bir sır dosyası varsa prova üstüne yazmaz ve durur.

Prova ne kanıtlar, ne kanıtlamaz:

- Kanıtlar: yapılandırma şeması (6 servis), imaj derleme/itme/çekme, `pre-deploy` göçü, kamal-proxy `/ready` kapısı, özel sertifikayla TLS ve host/yol yönlendirmesi, sıfır kesintili yeniden dağıtım, `kamal rollback`, başarısız dağıtımın eskiyi koruması, accessory'ler, yedek/geri yükleme tatbikatı.
- Kanıtlamaz: Let's Encrypt (internete açık alan adı gerekir), gerçek kayıt defteri kimlik doğrulaması, amd64 derlemesi (prova arm64), sağlayıcı ağı/güvenlik duvarı, S3 CORS, pgBackRest (aşağıya bakın).

### Provada bulunan ve düzeltilen hatalar

1. **`pre-deploy` hook'u `bash` istiyordu**; Kamal'ın resmî (Alpine) imajında bash yok: `env: can't execute 'bash'`. Hook POSIX `sh`'a çevrildi (`${!ad}` yerine `eval`, `pipefail` kaldırıldı).
2. **Hook, imaj adını `config/deploy.yml`'den awk ile okuyordu**; kayıt defteri artık ortamdan geldiği için `KAYIT_DEFTERI_ADRESI` önceliklidir, yer tutucu kalmışsa hook net hatayla durur.
3. **Hook'un `docker run`'ı varsayılan ağda çalışıyordu**; veritabanı `kamal` ağındaki accessory ise adı (`postgres`) çözülmez. Hook, `kamal` ağı varsa `--network kamal` ekler.
4. **`TRUST_PROXY` alt ağı dağıtımdan sonra öğrenilecekti** (kamal ağını Docker seçer): ağı önceden sabit alt ağla oluşturma adımı eklendi (ilk kurulum 7).
5. **Yapılandırmada veri katmanı yoktu** (NATS, S3, PostgreSQL adresleri yer tutucuydu): staging accessory'leri ve ağ adları eklendi.
6. **`.dockerignore`** `scripts/staging-prova` (ssh anahtarı, sırlar, günlükler) imaj bağlamına girmesin ve önbelleği boşuna bozmasın diye eklendi.
7. **Kamal 2.12 sınırlaması:** accessory proxy'si özel sertifika yolunu yazmaz (`unable to load certificate`); `STAGING_TLS=ozel` iken S3 alanı düz HTTP'dir (yalnız prova). `letsencrypt` ve `yok` etkilenmez.
8. **Sıra:** `kamal setup` yerine "ilk kurulum, staging" sırası (yukarıda).

### Yedek, WAL ve alarmların bağlanması

- **Yedek alma/geri yükleme:** staging'de accessory PostgreSQL'e karşı `infra/scripts/geri-yukleme-tatbikati.sh` (mantıksal: `pg_dump`/`pg_restore`; fiziksel: `pg_basebackup` + kurtarma) çalıştırılır; `yedek-denemesi.sh` bunu sunucunun içinde yapar. Sonuçlar aşağıda. **pgBackRest** (`infra/postgres/pgbackrest/`) PostgreSQL'in makinede kurulu olduğunu varsayar (production, ADR 0005); staging accessory imajında (`postgres:17`) pgBackRest yoktur ve bu provada denenmedi. Staging için en azından günlük `pg_dump` + sağlayıcı snapshot'ı yeterlidir; WAL arşivi staging'de gerekmez.
- **Alarm girdileri ve exporter'lar:** bkz. aşağıdaki "Exporter'lar (disk, WAL, yedek yaşı)".

### Exporter'lar (disk, WAL, yedek yaşı)

Kurallar `infra/gozlem/alarmlar/alarmlar.yaml`, birim testleri `alarmlar.test.yaml` (`infra/gozlem/scripts/alarmlari-dogrula.sh`). Kaynaklar iki exporter ve bir textfile metriğidir:

| Exporter / kaynak   | Sürüm (sabit)                                                                                            | Port | Verdiği metrikler                                                                                              | Alarmlar                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `node_exporter`     | `quay.io/prometheus/node-exporter:v1.8.2`                                                                | 9100 | `node_filesystem_{avail,size}_bytes`, textfile: `kopru_pgbackrest_son_basarili_yedek_zaman{tur}`               | `KopruDisk*`, `KopruYedekYasli`, `KopruYedekMetrigiYok`         |
| `postgres_exporter` | `quay.io/prometheuscommunity/postgres-exporter:v0.16.0` (`--collector.wal --collector.replication_slot`) | 9187 | `pg_up`, `pg_wal_size_bytes`, `pg_stat_archiver_failed_count`, `pg_replication_slots_{active,pg_wal_lsn_diff}` | `KopruWal*`, `KopruReplikasyonYuvasi*`, `KopruSunucuMetrigiYok` |

**Staging (Kamal accessory).** `config/deploy.staging.yml` içinde `node_exporter` ve `postgres_exporter` accessory'leri tanımlıdır (yalnız `api` service'inde, PostgreSQL ile birlikte). Portlar **yalnız** `STAGING_OZEL_IP:9100` ve `:9187` üzerinde yayımlanır (genel arayüze açılmaz; güvenlik duvarı da dışarıya kapalı olmalı). İlk kurulum adımları:

1. Sunucuda textfile dizini: `sudo install -d -m 0755 /var/lib/node_exporter/textfile_collector` (accessory ondan önce açılırsa Docker kök sahipli oluşturur; `yedek.sh` yazabilsin diye dizin sahibi `postgres` ya da yazma izinli olmalı).
2. `postgres_exporter` PostgreSQL'e yalnız okuma rolü `izleme` ile bağlanır (`pg_monitor`, uygulama verisine erişimi yok). Rol `infra/docker/postgres/init/01-roles-and-databases.sql` içindedir ve `config/staging/postgres-roller.sh` ilk açılışta oluşturur; parolası sırdaki `VERI_DB_PAROLA_IZLEME`. **Veri dizini zaten oluşmuşsa betik tekrar çalışmaz**: rolü elle ekleyin (`create role izleme login nosuperuser nobypassrls password '<sır>'; grant pg_monitor to izleme;`).
3. Değişken: `STAGING_OZEL_IP` (örn. sağlayıcının özel ağ adresi). Başlatma: `KOPRU_SERVIS=api kamal accessory boot node_exporter -d staging` ve `... boot postgres_exporter -d staging`.
4. Toplayıcıyı (Prometheus ya da OTel collector `prometheus` alıcısı; veri Türkiye'de kalır, ADR 0005) iki hedefe yönlendirin: `<STAGING_OZEL_IP>:9100` ve `<STAGING_OZEL_IP>:9187`. Doğrulama: `curl -s http://<ozel-ip>:9100/metrics | grep node_filesystem_avail_bytes`, `curl -s http://<ozel-ip>:9187/metrics | grep -E '^pg_(up|wal_size_bytes)'`.

**Production (PostgreSQL ayrı makinede, ADR 0005).** Accessory yoktur; aynı iki imaj (aynı sürümler) veritabanı makinesinde `systemd` ya da `docker run --restart unless-stopped` ile çalıştırılır. `node_exporter` için `--path.rootfs=/host --collector.textfile.directory=/textfile`, `-v /:/host:ro,rslave -v /var/lib/node_exporter/textfile_collector:/textfile:ro`; `postgres_exporter` için `DATA_SOURCE_USER=izleme`, `DATA_SOURCE_PASS` (sırdan), `DATA_SOURCE_URI=<db-adresi>:5432/postgres?sslmode=disable` ve `--collector.wal --collector.replication_slot`. İkisi de yalnız özel ağ adresinde dinler (`-p <ozel-ip>:9100:9100`). **Yedek yaşı:** pgBackRest zamanlayıcısı `infra/postgres/pgbackrest/yedek.sh tam`'ı `postgres` kullanıcısıyla çalıştırır; başarıyla bitince textfile dizinine `kopru_pgbackrest_tam.prom` yazar (`METRIK_DIZINI` ile değiştirilebilir; dizin yoksa atlanır). Yedek başarısız olursa dosya güncellenmez, yaş büyür ve 26 saatte `KopruYedekYasli` (kritik) çalar. Staging'de pgBackRest olmadığından `KopruYedekYasli`/`KopruYedekMetrigiYok` yalnız production Prometheus'una yüklenmelidir.

**Yerelde denendi:** her iki exporter yerel Docker'da (Docker Desktop'ta `rslave` desteklenmediği için `-v /:/host:ro` ile) `postgres:17` kapsayıcısına karşı çalıştırıldı; `pg_wal_size_bytes`, `pg_stat_archiver_failed_count`, `pg_replication_slots_*` ve `node_filesystem_*` değerleri ile `yedek.sh`'in yazdığı textfile metrikleri `curl` ile görüldü. **Gerçek sunucuda denenmedi:** `STAGING_OZEL_IP` yayımı, `rslave` bağlama, toplayıcı bağlantısı, gerçek `pgbackrest` ile `yedek.sh`.

## Yerel üretim denemesi

```sh
docker compose -f infra/docker/compose.prod-yerel.yaml build
docker compose -f infra/docker/compose.prod-yerel.yaml up -d --wait
infra/scripts/duman-testi.sh
docker compose -f infra/docker/compose.prod-yerel.yaml down -v
```

Proje adı `kopru-prod-yerel`; 41800-41809 portları (api, motivasyon, bildirim, medya, web, admin, postgres, nats, S3, mailpit arayüzü). Geliştirme altyapısıyla (`kopru-*`) çakışmaz. Göçler imajdan, owner rolüyle `goc-*` işlerinde çalışır. İçindeki sırlar yalnız yerel deneme değerleridir.

CI: `.github/workflows/imajlar.yml` her PR ve `main` push'unda altı imajı derler (itmez), HTTP sürecinin `/health` ucunu, imajdaki `HEALTHCHECK` betiğini ve worker canlılığını dener.
