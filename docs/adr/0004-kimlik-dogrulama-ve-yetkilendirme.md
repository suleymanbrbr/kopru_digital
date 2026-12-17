# 0004. Kimlik doğrulama ve yetkilendirme

## Durum

Kabul edildi (2026-11-07).

## Bağlam

Girişler telefon OTP, Apple ve Google ile yapılır (**2026-12-04'ten beri yalnız telefon OTP**; bkz. sondaki değişiklik notu). Web (Next.js) ve mobil (Expo) aynı hesapları kullanır. Dört servis, aynı kullanıcıyı ayrı ayrı doğrulamak zorundadır. Bir kullanıcı birden fazla kurumda farklı rollerde olabilir (ör. bir kurumda öğretmen, başka bir kurumda veli). Yetki, role ve kapsama bağlıdır (kendi, grup, şube, kurum). Modüller kurum, kademe ve grup düzeyinde açılıp kapatılır.

## Karar

### Kimlik doğrulama: Better Auth

- Better Auth yalnızca `api` içinde çalışır. Eklentiler: `phoneNumber` (OTP), `socialProviders` (Apple, Google; 2026-12-04'te kaldırıldı), `jwt` (JWKS), `bearer` (mobil).
- Better Auth tabloları `hesap` şemasına, kendi adlarımızla eşlenir: `user` -> `hesap.kullanicilar`, `session` -> `hesap.oturumlar`, `account` -> `hesap.hesaplar`, `verification` -> `hesap.dogrulamalar`, `jwks` -> `hesap.jwks`. Eşleme Better Auth `modelName`/`fields` yapılandırmasıyla yapılır.
- OTP: 6 hane, 5 dakika geçerli, en çok 5 yanlış deneme, telefon başına saatte 5 istek, IP başına saatte 20 istek. OTP SMS'i `bildirim` servisinin iç uç noktasına senkron gönderilir. Kod olaya yazılmaz ([0002](0002-olay-sozlesmesi-outbox-idempotent-tuketici.md)).
- Oturum: opak, veritabanında saklanan yenileme belirteci (30 gün, kayan). Web için `httpOnly; Secure; SameSite=Lax` çerez. Mobil için güvenli depoda (Keychain/Keystore) taşıyıcı belirteç. Çıkışta ve şüpheli kullanımda `oturumlar.iptal_at` doldurulur.
- İlk girişte KVKK rıza ekranı zorunludur. Rıza **hesap düzeyindedir ve kurum seçiminden önce** alınır: kullanıcı zorunlu metin türlerinin (`kvkk_aydinlatma`, `kullanim_kosullari`) güncel yayınlanmış sürümünü kabul etmeden muaf olmayan her uç nokta `403 riza_gerekli` döner. Rıza kaydı `hesap.rizalar`a `kurum_id = NULL` ile yazılır. Ayrıntı ve gerekçe: aşağıdaki "Değişiklik notu".

### Erişim belirteci (JWT)

`api`, 15 dakikalık JWT üretir (`EdDSA`/Ed25519). Yenileme, oturum belirteciyle `POST /auth/token` ile yapılır ve kurum seçimini içerir.

| Claim | Anlam |
| --- | --- |
| `iss`, `aud` | `https://api.<alan>`; `aud` = `kopru`. Servis içi çağrılarda `aud` hedef servistir. |
| `sub` | `kullanici_id` |
| `sid` | oturum kimliği |
| `kurum_id` | etkin kurum |
| `uyelik_id` | etkin üyelik |
| `rol` | `sahip`, `yonetici`, `ogretmen`, `ogrenci`, `veli` |
| `pv` | izin sözlüğü sürümü (`hesap.roller` değiştiğinde artar) |
| `imp` | taklit varsa `{taklit_id, bitis}`, yoksa yok |
| `plat` | platform yöneticisi rolü (`destek`, `yonetici`) |

Belirteç; izin listesi, grup listesi ya da modül ayarı taşımaz. Bunlar belirteci şişirir ve bayat kalır.

Diğer servisler `GET /.well-known/jwks.json` adresindeki anahtarları önbelleğe alır (10 dakika, bilinmeyen `kid` görülürse anında yenile). İmza, `iss`, `aud`, `exp` doğrulanır. Anahtar döndürme: 90 günde bir yeni anahtar yayımlanır, eskisi 30 gün daha JWKS'te kalır.

Belirteç iptali: 15 dakikalık ömür kabul edilen penceredir. `api`, oturum iptalini kendi kontrol eder (yenilemede). Diğer servisler anında iptal görmez. Acil durumda (hesap askıya alma) `sid` kara listesi NATS KV'ye (`kv.iptal`) yazılır ve servisler istek başına bu anahtarı kontrol eder. _(2026-11-08: bu mekanizma çıkış dahil tüm oturum iptallerine genişletildi ve ayrıntılandırıldı; bkz. [ADR 0008](0008-erisim-belirteci-iptali-sid-listesi.md).)_

### Servisler arası çağrı kimliği

İç uç noktalar (`/ic/*`) kullanıcı JWT'sini kabul etmez. Çağıran servis, `api` tarafından JWKS ile imzalanan kısa ömürlü (5 dk) servis JWT'si kullanır (`sub=servis:bildirim`, `aud=api`, `scope=iletisim.oku`). Servis anahtarları dağıtım sırrıdır. Örnek: `bildirim` -> `GET /ic/kullanicilar/:id/iletisim` yalnızca `scope=iletisim.oku` ile çalışır ve telefon, e-posta, görünen ad, dil döner. Her çağrı `api` tarafında denetim günlüğüne (`denetim_kayitlari`, `eylem='iletisim.oku'`) yazılır.

> **Uygulama notu (2026-11-11).** Servis JWT'si `@kopru/service-kit` ve `api` içinde uygulandı:
>
> - **İmzalama (api).** `servisBelirteciUret(app.kimlik, { hedef, scope })` (`modules/hesap/servis-belirteci.ts`, `modules/hesap/index.ts`'ten dışa aktarılır): kullanıcı belirteciyle aynı EdDSA anahtarı ve JWKS; `sub=servis:api`, `aud=<hedef>`, `scope` boşlukla ayrılmış, ömür 5 dk (`SERVIS_BELIRTECI_OMRU_SN`), `jti` var; `sid`, `kurum_id` gibi kullanıcı claim'leri yok. Diğer servislerin api'yi çağırması (`sub=servis:bildirim`) için ters yönde imzalama, o servislerin kendi anahtar dağıtımı geldiğinde eklenecek; doğrulayıcı `servis:` önekini `api` dışında da kabul eder.
> - **Doğrulama.** `createServisJwtVerifier({ jwksUrl | keySet, issuer, audience })`: EdDSA, `iss`, `aud` (bu servisin adı, zorunlu), `exp`; `sub` `servis:` önekiyle başlamalı; ömür 5 dk + 5 sn saat payından uzun olamaz. `createService` bunu `JWKS_URL`, `JWT_ISSUER` ve `aud = servis adı` ile otomatik kurar (`verifyServisJwt` seçeneğiyle ezilebilir; api kendi anahtarlarıyla yerinde doğrular).
> - **Rota bildirimi.** İç uç `config: { servisScope: 'iletisim.oku' }` (ya da dizi: hepsi gerekir) ile tanımlanır. Bu rotalarda kullanıcı JWT'si aranmaz ve kullanıcı belirteci `401` alır; geçerli servis belirteci ama eksik scope `403`; `request.servis = { servis, scope, claims }`. `/ic/` altında `servisScope`'suz rota **kapalıdır** (`403`): iç uç yanlışlıkla kullanıcı JWT'sine açık kalmaz. Servis belirteci kullanıcı uçlarında `aud=kopru` olmadığı için `401` alır. `AUTH_ENABLED=false` (yalnız geliştirme) iken `installAuth` gibi doğrulama yapılmaz.
> - **Denetim.** İletişim bilgisi gibi kişisel veri dönen iç uçların `denetim_kayitlari` yazımı ilgili uç noktanın işidir (bu paket yalnızca kimlik katmanını sağlar).

### Rol -> izin anahtarları

İzin anahtarı: `{kaynak}.{eylem}`, ör. `yoklama.yaz`, `odev.ver`, `odev.incele`, `finans.tahsilat.yaz`, `duyuru.yaz`, `kurum.ayar.yaz`. Rol-izin-kapsam eşlemesi `hesap.rol_izinleri` tablosundadır (`rol_kodu`, `izin_kodu`, `kapsam`) ve `packages/izinler` içinde TypeScript sabiti olarak da derlenir. Tablo ve sabit aynı tohum betiğinden üretilir, CI aralarındaki farkı yakalar. Servisler izinleri bu paketten okur; veritabanı sorgusu yapmaz. Faz 1'de özel rol yoktur, yalnızca sistem rolleri vardır.

Bir kullanıcı aynı kurumda birden çok rol taşıyabilir (`hesap.uyelikler` bir kullanıcı x kurum x rol için bir satırdır). Tek kişilik kurumda öğretmen hem `sahip` hem `ogretmen` üyeliğine sahiptir. JWT her zaman tek bir etkin `uyelik_id` taşır; istemci üyelikler arası geçişi `POST /auth/token` ile yeni belirteç alarak yapar. Ders ve atama kayıtları `ogretmen` üyeliğine, kurum yönetimi `sahip` üyeliğine bağlıdır.

### Kapsamlar

Her `rol_izinleri` satırı bir kapsam taşır. Kapsamlar genişlik sırasıyla:

1. `kendi`: yalnızca kendi kaydı (öğrencinin kendi yoklaması, kendi ödevi).
2. `grup`: atandığı gruplardaki kayıtlar. Öğretmen için `hesap.atamalar` ile, öğrenci için `hesap.grup_uyeleri` ile belirlenir.
3. `sube`: `uyelikler.sube_id` ile aynı şube.
4. `kurum`: kurumun tamamı.

Genel eşleme (ayrıntılı tablo `packages/izinler/src/esleme.ts`):

| Rol | Tipik kapsam |
| --- | --- |
| `sahip` | `kurum` (tüm izinler, abonelik ve rol yönetimi dahil) |
| `yonetici` | `kurum` veya `sube` (üyelik `sube_id` doluysa `sube`) |
| `ogretmen` | `grup` (kendi atamaları) |
| `ogrenci` | `kendi` |
| `veli` | `kendi` çocuklar üzerinden (`veli_ogrenci`), Faz 1'de UI yok, uç nokta açık değil |

Kapsam, istek anında repository'ye bir süzgeç olarak çözülür (`KapsamSuzgeci`): `kendi` -> `ogrenci_id = :uyelik`, `grup` -> `grup_id IN (atanan gruplar)`, `sube` -> `sube_id = :sube`. Liste uç noktaları süzgeci SQL'e ekler. Tekil kayıt uç noktaları getirip kapsamı doğrular; kapsam dışıysa `404` döner (varlığı ifşa etmez).

> **Uygulama notu.** JWT'de `rol` (etkin üyelik rolü) yanında `roller` (kullanıcının o kurumdaki tüm etkin rolleri) de taşınır; izin kararı yalnızca etkin üyeliğin `rol`ü ile verilir ve `requirePermission` üyeliğin hâlâ etkin olduğunu doğrular (belirteç ömrü içindeki ayrılma anında etkili olur). Kurum seçilmemiş kullanıcı (ilk giriş) `kurum_id`/`uyelik_id` claim'i olmayan belirteç alır. Rol-izin sözlüğü şimdilik `@kopru/contracts` içindedir (`packages/izinler` ayrı paket olarak açılmadı).

### Kontrol sırası

Her kiracı isteğinde sıra sabittir. Her adım başarısızsa sonraki adıma geçilmez:

1. **Kimlik:** JWT imzası, `exp`, `aud`; `sid` kara listede mi. Hata: `401`.
2. **Rıza:** kullanıcı (kurumdan bağımsız) zorunlu metinlerin güncel sürümünü kabul etmiş mi. Muaf uçlar: `/auth/*`, `/.well-known/*`, `/v1/hesap/ben`, `/v1/hesap/rizalar*`. Hata: `403 riza_gerekli`.
3. **Kiracı:** `kurum_id` claim'i ve `withTenant` bağlamı. URL'de kurum kimliği varsa claim ile eşleşmeli. Hata: `403`.
4. **Abonelik durumu:** kurum aboneliği `askida` ya da `sona_erdi` ise yalnızca okuma ve abonelik uç noktaları açıktır. Hata: `402 abonelik_gerekli`.
5. **Modül:** uç noktanın ait olduğu modül, istek bağlamındaki kademe/grup için açık mı (aşağıdaki öncelik kuralı). Hata: `403 modul_kapali`.
6. **İzin:** rol bu izne sahip mi. Hata: `403 izin_yok`.
7. **Kapsam ve sahiplik:** kayıt kapsam süzgecinde mi. Hata: `404`.
8. **Taklit:** `imp` varsa yazma izni her zaman reddedilir (`403 taklit_salt_okunur`). Bu kontrol 6. adımdan önce de çalışır, ama yazma yollarında son güvence olarak veritabanı işlemi `READ ONLY` açılır.

Modül (5) izinden (6) önce gelir. Böylece kapalı modül, izin ayrıntısını sızdırmadan tek tip yanıt verir.

### Modül açık/kapalı önceliği

Ayarlar `hesap.modul_ayarlari` tablosundadır. Düzeyler: `kurum`, `kademe`, `grup`. Kayıt yoksa "miras al" demektir.

Etkin değer: **bir modül ancak her düzey izin veriyorsa açıktır.**

- Kurum düzeyi kapalıysa modül her yerde kapalıdır. Alt düzey açmaya çalışsa da kurum düzeyi kazanır (öncelik kurum > kademe > grup).
- Kurum düzeyi açık/kayıtsızsa ve ilgili kademe kapalıysa, o kademedeki gruplar için kapalıdır.
- Kurum ve kademe açık/kayıtsızsa ve grup kapalıysa, o grup için kapalıdır.
- Hiç kayıt yoksa varsayılan, kurumun plan hakkına bağlıdır (`planlar.moduller`). Plan modülü içermiyorsa kapalıdır.

Alt düzeyler yalnızca daraltabilir. Kurum kapalıyken kademe satırı `acik=true` yazılsa bile etkisizdir; arayüz bu durumu göstermez ve API bu satırı reddeder (`422`). Çözümleme `hesap.modul_acik_mi(kurum_id, modul_kodu, kademe_id, grup_id)` fonksiyonunda tek yerde yapılır. Diğer servisler aynı kuralı yerel `modul_ayari_kopyalari` ve `packages/izinler/modul.ts` ile uygular.

### Platform yöneticisi ve taklit

- `hesap.kullanicilar.platform_rolu` doluysa JWT'ye `plat` claim'i girer. Platform uç noktaları ayrı rotadır (`/platform/*`) ve `_sistem` rolü kullanır.
- Taklit: platform yöneticisi hedef kullanıcı, kurum ve zorunlu neden metniyle `POST /platform/taklit` çağırır. `hesap.taklit_kayitlari`na satır yazılır, 15 dakikalık JWT üretilir (`imp` claim'i, `sub` hedef kullanıcıdır, `aktor` olayı yöneticiyi gösterir). Yenilenemez. Her istek `denetim_kayitlari`na düşer. Yazma yapılamaz (kontrol sırası 8).

## Değişiklik notu (2026-11-07): KVKK rızası hesap düzeyinde

İlk hâlinde bu ADR rızayı kurum başına tanımlıyordu ("kullanıcı o kurum için güncel sürümü kabul etmeden"). Uygulama (`services/api/src/modules/hesap/riza.ts`, `kimlik.ts`) ve istemciler (web, mobil) rızayı **hesap düzeyinde ve kurum seçiminden önce** aldı. Bu not kararı uygulamaya göre günceller.

**Karar**

- Rıza kullanıcıya bağlıdır, kuruma değil. `hesap.rizalar.kurum_id` bu akışta `NULL` yazılır. Kullanıcı yeni bir kuruma katıldığında yeniden onay istenmez.
- Akış: giriş (OTP/Apple/Google) → kurum içermeyen erişim belirteci → KVKK ekranı → kurum seçimi/oluşturma. Kurum seçimi ve kurum oluşturma da rıza kapısının arkasındadır.
- Zorunlu türler `kvkk_aydinlatma` ve `kullanim_kosullari`dır. Her tür için güncel sürüm: yayınlanmış ve `gecerli_baslangic_at <= now()` olan en yüksek `surum`. `riza_metinleri.rol_kapsami` kullanıcının belirteçteki rolleriyle süzülür; kurumsuz belirteçte (rol yok) tüm zorunlu metinler sayılır.
- Yeni sürüm yayınlanınca bir sonraki istekte `403 riza_gerekli` döner ve istemci KVKK ekranını yeniden gösterir.
- Denetim kapısı `api` içinde `onRequest` kancasıdır ve kontrol sırasındaki 2. adımdır (kimlikten sonra, kiracıdan önce).

**Gerekçe**

- Kullanıcı kurum seçmeden önce de kişisel veri işleniyor (telefon, oturum, cihaz). Aydınlatma bu noktada yapılmalı.
- Faz 1 metinleri platform metnidir. Veri sorumlusu kurum bazında ayrışmadığı sürece kurum başına onay kullanıcıya tekrar eden ekran gösterir, hukuki kazanç getirmez.
- Kurum başına rıza, kurum seçimi ile rıza ekranı arasında döngüsel bir bağımlılık yaratıyordu (kurum seçmek için rıza, rıza için kurum).

**Açık kalanlar**

- Kuruma özgü metin (ör. kurumun kendi aydınlatma metni, 18 yaş altı veli onayı) Faz 2'de gelirse `riza_metinleri`ne kurum kapsamı eklenir ve `rizalar.kurum_id` dolu satırlar kullanılır. Şema iki kollu RLS ile buna hazırdır.
- Kapı her istekte rıza durumunu veritabanından okur. Ölçümle gerekli görülürse süreç içi kısa önbellek (kullanıcı + metin sürümü anahtarı) eklenir.
- Diğer servisler (`motivasyon`, `bildirim`, `medya`) rızayı kendileri denetlemez. İstemci bunlara yalnızca `api` rıza kapısını geçtikten sonra ulaşır. Bir servis istemciye doğrudan açılırsa bu karar yeniden değerlendirilir.

## Sonuçlar

Olumlu:

- Servisler bağımsız doğrulama yapar, `api`ya senkron bağımlılık yoktur.
- İzin ve kapsam mantığı tek pakette; her servis aynı anahtarları kullanır.
- Kısa ömürlü JWT ve veritabanı düzeyinde RLS çift savunma sağlar.

Olumsuz:

- Rol veya üyelik değişikliği, JWT süresi dolana (en çok 15 dk) kadar eski claim ile görünür. Üyelik sonlandırma bu pencerede `sid` kara listesiyle hızlandırılır.
- Birden fazla kurumda üyelikte kurum değiştirmek yeni belirteç ister.
- `packages/izinler` sürümü servisler arasında uyumsuz kalırsa farklı karar çıkabilir. CI, sürüm uyumsuzluğunu `pv` testiyle yakalar.

## Değerlendirilen alternatifler

**Opak oturum çerezi ve her istekte `api` doğrulaması.** İptal anında geçerlidir. Reddedildi çünkü her servis her istekte `api`ya bağımlı olurdu.

**İzinleri JWT içine koymak.** Belirteç büyür, rol değişikliğinde bayat kalır. Reddedildi. Bunun yerine `rol` + `pv` yeterlidir.

**Harici kimlik sağlayıcı (Keycloak, Auth0).** Veriyi Türkiye dışına çıkarabilir ya da ek işletim yükü getirir. Telefon OTP akışı özelleştirme ister. Better Auth `api` içinde, kendi veritabanımızda çalışır. Reddedildi.

**Özel roller ve ABAC (Faz 1).** Esnek, ama kapsam ve UI maliyeti yüksek. Tablo yapısı özel role izin verecek biçimde tasarlandı, Faz 1'de açılmaz.

**Modül önceliğinde "en özel kural kazanır" (grup > kademe > kurum).** Kurum yöneticisinin bir modülü tüm kurumda kesin kapatamamasına yol açar. Reddedildi.

## Değişiklik notu (2026-11-08): `sid` iptal listesi

"Belirteç iptali" paragrafındaki `kv.iptal` kara listesi artık acil durumlarla sınırlı değil: `POST /auth/cikis` ve her oturum iptali `sid`'i KV'ye yazar, `@kopru/service-kit` kimlik doğrulaması (kontrol sırası 1) her istekte bu listeyi sorar. Kova adı `iptal`, TTL belirteç ömrü + 1 dk, NATS erişilemezse okuma fail-open. Ayrıntı ve alternatifler: [ADR 0008](0008-erisim-belirteci-iptali-sid-listesi.md).

## Değişiklik notu (2026-11-18): platform çekirdeği

"Platform yöneticisi ve taklit" bölümünün uygulamasıyla netleşen kararlar (şema ve uçlar: [api.md](../schema/api.md#platform-yönetimi-uçları-platform)):

- **İki adımlı doğrulama (TOTP) zorunludur.** `plat` claim'i tek başına yetmez; `/platform/*` her istekte veritabanından aktif `platform_rolu`'nu ve oturumun `ikinci_adim_at` değerini (en çok `PLATFORM_IKINCI_ADIM_OMRU_SN`, varsayılan 8 saat) doğrular. Better Auth `twoFactor` eklentisi kullanılmadı: eklenti giriş akışına (`twoFactorRedirect`, oturum çerezi) müdahale eder ve tüm kullanıcıların girişini etkiler; burada doğrulama yalnız platform uçlarına bağlı bir oturum özelliğidir. TOTP (RFC 6238) ve yedek kodlar `services/api/src/modules/hesap/platform/totp.ts` içindedir; sır AES-256-GCM ile, yedek kodlar HMAC özetiyle saklanır; 5 yanlışta 15 dk kilit, aynı TOTP adımı ikinci kez kabul edilmez.
- **IP izin listesi:** `PLATFORM_IP_IZINLI` (IP/CIDR; `/0` reddedilir). İstemci adresi [ADR 0009](0009-guvenilir-proxy-ve-istemci-ip.md)'daki `request.ip`'dir (`TRUST_PROXY` doğru ayarlı olmalı). Boşsa geliştirmede/testte açık, **üretimde kapalı** (fail-closed; açılış hatası yerine istek başına `403 platform_ip_yasak` ve açılışta uyarı). Liste taklit belirteçleri için de geçerlidir.
- **Roller:** `destek` salt okunur gezinir ve taklit başlatır; `yonetici` ayrıca modül/beta değişikliği, mesaj yayınlama, denetim listesi ve başkasının taklidini sonlandırma yapar. Rol yalnız `platform:yonetici-ekle` betiğiyle verilir.
- **Taklit:** `sid` = taklit kaydı (iptal listesi ve DB doğrulamasıyla anında sonlandırılır), `aktor` claim'i platform kullanıcısını gösterir. Belirteçli her istek kök kancada canlı doğrulanır, **tüm rotalarda** yazma yöntemleri `403 taklit_salt_okunur` döner ve her istek `taklit_kayit_id` ile denetlenir. Veritabanı işleminin `READ ONLY` açılması (adım 8'in "son güvence" kısmı) 2026-11-19 notuyla yapıldı.
- **Denetim:** her platform isteği (okuma ve reddedilenler dahil) `hesap.denetim_kayitlari`na düşer; arama metni ve mesaj metni denetime girmez.

## Değişiklik notu (2026-11-19): platform entegrasyonu

**2FA kanıtı belirteçte.** Diğer servisler (motivasyon) api veritabanına bakamaz; platform ikinci adımının doğrulanabilir olması için `/auth/token`, platform kullanıcısının **bu oturumunda** taze (`PLATFORM_IKINCI_ADIM_OMRU_SN` içinde) iki adımlı doğrulama varsa belirtece `plat_2fa_exp` claim'ini (epoch sn = doğrulama anı + ömür) koyar; yoksa koymaz. İstemci `ikinci-adim/onayla|dogrula` başarısından sonra `POST /auth/token` ile yeni belirteç alır (mevcut belirteç değişmez; 15 dk ömrü boyunca eski hâliyle kalır). `plat_2fa_exp` yok ya da geçmişse motivasyonun `platformYoneticisiGerekli`'si `403 ikinci_adim_gerekli` döner. `/platform/*` (api) bu claim'e değil, her istekte veritabanındaki oturum durumuna bakmaya devam eder; claim yalnız api dışındaki servisler içindir. Taklit belirteci `plat`/`plat_2fa_exp` taşımaz.

**Müfredat editörü P1 kapısında.** `/platform/mufredat/*` kendi geçici yetki kontrolünü bıraktı: hesap modülünün `platformKapisiKur` kapısı (IP izin listesi, `plat` + DB rolü, oturumda 2FA, rota rolü `yonetici`) ve denetim yardımcısı (`platformIslem`, işlemle aynı transaction'da denetim) kullanılır.

**Taklitte `READ ONLY` (önceki "bilinen sınır" kalktı).** `@kopru/service-kit` istek başına `AsyncLocalStorage` bağlamı kurar (`installIstekBaglami`, `createService`); api'nin taklit kancası `istegiSaltOkunurYap()` çağırır ve `withTenant`/`withUser` işleme `set transaction read only` ile başlar. Yan etkili okumalar taklitte yazmadan çalışır: `dersKatilimcilariniEsitle` ve finans `denetimYaz` salt okunur bağlamda atlanır. Bağlamı kullanmayan doğrudan `db.orm` çağrıları (kimlik uçları) POST olduğundan `403 taklit_salt_okunur` ile zaten reddedilir; yeni yan etkili `GET` uçları `saltOkunurMu()` ile yazmayı atlamalıdır.

**Platform askısı ile abonelik askısı ayrıldı.** `hesap.kurumlar.platform_askida_at/platform_aski_nedeni` (0018). `durum='askida'` iki sebepten de görünür; ayrım `platform_askida_at` ile yapılır. Platform askısındaki kurumda kullanıcılar kiracı kapısında `403 kurum_askida` alır (taklit okuması hariç); abonelik işi (`kurumDurumunuEsitle`: ödeme, kurumsal aktivasyon) kurumu `aktif`e **çeviremez**; `POST /platform/kurumlar/:id/ac` kaldırır ve abonelik de kilitliyse kurumu `askida` bırakır. Uçlar: `askiya-al`, `ac`, ayrıca yalnız `yonetici` abonelik düzeltmeleri (`/platform/kurumlar/:id/abonelik...`), hepsi zorunlu nedenli ve denetimli ([api.md](../schema/api.md#platform-yönetimi-uçları-platform)).

## Değişiklik notu (2026-11-27): oturum belirteci dönüşümü, e-posta kaydı, nonce CSP (S1-08, S1-11, S1-12)

**Oturum belirteci döner (rotation) ve yeniden kullanım tespit edilir (S1-11).** Opak oturum (yenileme) belirteci artık `POST /auth/token` ile **Bearer** gönderildiğinde her yenilemede değişir; yanıtta `oturum_belirteci` döner ve istemci eskisinin yerine saklar (web/admin BFF httpOnly çerezi, mobil güvenli depo). Dönmüş (eski) bir belirteç tekrar sunulursa oturum satırı silinir, `sid` iptal listesine yazılır (ADR 0008; erişim belirteçleri anında 401), denetim kaydı `hesap.oturum_belirteci_yeniden_kullanildi` düşer ve istek 401 alır. Çerezle çağrı (Bearer yok) dönmez; birinci taraf istemcilerin hepsi Bearer kullanır.

- **Biçim.** Nesil >= 1 belirteç `<oturum_id>~<nesil>~<hmac>` (HMAC-SHA256, anahtar `BETTER_AUTH_SECRET`). Eski nesiller saklanmadan doğrulanır, tablo büyümez; oturum kimliğini bilen biri HMAC olmadan başkasının oturumunu iptal ettiremez. Nesil 0 (Better Auth'un rastgele belirteci) döndürülürken yalnız SHA-256'sı `ilk_belirtec_sha256`'ya yazılır. Sütunlar: `belirtec_nesil`, `belirtec_degisti_at`, `ilk_belirtec_sha256` (0025). Ayraç `~` seçildi: Better Auth bearer eklentisi `.` içeren değeri "imzalı" sayar.
- **Tolerans (varsayılan 30 sn, `OTURUM_YENILEME_TOLERANS_SN`, 0 = kapalı).** İki sekmenin/isteğin aynı anda yenilemesi ya da yanıtı kaybolan isteğin yeniden denenmesi mesru olarak eski belirteci tekrar sunar. Bir dönüşümden sonra bu sürede (a) güncel belirteç yeniden döndürülmez, (b) bir önceki belirteç iptal yerine **güncel belirteci** alır (ikisi aynı belirteci tutar). Böylece bir dönüşüm en sık tolerans aralığında bir olur ve "bir önceki"nden eski her nesil kesin eski sayılır. Dönüşüm koşullu güncellemeyle (`where belirtec_nesil = n`) atomiktir; yarışı kaybeden kazananın belirtecini alır. Bedeli: eski belirtece sahip biri bu pencerede güncel belirteci elde edebilir (tespit edilmez); pencere bu yüzden kısa. Pencereden sonra yanıtı kaybolan bir istemci eski belirteçle dönerse oturumu düşer ve yeniden OTP girişi yapar (kabul edilen bedel; gerekirse tolerans artırılır).
- **Çıkış.** `POST /auth/cikis` toleransta kalan eski belirteçle de oturumu kapatır (Better Auth eski belirteci tanımadığı için `signOut` sessizce hiçbir şey yapmazdı).

**E-posta kaydı numaralandırmaya kapalı (S1-08).** `EPOSTA_KAYIT_DOGRULAMALI` (üretimde varsayılan açık): `POST /auth/eposta/kayit` kayıtlı/kayıtsız her adres için aynı `200 {dogrulama_gerekli: true}` döner ve oturum vermez; Better Auth genel yinelenen-kayıt yanıtı (`requireEmailVerification`) parola özetini her iki yolda hesaplar. Yeni adrese doğrulama bağlantısı, kayıtlı adrese "kayıt denemesi" uyarısı gider (ayrım yalnız e-posta içeriğinde). Giriş doğrulanmış e-posta ister (doğrulanmamış hesap doğru parolayla 403 `EMAIL_NOT_VERIFIED` eşlemesi); böylece bir adresi önceden kaydedip sahibinin yerine hesap kurma da kapanır. Geliştirme/testte kapalıdır (betikler kayıt yanıtındaki oturumu kullanır) ve eski davranış (oturum + 409) sürer. Önceki "giriş doğrulamaya bağlı değildir" kararı yalnız bu kipte geçerlidir; telefon OTP girişi etkilenmez.

**Nonce tabanlı CSP (S1-12).** Web ve admin `script-src`, istek başına nonce + `'strict-dynamic'` kullanır (`'unsafe-inline'` yok). `proxy.ts` nonce üretip `x-nonce` ve `Content-Security-Policy` istek başlıklarını ayarlar (Next.js framework betiklerine nonce'u buradan yazar); kök düzen `headers()` okuyarak sayfaları dinamik çizer. `style-src` `'unsafe-inline'` kalır (React/Tailwind `style` öznitelikleri nonce alamaz; stil enjeksiyonu betik çalıştırmaz).

## Değişiklik notu (2026-12-04): yalnız telefon OTP girişi

**Karar (proje sahibi):** giriş yöntemi yalnız telefon OTP'dir. Önceki kararlardaki e-posta + parola kaydı/girişi ile Apple/Google sosyal girişi kaldırıldı.

- **Kaldırılanlar (api).** `POST /auth/eposta/kayit`, `POST /auth/eposta/giris`, ortam değişkeniyle açılan `POST /auth/sign-in/social` ve `GET /auth/callback/:provider`; Better Auth `emailAndPassword` ve `socialProviders` yapılandırması; `EPOSTA_KAYIT_DOGRULAMALI`, `GOOGLE_CLIENT_ID/_SECRET`, `APPLE_CLIENT_ID/_SECRET` ayarları; sözleşmeden `EpostaKayitGirdiSema`, `EpostaGirisGirdiSema`, `EpostaKayitYanitSema`. Better Auth işleyicisi (`auth.handler`) HTTP'ye bağlı değildir; yalnız `kimlik-yollari.ts`'te adı geçen uçlar vardır, dolayısıyla Better Auth'un kendi `/auth/sign-up/email`, `/auth/sign-in/email`, `/auth/sign-in/social` uçlarına dışarıdan erişim yoktur (test: `kimlik.test.ts`, rota envanteri: `rota-envanteri.test.ts`). Admin panelindeki "E-posta" sekmesi ve `/api/oturum/eposta-giris` BFF rotası da kalktı; platform girişi telefon OTP + TOTP ikinci adımıdır.
- **Notun geçersiz kıldığı karar.** 2026-11-27 notundaki "E-posta kaydı numaralandırmaya kapalı (S1-08)" paragrafı (`EPOSTA_KAYIT_DOGRULAMALI`, e-posta girişinde doğrulama zorunluluğu, hesap başına e-posta giriş kilidi) artık geçerli değildir; kayıt ve giriş ucu kalmadığından numaralandırma yüzeyi de kalmamıştır. Hesap numaralandırma koruması OTP için sürer (`otp/gonder` kayıtlı/kayıtsız aynı yanıt). Oturum belirteci dönüşümü (S1-11) ve nonce CSP (S1-12) aynen geçerlidir.
- **E-posta profil alanı olarak kalır.** `kullanicilar.eposta` (fatura/abonelik ve davet e-postaları için) ve doğrulaması (`POST /auth/eposta/dogrulama-gonder`, `GET /auth/eposta/dogrula`, web `/eposta-dogrula`) korunur; giriş yöntemi değildir ve girişi hiçbir zaman doğrulamaya bağlamaz. Bilinen boşluk: profilden e-posta adresi ekleme/değiştirme ucu yoktur (`PATCH /v1/hesap/ben` yalnız `gorunen_ad` ve `dil`); adres eskiden yalnız e-posta kaydıyla atanıyordu. Yeni kullanıcıların e-postası bu yüzden boştur; adres ekleme akışı ayrı bir özellik olarak tasarlanmalıdır.
- **Veri.** `hesap.hesaplar` içindeki `credential` kayıtları ve `parola_hash` sütunu (geçmiş e-posta kayıtlarından) silinmedi; yalnız kod kaldırıldı. Şema ve sütunlar bir sonraki temizlik göçüne bırakıldı. KVKK hesap silme yeniden doğrulamasındaki `parola` yöntemi eski e-posta hesapları için kodda durur; yeni hesaplar yalnız `otp` kullanabilir.
- **Platform CLI.** `platform:yonetici-ekle` yalnız telefon kabul eder (e-postayla eklenen kullanıcı giriş yapamazdı).

## Değişiklik notu (2026-12-16): giriş izin listesi ve demo giriş kodu

**Karar (proje sahibi):** ürün önce kendi aralarında ücretsiz bir web demosu olarak çıkacak; SMS sağlayıcısı (Netgsm) yok. Giriş yine yalnız telefon OTP'sidir, iki ek mekanizmayla:

- **Giriş izin listesi.** `GIRIS_IZIN_LISTESI=kapali` (varsayılan, davranış değişmez) | `zorunlu`. `zorunlu` iken `POST /auth/otp/gonder` ve `/auth/otp/dogrula` yalnız izin listesindeki numaralar için çalışır; diğerleri `403 giris_izinli_degil` ("Bu numara şu an giriş için tanımlı değil."), başka bilgi sızdırılmaz. Etkin izin = `GIRIS_IZINLI_TELEFONLAR` (ortam tohumu, E.164) ∪ `hesap.giris_izinleri` (platform tablosu, `/platform/giris-izinleri`: liste/ekle/sil, yalnız `yonetici` rolü, telefon maskeli, denetimde telefon yok). Kontrol hem OTP isteğinde hem doğrulamada yapılır (istekten sonra listeden çıkarılan numara kodla giremez). Silme açık oturumları sonlandırmaz; yalnız yeni giriş kodunu engeller. KVKK yeniden doğrulaması (oturum açmış kullanıcı) bu kapıya bağlı değildir.
- **Demo kodu.** `SMS_SAGLAYICI=demo` iken SMS gönderilmez; Better Auth'un ürettiği kod, izin listesindeki numara için `DEMO_GIRIS_KODU` (sır, 6 hane) ile değiştirilir (`sendOTP` içinde kayıtlı değer güncellenir). Böylece süre, tek kullanım, 5 yanlış deneme sınırı ve OTP istek hız sınırları (telefon 5/saat, IP 20/saat) Better Auth ve uygulama katmanında aynen kalır. Listede olmayan numara için kod değiştirilmez. `demo` her ortamda `DEMO_GIRIS_KODU` ve `GIRIS_IZIN_LISTESI=zorunlu` ister.
- **Üretim denetimi.** Üretimde `demo` yalnız `GIRIS_IZIN_LISTESI=zorunlu` ve zayıf olmayan kodla (tüm haneler aynı ya da ardışık reddedilir) kabul edilir; bu iki ihlal `URETIM_YER_TUTUCU_IZINLI` ile atlanamaz. Kabul edilince `URETIM_YER_TUTUCU_IZINLI=sms` gerekmez; yine de `sms` yer tutucusu gibi açılışta `warn`, `/health` `yer_tutucu_saglayicilar` ve `kopru_yer_tutucu_saglayici` metriğinde görünür. Gerçek SMS gelince `SMS_SAGLAYICI=demo` kaldırılır.

## Değişiklik notu (2026-12-17): e-posta kodu ikinci giriş yöntemi

**Karar (proje sahibi):** telefon OTP'nin **yanına** ikinci giriş yöntemi olarak 6 haneli e-posta kodu eklenir; iki yöntem birlikte yaşar. E-posta + parola ve sihirli bağlantı yoktur. **Gerekçe:** SMS sözleşmesi yok ve SMS maliyeti/gecikmesi demoyu tıkıyor; öğrenciler telefonla girmeye devam eder, öğretmen ve yöneticiler e-postayla girebilir. 2026-12-04 kararındaki "giriş yalnız telefon OTP" cümlesi bu notla "telefon OTP **ve** e-posta kodu" olur; parola ve sosyal giriş kaldırılmış kalır.

- **Altyapı.** Better Auth `emailOTP` eklentisi (6 hane, 5 dakika, en çok 5 yanlış deneme, kod `hashed` saklanır). Better Auth'un kendi HTTP uçları yine bağlı değildir; yalnız `eposta-otp-yollari.ts`'te iki uç vardır: `POST /auth/eposta-otp/gonder` ve `POST /auth/eposta-otp/dogrula` (telefon uçlarının eşi). Hız sınırı telefon OTP ile aynıdır ve aynı `hesap.otp_istekleri` tablosunu paylaşır (`otp-hiz.ts`): adres başına 5/saat, IP başına 20/saat. `gonder` kayıtlı ve kayıtsız adres için aynı yanıtı verir (numaralandırma yok). Kod hiçbir olaya, denetim kaydına ya da loga yazılmaz; denetim kayıtlarında adres yer almaz; platform uçları yanıtta yalnız maskeli adres (`eposta_maskeli`) döner, tıpkı telefon gibi.
- **Gönderim ve açılış kapısı.** Mail mevcut `EpostaGonderici` ile gider (`EPOSTA_SAGLAYICI=smtp|log`), düz Türkçe metin, ad ve telefon içermez. `log` sağlayıcıda mail gönderilemediği için e-posta uçları `503 eposta_girisi_kapali` döner; yöntem keşfi için herkese açık `GET /auth/yontemler` → `{telefon: true, eposta: EPOSTA_SAGLAYICI==='smtp'}`. Web ve mobil e-posta sekmesini yalnız `eposta: true` iken gösterir. Demo (`log`) bu yüzden telefon (demo kodu) ile çalışmaya devam eder.
- **Hesap eşleme (güvenlik kritik).** Kod girişi adresin sahipliğinin kanıtıdır. Adres bir hesapta *doğrulanmış* duruyorsa o hesaba girilir; hiçbir hesapta yoksa yeni hesap açılır ve adres doğrulanmış yazılır. Adres bir hesapta *doğrulanmamış* duruyorsa: kullanıcının **kendi yazdığı** adres (Hesabım, bağlantı doğrulaması bekleyen) ise adres o hesaptan bırakılır (`null`) ve kodu giren kişiye yeni hesap açılır — yazan kişi sahipliği kanıtlamamıştır, kodu giren kanıtlamıştır; hesabın telefonu varsa telefon hesabı bozulmaz, yanlış yazılmış adres gerçek sahibin hesabını ele geçirmez. Bir hesap hem telefon hem e-posta taşıyabilir: telefonla giren kullanıcı Hesabım'da e-posta ekler ve bağlantıyla doğrularsa sonra e-postayla aynı hesaba girer.
- **Platformca atanan adres (`kullanicilar.eposta_atandi_at`, migration 0034).** Platform yöneticisi kurum oluştururken ya da "Kuruma üye ekle"de telefon *ya da* e-posta verebilir. E-posta ile eklenen yeni kişinin hesabı doğrulanmamış adresle açılır; adres sahibi tarafından değil yönetici tarafından girildiği için `eposta_atandi_at` damgalanır. Bu damga şunu söyler: "bu adresi sahibi yazmadı, platform atadı". Etkisi iki yerde: (1) ilk e-posta kodu girişinde hesap kodu girene aittir ve adres doğrulanmış olur (kod posta kutusunun kanıtıdır); (2) giriş izni (a) bu adresi, hesapta etkin üyelik varsa, doğrulanmamış olsa da kabul eder. **Güvenlik gerekçesi:** damga olmasaydı iki kötü seçenek kalırdı — ya yönetici atamaları OTP'den önce çalışmazdı (kimse giremezdi), ya da kullanıcının kendi yazdığı doğrulanmamış adres de izin sayılırdı (kendi hesabına başkasının adresini yazan, o kişinin posta kutusuyla hesabını devretmiş olurdu; izin listesini de kullanıcı kendi yazarak delebilirdi). Damgalı adres izne yalnız etkin üyelikle birlikte yetki verir, kod yine de posta kutusunun kanıtı gerektirir; kullanıcının kendi yazdığı doğrulanmamış adres izin vermez ve OTP'de hesabı devretmez. Başarılı ilk girişte damga silinir (adres artık doğrulanmıştır). Telefonsuz eski hesaplarda (yalnız e-posta taşıyan, damgasız) doğrulanmamış adres, devralınacak telefon hesabı olmadığı için kod sahibine girer; bu eski (e-posta kaydı dönemi) hesaplar için bilinen kenar durumdur.
- **Giriş izni (`GIRIS_IZIN_LISTESI=zorunlu`).** E-posta girişi yalnız (a) adresi taşıyan kullanıcının etkin üyeliği varsa (adres doğrulanmış *ya da* platformca atanmış), ya da (b) adrese bekleyen, süresi dolmamış davet varsa açılır. (b) için `hesap.epostaya_bekleyen_davet_var_mi(citext)` (`SECURITY DEFINER`, `search_path = hesap, pg_temp`, yalnız `api_app` ve `api_sistem` çalıştırır; `telefona_bekleyen_davet_var_mi` ile aynı kalıp). Platform izin listesi (`GIRIS_IZINLI_TELEFONLAR` ve `hesap.giris_izinleri`) yalnız telefondur; e-posta için izin vermez. Kontrol `gonder`'de ve `dogrula`'da yapılır; ret `403 giris_izinli_degil` (mesajı adresten söz eder, telefon numarasından değil). Platform yönetici paneli girişi telefon OTP + TOTP olarak kalır.
- **KVKK hesap silme yeniden doğrulaması.** `POST /v1/hesap/ben/silme-talebi/kod-gonder` gövdesinde `yontem: 'otp' | 'eposta_otp'` (yoksa `otp`) alır; `eposta_otp` kodu oturumdaki kullanıcının kendi *doğrulanmış* adresine gider (adres istekten alınmaz; platformca atanmış, sahibince doğrulanmamış adres kullanılamaz, 409 `conflict`), aynı `otp_istekleri` sayacıyla adres başına saatte 5 / IP başına saatte 20 sınırı uygulanır ve SMTP kapalıysa 503 `eposta_girisi_kapali`. Kod Better Auth `email-verification` türüyle üretilir (giriş kodundan ayrı kayıt; giriş kodu silmeyi açamaz). `GET /ben/silme-talebi` `dogrulama_yontemleri` listesinde telefon varsa `otp`, doğrulanmış e-posta varsa (ve SMTP açıksa) `eposta_otp` döner; ikisi varsa kullanıcı seçer. Talepte `dogrulama.yontem` saklanır (`silme_talepleri_yontem_chk`a `eposta_otp` eklendi, migration 0035). Yalnız telefonu olan kullanıcıda davranış değişmedi.
- **Bilinen sınırlar.** (1) ~~KVKK hesap silme yeniden doğrulaması yalnız telefon OTP~~ kapatıldı (yukarıdaki "KVKK hesap silme yeniden doğrulaması" maddesi). (2) E-posta hesabına telefon ekleme akışı yoktur. (3) Better Auth'un `emailOTP` terfi yolu (`revokeUnprovenAccountAccess`) kimlik kuralı olarak UUID olmayan bir kayıt kimliği üretir ve `dogrulamalar.id uuid` ile çakışır; bu yüzden doğrulanmamış sahibin terfisi (adres doğrulama, eski parola/sosyal bağlantıların silinmesi) Better Auth'a bırakılmaz, `eposta-otp-yollari.ts` içinde kod doğrulandıktan sonra açıkça yapılır.
