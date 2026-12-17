# Production'a çıkış kontrol listesi

Son güncelleme: 16 Aralık 2026 (PR #132–#137, demo hazırlığı ve uçtan uca test turları sonrası). Bu liste `docs/urun/devir-notu.md` ve `docs/urun/plan.md` ile birlikte okunur.
Kodun production'ı engelleyen açıkları kapatıldı. Kalanların çoğu dış hesaplara, sözleşmelere ve proje sahibinin kararlarına bağlı.

İşaretler: ✅ tamam · ⏳ kod hazır, dış hesap ya da deneme bekliyor · ⛔ production'ı engelliyor · 🟡 lansman öncesi önerilir

## 0. Demo çıkışı (kapalı grup, yalnız web)

Proje sahibi kararı (16 Aralık 2026): ürün önce kendi aralarında ücretsiz bir **web demosu** olarak çıkar. Demo, aşağıdaki bölümlerdeki engellerin çoğunu **bilerek ertelemiştir**; bu, production'a çıkış değildir. Kurulum: [demo-kurulumu.md](demo-kurulumu.md), hedef: `config/deploy.demo.yml`.

**Demo için şart olanlar:**

| Durum | İş                                   | Not                                                                                                                                                                                                                                                                                                                     |
| ----- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅    | Sunucu (tek VM)                      | 16 Aralık 2026: Google Cloud `europe-west8` (Milano), e2-standard-2 (2 vCPU / 8 GB), 100 GB, Debian 13, 2 GB swap. 80/443 açık, 22 yalnız yönetim IP'si. **Türkiye'de değil:** demoda gerçek kişisel veri yok diye kabul edildi; gerçek veriden önce Türkiye'ye taşınır.                                                |
| ✅    | Alan adı ve DNS                      | `koprudigital.com.tr` (Türkticaret, 2026-12-17). A kayıtları `app`, `api`, `admin`, `s3` → sunucu IP'si; `DEMO_ALAN_ADI` değişti, tüm servisler ve `s3` yeniden dağıtıldı. Let's Encrypt sertifikası ilk HTTPS isteğinde alınır. Eski `sslip.io` adresleri kapandı. Yenileme: yıllık, otomatik yenileme açık tutulmalı. |
| ✅    | S3 (nesne depolama)                  | RustFS 1.0.7 accessory'si; kova ve CORS'u medya açılışta kurar (`S3_KOVA_YAPILANDIR=true`). CORS dışarıdan doğrulandı (app izinli, başka origin 403). Tarayıcıdan gerçek yükleme ilk girişte denenecek.                                                                                                                 |
| ✅    | Kod: giriş izin listesi + demo kodu  | #132. `GIRIS_IZIN_LISTESI=zorunlu`, `SMS_SAGLAYICI=demo`, `GIRIS_IZINLI_TELEFONLAR` ve `DEMO_GIRIS_KODU` Kamal sırları. Platform listesi yalnız istisnalar (platform ekibi) içindir; kullanıcılar kurum üyeliği ya da telefonlu davetle giriş izni alır (ADR 0012). `demo` için `sms` izni gerekmez.                    |
| ✅    | Kod: kapalı kayıt                    | ADR 0012. `KURUM_ACMA=platform` (deploy yapılandırmalarında açık): kurumu admin "Kurum oluştur" açar; davetler telefona bağlıdır. Self-servis onboarding yalnız `KURUM_ACMA=herkes` (geliştirme) iken çalışır.                                                                                                          |
| ✅    | Kod: web kurum kurulumu (onboarding) | #136. Yalnız `KURUM_ACMA=herkes` iken: yeni hoca `kurum-sec` → "Kurumunu kur". Ödeme kapalıyken abonelik ekranı "ücretsiz deneme" der. Kurumlar 14 günlük denemeyle açılır; admin "Kurumlar"dan deneme uzatılır.                                                                                                        |
| ⏳    | Yedek                                | Günlük `pg_dump` cron'da (03:30 TR), ilk çalıştırma başarılı; Google Cloud günlük disk snapshot'ı. **Eksik:** makine dışı kopya (`YEDEK_UZAK_KOMUT`) ve ilk geri yükleme denemesi.                                                                                                                                      |
| ✅    | Demo dağıtımı                        | 16 Aralık 2026: altı servis + PostgreSQL 17.12, NATS 2.15.4, RustFS 1.0.7 ayakta; göçler, `path_prefix`, Let's Encrypt, pre-deploy hook gerçek sunucuda çalıştı. Bulunan sorunlar #145'te düzeltildi. Müfredat taslak yüklendi (LGS/TYT/AYT), yayın admin'den.                                                          |
| ⏳    | Kayıt defteri belirteci              | ghcr.io classic token'da `repo` yetkisi de var ve son kullanma tarihi yok (proje sahibi şimdilik bu haliyle kullanmaya karar verdi). Kamal belirteci sunucuya da yazar (`~deploy/.docker/config.json`): gerçek veriden önce yalnız `write:packages`, süreli bir belirteçle değiştirilir.                                |

**Bilinçli ertelenenler (demo için; genel açılış ve ücret almadan önce ŞART):**

| Konu                   | Demo'daki durum                                                 | Not                                          |
| ---------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| SMS (Netgsm)           | Gönderilmez; izinli numaralara sabit kod                        | Bölüm 1                                      |
| e-Arşiv                | `log`; fatura PDF'i oluşmaz                                     | ücret alınmadığı için fatura yok             |
| Push                   | `log`; mobil uygulama yok                                       |                                              |
| SMTP                   | `EPOSTA_SAGLAYICI=log`                                          |                                              |
| iyzico / RevenueCat    | `ODEME_IYZICO=kapali`; ücret alınmaz                            | Bölüm 2                                      |
| KVKK metinleri, VERBİS | Yer tutucu; **kapalı grupla ve gerçek kişisel veri girilmeden** | **Genel açılıştan önce şart.** Bölüm 1       |
| KVKK silme kararları   | Kod mevcut varsayılanlarla çalışır                              | **Genel açılıştan önce şart.**               |
| Dış pentest            | Yapılmadı (kapalı kullanıcı grubu, admin `PLATFORM_IP_IZINLI`)  | **Genel açılıştan önce şart.**               |
| Mağaza, mobil          | Yok (yalnız web)                                                | Bölüm 4                                      |
| İki VM, pgBackRest     | Tek VM, günlük `pg_dump`                                        | ADR 0005 sapma notu; geri dönüş koşulu orada |

## 1. Production'ı engelleyenler

Bunlar tamamlanmadan production **açılmaz**: üretim yapılandırma denetimi (`docs/isletim/dagitim.md` "Üretim yapılandırma denetimi") eksik ya da yer tutucu değerle açılışı reddeder. `config/deploy.production.yml`'de `URETIM_YER_TUTUCU_IZINLI` bilerek yoktur.

| Durum | İş                                         | Sahibi                          | Not                                                                                                                                                                                                                                                                                                              |
| ----- | ------------------------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ⛔    | **SMS sağlayıcısı (Netgsm)**               | proje sahibi (hesap) + kod      | Giriş yalnız telefon OTP'si; SMS olmadan kimse giriş yapamaz. Kod tarafı **bilerek ertelendi** (proje sahibi kararı, 15 Aralık 2026): `bildirim`'de `POST /ic/sms` + Netgsm sağlayıcısı, `api`'nin `SmsGonderici`'sinin bu uca bağlanması (ADR 0001/0002: senkron iç çağrı). `SMS_SAGLAYICI` şu an yalnız `log`. |
| ⛔    | **Barındırma sağlayıcısı** (Türkiye'de VM) | proje sahibi                    | Aday karşılaştırması `saglayici-karsilastirma.md`. Seçilince `STAGING_*` / production değişkenleri verilir.                                                                                                                                                                                                      |
| ⛔    | **e-Arşiv entegratörü**                    | proje sahibi (seçim) + kod      | `EARSIV_SAGLAYICI` yalnız `log`; fatura PDF'i oluşmaz. Web fatura listesi ve PDF indirme ucu hazır (#128). Kalan: gerçek sağlayıcı + PDF'i medyaya yazacak servisler arası iç uç (medya `/ic/...`; bugün yok) + dosyanın "bağlandı" işaretlenmesi.                                                               |
| ⛔    | **Push (Expo/EAS proje kimliği)**          | proje sahibi (hesap)            | `PUSH_SAGLAYICI=expo` için EAS proje kimliği gerekir. Gerçek cihazda push denenmedi.                                                                                                                                                                                                                             |
| ⛔    | **E-posta (SMTP sağlayıcısı)**             | proje sahibi                    | `EPOSTA_SAGLAYICI=smtp` + gerçek `SMTP_HOST`. Production'da `log` kabul edilmez.                                                                                                                                                                                                                                 |
| ⛔    | **KVKK metinleri**                         | KVKK avukatı                    | Aydınlatma metni yer tutucu; avukat metni yeni sürüm olarak yayınlanır. VERBİS kaydı. RevenueCat aydınlatma metnine ve envantere eklenmeli.                                                                                                                                                                      |
| ⛔    | **KVKK silme kararları**                   | proje sahibi (avukatı bekliyor) | 30 gün soğuma, rıza kaydının saklanması, 18 yaş altı için veli onayı. `docs/schema/kvkk-silme.md`. Kod şu anki varsayılanlarla çalışıyor.                                                                                                                                                                        |
| ⛔    | **Dış pentest**                            | proje sahibi (firma)            | İç denetim `guvenlik-denetimi.md`. Plan: genel beta ön koşulu.                                                                                                                                                                                                                                                   |

## 2. Ödeme ve abonelik

| Durum | İş                                                      | Not                                                                                                                                                  |
| ----- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| ⏳    | iyzico üye işyeri + sandbox doğrulaması                 | Protokol ayrıntıları `iyzico.ts: IYZICO_PROTOKOL`. Production'da `IYZICO_BASE_URL=https://api.iyzipay.com` (sandbox adresiyle gerçek kanal açılmaz). |
| ⏳    | RevenueCat + App Store Connect / Google Play ürünleri   | `revenuecat.ts: REVENUECAT_PROTOKOL`. Ürün kodları admin `/planlar` ekranından girilir; girilene kadar mobilde planlar "Yakında".                    |
| ⛔    | Plan fiyatları ve limitleri                             | Katalog yer tutucu. Onaylanınca yeni plan sürümü olarak girilir.                                                                                     |
| 🟡    | Çift kanal ödemede eski aboneliğin otomatik iade/iptali | Bugün alarm logu + elle işlem.                                                                                                                       |

## 3. Altyapı ve işletim

| Durum | İş                                                                | Not                                                                                                                                                                                                                            |
| ----- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ✅    | Üretim yapılandırma denetimi (fail-fast)                          | #129. Tüm servisler, worker'lar, web/admin başlatıcısı. Staging `sms,earsiv,push` yer tutucu iznine sahip; `/health` `yer_tutucu_saglayicilar` alanı ve `kopru_yer_tutucu_saglayici` metriği.                                  |
| ✅    | Disk, WAL, replikasyon yuvası, yedek yaşı, exporter yok alarmları | #125. `node_exporter` + `postgres_exporter` staging accessory; `promtool` birim testleri.                                                                                                                                      |
| ✅    | Fail-open token iptali alarmı                                     | Önceden vardı (`KopruIptalKontrolAtlandi*`); #125 promtool testi ekledi.                                                                                                                                                       |
| ✅    | Çoklu kopya güvenliği                                             | #126. Sınıf kodu deneme sayacı Postgres'te; tarama sonuçları `coklu-kopya.md`.                                                                                                                                                 |
| ⏳    | Staging kurulumu                                                  | Kamal yapılandırması hazır ve yerel Docker'da prova edildi. Gerçek sunucuda denenmedi: Let's Encrypt, `path_prefix`, pre-deploy hook, TLS/yük dengeleyici, exporter accessory'leri (`rslave`), toplayıcının hedefleri çekmesi. |
| ⏳    | Alarmların Grafana/Alertmanager'a bağlanması                      | Kurallar hazır; bildirim kanalı (e-posta/telefon) seçilmeli. `KopruYedekYasli` yalnız pgBackRest olan production'a yüklenir.                                                                                                   |
| ⏳    | Ağ ve güven ayarları                                              | `TRUST_PROXY`/`API_TRUST_PROXY` yalnız özel ağdaki proxy; `WEB_GUVENILEN_PROXY_SAYISI=1`; api'ye doğrudan genel erişim yok (ADR 0009). `PLATFORM_IP_IZINLI`, admin ayrı alt alan adı, `WEB_CSP_EK_KAYNAKLAR`'a S3 adresi.      |
| ⏳    | Gerçek pgBackRest yedeği ve geri yükleme tatbikatı                | Betik ve tatbikat belgesi var; gerçek depoda denenmedi.                                                                                                                                                                        |
| 🟡    | Paylaşımlı hız sınırlayıcı                                        | Fastify rate-limit kopya başına; güvenlik sınırları zaten DB'de. Gerekirse ADR ile.                                                                                                                                            |

## 4. Mobil ve mağaza

| Durum | İş                                                 | Not                                                                                                                                                                |
| ----- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ⛔    | Apple Developer (D-U-N-S) ve Google Play hesapları | Şirket kuruluşu ön koşul.                                                                                                                                          |
| ⛔    | İnceleme için demo hesap                           | Mağaza incelemesi OTP girişini geçebilmeli.                                                                                                                        |
| ⏳    | Universal link / App Links                         | Kod hazır (`uygulama-baglantilari.md`); gerçek alan adı, Team ID, imza parmak izi ve cihazda doğrulama kaldı.                                                      |
| ⏳    | Yeni native derleme                                | Yeni yerel modüller (tarih seçici, belge seçici, iOS belge tarayıcı, Android ML Kit #127) yeni dev build / EAS derlemesi ister.                                    |
| ⏳    | Cihaz denemeleri                                   | Android'de sınıf kodu, operasyon ekranları, ML Kit tarayıcı; iOS/Android'de büyük yazı, ekran okuyucu, gerçek uçak modu, kapalı uygulamada derin bağlantı ve push. |
| 🟡    | 13 yaş altı hedeflenirse çocuk politikaları        | Mağaza politikaları.                                                                                                                                               |

## 5. İçerik ve ürün

| Durum | İş                    | Not                                                                                         |
| ----- | --------------------- | ------------------------------------------------------------------------------------------- |
| ⛔    | Deneme net kuralları  | Yanlış katsayıları, soru dağılımları ve süreler ÖSYM/MEB kılavuzlarıyla doğrulanmalı.       |
| ⛔    | Müfredat içeriği      | Taslak; branş öğretmeni kontrolünden sonra admin müfredat editöründen yayınlanır.           |
| 🟡    | Marka ve karakter     | "Köprü" adı ve logo geçici; nihai karakter çizimi özgün siluetle (illüstratör, Faz 2 Rive). |
| 🟡    | Koçluk süre hedefleri | 15 sn kayıt ve 30 sn değerlendirme bir koçla kronometreyle ölçülmeli.                       |

## 6. Production günü sırası (özet)

1. Sağlayıcı hesapları ve sırlar hazır (SMS, SMTP, e-Arşiv, push, iyzico, RevenueCat).
2. Staging'de uçtan uca deneme: gerçek SMS ile giriş, ödeme sandbox'ı, push, yedek ve geri yükleme.
3. Production değişkenleri: `URETIM_YER_TUTUCU_IZINLI` **yok**; açılış denetimi hatasız geçmeli.
4. Alarmların bildirim kanalı denenmiş olmalı (sahte bir alarmı tetikle).
5. Müfredat ve deneme kuralları yayınlanmış, KVKK metni yayınlanmış olmalı.
6. Mağaza sürümleri incelemeden geçmiş olmalı.
