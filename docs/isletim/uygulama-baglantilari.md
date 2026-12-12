# Uygulama bağlantıları (evrensel bağlantı ve App Links)

Davet bağlantısı `https://<web alanı>/davet/<belirtec>` biçimindedir (api `WEB_URL` + `/davet/...`). Uygulama kuruluysa iOS (universal link) ve Android (App Links) bağlantıyı doğrudan uygulamada açar (`+native-intent` → `/davet/<belirtec>`, `kopru://davet/<belirtec>` ile aynı ekran); kurulu değilse web sayfası açılır. Çalışması için alan adı, derleme ve web ortamı aynı değerlerle ayarlanmalıdır.

## Ortam değişkenleri

| Değişken               | Nerede             | Anlam                                                                                                                |
| ---------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `KOPRU_WEB_ALANI`      | mobil derleme      | Web'in herkese açık alan adı (şemasız; varsayılan `app.koprudigital.com` **yer tutucu**). `WEB_URL` ile aynı olmalı. |
| `APP_BUNDLE_ID`        | mobil + web        | iOS bundle id ve Android paket adı (varsayılan `com.koprudigital.app`). İkisinde de aynı değer.                      |
| `KOPRU_APPLE_TEAM_ID`  | web çalışma zamanı | Apple Developer Team ID (10 karakter). Yoksa `apple-app-site-association` 404 döner.                                 |
| `KOPRU_ANDROID_SHA256` | web çalışma zamanı | Android imza sertifikası SHA-256 parmak izi (`AA:BB:...`, virgülle birden çok). Yoksa `assetlinks.json` 404 döner.   |

Parmak izi: Play Console > Uygulama bütünlüğü > Uygulama imzalama (Play imzalıysa **uygulama imzalama anahtarı**, yükleme anahtarı değil); yerel debug için `keytool -list -v -keystore ~/.android/debug.keystore -storepass android`. Hiçbiri sır değildir ama depoya yazılmaz; EAS ortam değişkeni ve dağıtım yapılandırması kullanılır.

Alan adı, mobil derlemede `app.config.ts` ile iOS `associatedDomains` (`applinks:<alan>`) ve Android `intentFilters` (`autoVerify`, https, `pathPrefix=/davet`) olarak gömülür; değişince **yeni native derleme** gerekir.

## Doğrulama

Web (yerelde ya da canlıda):

```bash
curl -si https://<alan>/.well-known/apple-app-site-association   # 200, content-type: application/json, yönlendirme yok
curl -si https://<alan>/.well-known/assetlinks.json              # 200, application/json
```

iOS: Apple CDN kopyası (bağlantı ilk kurulumda buradan okunur, değişiklik gecikebilir):

```bash
curl -s https://app-site-association.cdn-apple.com/a/v1/<alan>
```

Cihazda: Ayarlar > Geliştirici > Associated Domains Development ile alan adına `?mode=developer` eklenir (geliştirme profili); bağlantıya Notlar/Mesajlar'dan dokun (Safari adres çubuğuna yazmak evrensel bağlantıyı tetiklemez).

Android:

```bash
adb shell pm verify-app-links --re-verify <paket adı>
adb shell pm get-app-links <paket adı>      # alan için "verified" görülmeli
adb shell am start -a android.intent.action.VIEW -d "https://<alan>/davet/ornek" <paket adı>
```

Google'ın doğrulayıcısı: `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<alan>&relation=delegate_permission/common.handle_all_urls`.

Notlar: `.well-known` yolları `proxy.ts` eşleştiricisinin dışındadır (oturum ve CSP gerekmez); alan adı HTTPS olmalı ve yönlendirme yapmamalıdır.
