# Mimari karar kayıtları (ADR)

Biçim: Michael Nygard. Her kayıt `Başlık`, `Durum`, `Bağlam`, `Karar`, `Sonuçlar`, `Değerlendirilen alternatifler` bölümlerini içerir. Kabul edilmiş bir kararı değiştirmek için yeni ADR yazılır, eskinin durumu `Yerine geçti: NNNN` yapılır. Kayıtlar silinmez.

| No | Başlık | Durum |
| --- | --- | --- |
| [0001](0001-pragmatik-mikroservis.md) | Pragmatik mikroservis: 4 servis ve sınırları | Kabul edildi |
| [0002](0002-olay-sozlesmesi-outbox-idempotent-tuketici.md) | Olay sözleşmesi, outbox ve idempotent tüketiciler | Kabul edildi |
| [0003](0003-kiraci-izolasyonu-rls.md) | Kiracı izolasyonu: kurum_id, RLS ve withTenant işlemi | Kabul edildi |
| [0004](0004-kimlik-dogrulama-ve-yetkilendirme.md) | Kimlik doğrulama ve yetkilendirme | Kabul edildi |
| [0005](0005-dagitim-docker-kamal.md) | Dağıtım: Docker, Kamal ve Türkiye'de barındırma | Kabul edildi |
| [0006](0006-adlandirma-ve-dil-kurallari.md) | Adlandırma ve dil kuralları | Kabul edildi |
| [0007](0007-para-ve-defterler.md) | Para ve defterler: kuruş, append-only defter, ters kayıt | Kabul edildi |
| [0008](0008-erisim-belirteci-iptali-sid-listesi.md) | Erişim belirteci iptali: NATS KV `sid` listesi | Kabul edildi |
| [0009](0009-guvenilir-proxy-istemci-ip.md) | Güvenilir proxy ve gerçek istemci IP'si | Kabul edildi |
| [0010](0010-kullanici-duzeyi-olaylar-ve-kvkk-silme.md) | Kullanıcı düzeyi olaylar ve KVKK hesap silme | Kabul edildi |
| [0011](0011-karakter-animasyonu-svg-rive-faz2.md) | Karakter animasyonu: Faz 1'de SVG, Rive Faz 2 | Kabul edildi |
| [0012](0012-kapali-kayit-platformdan-kurum-ve-telefona-bagli-davet.md) | Kapalı kayıt: kurumu platform açar, giriş izni üç kaynaktan, davet telefona bağlı | Kabul edildi |
| [0013](0013-taklit-oturumunu-web-uygulamasinda-acma.md) | Taklit oturumunu web uygulamasında açma: tek kullanımlık aktarım kodu, ayrı çerez, salt okunur | Kabul edildi |

Şema dokümanları: [../schema/README.md](../schema/README.md).

## Yeni ADR açmak

1. Sonraki numarayı kullan (`0010-...md`). Dosya adı ASCII, `kebab-case` ([0006](0006-adlandirma-ve-dil-kurallari.md)).
2. Yukarıdaki altı bölümü doldur. Alternatifleri gerekçesiyle yaz.
3. Bu tabloya satır ekle.
