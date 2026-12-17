# Demo kurulumu (tek makine, yalnız web, ücretsiz)

Tarih: 16 Aralık 2026 (proje sahibi kararı). Karar kaydı: [ADR 0005](../adr/0005-dagitim-docker-kamal.md) "Değişiklik notu (2026-12-16, demo: tek makine)". Genel dağıtım bilgisi [dagitim.md](dagitim.md)'dedir; bu belge yalnız demo hedefinin (`kamal -d demo`) farklarını ve adım adım ilk kurulumunu verir.

## Demo nedir, ne değildir

- **Kapalı kullanıcı grubu** (proje sahibinin kendi aralarında) için **yalnız web** demosu. Mobil uygulama, mağaza ve veli arayüzü yok.
- **Ücret alınmaz:** `ODEME_IYZICO=kapali`. Üretim denetimi `kapali`'yı kabul eder, yalnız `sahte`'yi reddeder (`dagitim.md` "Üretim yapılandırma denetimi").
- **SMS gönderilmez.** Giriş yalnız **giriş izni olan** telefon numaralarıyla (platform listesi, kurum üyeliği ya da bekleyen davet) yapılır ve kod sabittir (`SMS_SAGLAYICI=demo`, `GIRIS_IZIN_LISTESI=zorunlu`, `KURUM_ACMA=platform`, sır `DEMO_GIRIS_KODU`; bkz. "Giriş ayarları").
- **NODE_ENV=production ve üretim yapılandırma denetimi açıktır.** Yer tutucuya izin: `URETIM_YER_TUTUCU_IZINLI=earsiv,push,eposta` (`eposta`: gerçek SMTP yok; `earsiv`: entegratör yok; `push`: mobil yok). `sms` listede yoktur: `SMS_SAGLAYICI=demo` üretim denetiminde ayrı ele alınır (zayıf kod reddedilir, açılışta `warn`, `/health` `yer_tutucu_saglayicilar` içinde `sms` görünür) ve `sms` izni istemez.
- **Bilinçli ertelemeler (demo için; genel açılıştan önce ŞARTTIR):** KVKK aydınlatma metni ve silme kararları, VERBİS, dış pentest, gerçek SMS, e-Arşiv, e-posta, push, iyzico, mağaza. Demo yalnızca kapalı grupla ve **gerçek öğrenci/veli verisi girilmeden** kullanılmalıdır; gruba bu söylenir. Ayrıntı: [production-kontrol-listesi.md](production-kontrol-listesi.md) "Demo çıkışı".

## Giriş ayarları

Kapalı kayıt modeli ([ADR 0012](../adr/0012-kapali-kayit-platformdan-kurum-ve-telefona-bagli-davet.md)) geçerlidir: kurumu **platform yöneticisi** açar, kullanıcılar **davetle** girer. Kimse kendi başına kurum kuramaz.

| Ayar                         | Nerede                          | Anlamı                                                                                                                |
| ---------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GIRIS_IZIN_LISTESI=zorunlu` | `deploy.demo.yml` (düz)         | Giriş izni gerekir (aşağıdaki üç kaynaktan biri)                                                                      |
| `KURUM_ACMA=platform`        | `deploy.demo.yml` (düz)         | `POST /v1/hesap/kurumlar` kapalı (`403 kurum_acma_kapali`); web "Kurumunu kur" gizlenir. Üretimde varsayılan da budur |
| `SMS_SAGLAYICI=demo`         | `deploy.demo.yml` (düz)         | SMS gönderilmez; giriş izni olan numaralar için sabit kod                                                             |
| `GIRIS_IZINLI_TELEFONLAR`    | `.kamal/secrets.demo` (**sır**) | Virgüllü E.164; **yalnız ilk platform yöneticisi / ekip için tohum**. Kişisel veri olduğu için sırdır                 |
| `DEMO_GIRIS_KODU`            | `.kamal/secrets.demo` (**sır**) | 6 hane sabit kod; zayıf kod (`000000`, `123456` vb.) reddedilir                                                       |

**Bir numara şu üç kaynaktan biri varsa giriş yapabilir** (`GIRIS_IZIN_LISTESI=zorunlu`; OTP gönderme ve doğrulamada aynı kontrol):

1. **Platform izin listesi** (`GIRIS_IZINLI_TELEFONLAR` tohumu ∪ admin "Giriş izinleri" sayfası): yalnız **istisnalar** içindir (platform ekibi, henüz kurumu olmayan yönetici adayları). Demo kullanıcılarını tek tek bu listeye eklemeyin.
2. **Herhangi bir kurumda etkin üyelik:** admin panelinde kurum oluştururken atanan kişi ve "Üye ekle" ile eklenenler bu yoldan otomatik giriş izni alır.
3. **Bekleyen, süresi dolmamış davet:** kurum yöneticisi/öğretmen telefona bağlı davet gönderdiğinde o numara kabul edene kadar giriş yapabilir.

Demo akışı: (1) ilk platform yöneticisini `pnpm --filter @kopru/api platform:yonetici-ekle` ile oluşturun ve numarasını `GIRIS_IZINLI_TELEFONLAR`'a koyun; (2) admin panelinde **Kurumlar > Kurum oluştur** ile kurumu ve sahibini (telefon) açın; (3) sahip girişten sonra öğretmen ve öğrencileri **telefonlu davetle** getirir (bağlantı kanalında da telefon zorunludur; bağlantıyı yalnız o numarayla giriş yapan kişi kabul edebilir); (4) numarası listede, üyeliğinde ya da bekleyen davetinde olmayan biri `403 giris_izinli_degil` alır.

## Hedefin değişkenleri

`config/deploy.demo.yml` hedefe özel değerleri ortam değişkenlerinden okur; verilmeyen `<DEĞİŞKEN>` yer tutucu kalır ve yer tutucuyla dağıtım yapılmaz. `config/deploy.yml` (ortak) otomatik birleştirilir: imaj, roller, sağlık denetimi, kayıt defteri ve `pre-deploy` göç hook'u demoda da aynen çalışır (hook hedef adını `KAMAL_DESTINATION`'dan okuyup `.kamal/secrets.demo`'yu yükler; hedefe özel mantık yoktur).

| Değişken                                          | Zorunlu | Anlamı                                                                                                                                        |
| ------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEMO_VM_IP`                                      | evet    | Sunucu adresi (`ssh deploy@...`)                                                                                                              |
| `DEMO_ALAN_ADI`                                   | evet    | Kök alan adı: `app.<alan>`, `api.<alan>`, `admin.<alan>`, `s3.<alan>` bu makineye çözülmeli                                                   |
| `DEMO_KAMAL_AG`                                   | evet    | Kamal docker ağı alt ağı (ADR 0009), ör. `172.30.0.0/16`; `docker network create` ile aynı değer                                              |
| `DEMO_PLATFORM_IP`                                | evet    | `/platform/*` ve taklit için izinli IP/CIDR (proje sahibinin çıkış IP'si, ör. `203.0.113.7/32`). Boş/yer tutucu ise api ve motivasyon açılmaz |
| `DEMO_TLS`                                        | hayır   | `letsencrypt` (varsayılan), `yok` (TLS önde bir yük dengeleyicide), `ozel` (yalnız yerel prova)                                               |
| `DEMO_OZEL_IP`                                    | hayır   | Exporter'ların (9100, 9187) dinleyeceği adres; varsayılan `127.0.0.1` (genel arayüze açılmaz)                                                 |
| `DEMO_OTEL_URL`                                   | hayır   | OTLP toplayıcı; verilmezse telemetri kapalı                                                                                                   |
| `DEMO_S3_BOLGE`                                   | hayır   | S3 bölgesi (varsayılan `us-east-1`)                                                                                                           |
| `DEMO_YER_TUTUCU_IZINLI`                          | hayır   | `URETIM_YER_TUTUCU_IZINLI` değeri (varsayılan `earsiv,push,eposta`)                                                                           |
| `KAYIT_DEFTERI_AD_ALANI`                          | hayır   | İmaj ad alanı (varsayılan `kopru`): `<adres>/<ad alanı>/<servis>`. ghcr.io'da GitHub kullanıcı ya da organizasyon adı (küçük harf) olmalı     |
| `KAYIT_DEFTERI_ADRESI`, `KAYIT_DEFTERI_KULLANICI` | evet    | Özel kayıt defteri; parola `KAMAL_REGISTRY_PASSWORD` sırrında                                                                                 |
| `KOPRU_BUILD_REMOTE`                              | hayır   | Uzak derleyici, ör. `ssh://deploy@<DEMO_VM_IP>`: imajlar o makinede amd64 olarak derlenir (Apple Silicon'da emülasyon yerine)                 |
| `KOPRU_BUILD_ARCH`, `KOPRU_BUILD_DRIVER`          | hayır   | Varsayılan `amd64` + `docker-container`; sunucu amd64'tür (Apple Silicon'da emülasyonla derleme yavaştır, bkz. "Derleme")                     |

Sabit olarak yapılandırmaya yazılanlar: `NODE_ENV=production`, `ODEME_IYZICO=kapali`, `EPOSTA_SAGLAYICI=log`, `PUSH_SAGLAYICI=log`, `WEB_GUVENILEN_PROXY_SAYISI=1` (`DEMO_TLS=yok` ise 2), `TRUST_PROXY=<DEMO_KAMAL_AG>`, `CORS_ORIGINS=https://app.<alan>`, `WEB_CSP_EK_KAYNAKLAR=https://s3.<alan>`.

Sırlar `.kamal/secrets.demo` dosyasındadır ([örnek](../../.kamal/secrets.example) "Yalnız DEMO" bölümü). Staging ile aynı sır adlarını kullanır ama **kendi parolalarınızla** (staging'le paylaşılmaz). Kamal, hedef dosyasındaki `env.secret` dizisini `deploy.yml`'dekiyle birleştirmez, **değiştirir**; bu yüzden `deploy.demo.yml` api'nin sır listesini tekrarlar ve iki demo sırrını ekler. `deploy.yml`'deki `gizli` listesi değişirse `deploy.demo.yml` de güncellenmelidir. `deploy.demo.yml`, `deploy.staging.yml`'nin açık yorumlu kopyasıdır (Kamal hedef dosyaları arasında ortak ERB dahil etme sunmaz); accessory/exporter/proxy mantığı değişirse ikisi birlikte güncellenir.

## Makine boyutu

**Öneri: 4 vCPU, 8 GB RAM, 100 GB NVMe**, Türkiye'de bir sağlayıcıda ([saglayici-karsilastirma.md](saglayici-karsilastirma.md): staging için DT Cloud c.Large + 100 GB, yaklaşık 22 USD/ay KDV hariç; satıştan teyit edilecek maddeler orada). Gerekçe, o belgedeki tahmin ve yerel prova ölçümüyle:

- 8 Node süreci (4 servis × web+worker, 100-250 MB), 2 Next.js (200-350 MB), PostgreSQL 17 (0,5-1 GB), NATS, RustFS, kamal-proxy, iki exporter ve işletim sistemi: **yaklaşık 4-5 GB**. 8 GB'ta kapalı bir grubun (birkaç on eşzamanlı kullanıcı) yükü için pay kalır; CPU değil bellek ve disk G/Ç belirleyicidir.
- **2 GB swap açın** (anlık bellek sıçramalarında OOM yerine yavaşlama): `fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` ve `/etc/fstab`'a ekleyin.
- İmajlar sunucuda **derlenmez**; Kamal'ı çalıştıran makinede derlenip kayıt defterine itilir, sunucu yalnız çeker. Derleme belleği sunucu boyutunu etkilemez.
- Disk: veritabanı küçük kalır; imaj katmanları (her servis için son 5 sürüm tutulur, `retain_containers`), günlükler ve yerel yedekler (14 gün × yaklaşık birkaç yüz MB) için 100 GB rahattır. `docker image prune` ve yedek saklama süresi disk dolmasını önler.
- 4 GB RAM **yetmez** (ölçülen toplam 4-5 GB, swap'e düşer); 16 GB demo için gereksizdir. Gerçek kullanımda `docker stats` ve `free -m` ile bakın; eşzamanlı kullanıcı onlarca değil yüzlerce olursa 16 GB'a çıkın (dikey ölçek, sağlayıcıda yeniden boyutlandırma).

### Tek makinenin riskleri

- **Kesinti:** makine, Docker ya da sağlayıcı kesintisi her şeyi durdurur (uygulama dağıtımı sıfır kesintilidir, makine değildir). Kabul edilmiştir; grup bilgilendirilir.
- **Veri kaybı:** replika, WAL arşivi ve PITR yoktur. En kötü durumda son yedekten sonraki (en çok bir gün) veri gider. Disk kaybında yerel `pg_dump` da gider: **sağlayıcı snapshot'ı ve makine dışı kopya şarttır** (aşağıda).
- **Bakım:** accessory'ler (PostgreSQL, NATS, S3) dağıtımla güncellenmez; sürüm yükseltmesi kısa kesintiyle planlı yapılır (`kamal accessory reboot`).
- **Güvenlik yüzeyi:** admin alanı aynı 443'tedir ve kamal-proxy IP filtresi sunmaz; yönetim yalnız api'deki `PLATFORM_IP_IZINLI` + oturum + izin listesiyle korunur. Genel açılıştan önce admin önüne ağ düzeyinde kısıt (yük dengeleyici/WAF) konur.

## İlk kurulum

Komutlar Kamal'ı çalıştıran makinededir (proje sahibinin Mac'i ya da CI). Kamal 2.12: `docker run --rm ... ghcr.io/basecamp/kamal:v2.12.0` ya da `gem install kamal`. Dağıtım **temiz ve işlenmiş** git ağacı ister (sürüm = commit sha).

### 0. Mac'ten dağıtım: Kamal sarmalayıcısı ve uzak derleme

Kamal Mac'e kurulmadan resmi imajdan çalıştırılabilir: `infra/scripts/kamal-docker.sh` (aşağıdaki `kamal` komutlarının yerine; `dagit.sh` için `KAMAL=infra/scripts/kamal-docker.sh`). Sarmalayıcı makinenin ssh-agent'ını ve `~/.ssh/known_hosts`'u konteynere verir, `KOPRU_*`, `DEMO_*`, `KAYIT_DEFTERI_*` değişkenlerini aktarır. Kayıt defteri parolasını ortamdan ya da macOS anahtar zincirinden (`kopru-kayit-defteri`) okur; `.kamal/secrets-common` içinde `KAMAL_REGISTRY_PASSWORD=$KAMAL_REGISTRY_PASSWORD` yazılır.

```sh
ssh-add --apple-use-keychain ~/.ssh/<anahtar>                       # parolalı anahtar: bir kez
security add-generic-password -a "$USER" -s kopru-kayit-defteri -w  # kayıt defteri belirteci (sorar)
export KOPRU_BUILD_REMOTE=ssh://deploy@$DEMO_VM_IP                  # imajları sunucuda derle
```

Uzak derlemede imajlar sunucuda derlenip kayıt defterine itilir. Derleme sunucu belleğini kullanır (Next.js derlemesi birkaç GB); ilk kurulumda servisler henüz çalışmadığı için sorun değildir, sonraki güncellemelerde yoğun saatlerden kaçının.

### 1. Sunucu hazırlığı

1. Ubuntu LTS (24.04) ya da Debian 12/13 (Kamal yalnız SSH ve Docker Engine ister; `yedek.sh` bash, docker ve coreutils kullanır), TR bölgesi, genel IPv4. `deploy` kullanıcısı (`docker` grubunda), yalnız SSH anahtarı; parola girişi kapalı.
2. Güvenlik duvarı (sağlayıcı güvenlik grubu ya da `ufw`): **80 ve 443 internetten açık** (Let's Encrypt 80'den doğrular), **22 yalnız yönetim IP'nizden**, başka her şey kapalı. Exporter portları (9100, 9187) `127.0.0.1`'e bağlıdır, dışarı açılmaz. Google Cloud'da: VM'de `http-server` ve `https-server` ağ etiketleri (80/443), varsayılan `default-allow-ssh` kuralının kaynak aralığı `0.0.0.0/0` yerine yönetim IP'niz (`/32`). Ev bağlantısının IP'si değişirse hem bu kural hem `DEMO_PLATFORM_IP` güncellenir.
3. Docker Engine (elle kurduysanız `deploy`'u `docker` grubuna ekleyin; ya da ilk `kamal` komutu root/sudo ile kurar).
4. Swap (yukarıda), saat (`timedatectl set-timezone Europe/Istanbul` isteğe bağlı; veriler UTC).
5. Exporter textfile dizini, yedek dizini ve betik:

   ```sh
   sudo mkdir -p /var/lib/node_exporter/textfile_collector /var/backups/kopru /opt/kopru
   sudo chown deploy: /var/lib/node_exporter/textfile_collector /var/backups/kopru /opt/kopru
   scp config/demo/yedek.sh deploy@$DEMO_VM_IP:/opt/kopru/yedek.sh
   ```

### 2. DNS

Dört A kaydı, hepsi `DEMO_VM_IP`'ye: `app.<alan>`, `api.<alan>`, `admin.<alan>`, `s3.<alan>`. Let's Encrypt, ilk dağıtımdan önce kayıtların yayılmış olmasını ister (`dig +short app.<alan>`).

Alan adı yoksa `<IP-tireli>.sslip.io` (ör. `34-154-59-199.sslip.io`) DNS kaydı gerektirmez. Ama `sslip.io` Public Suffix List'te olmadığı için Let's Encrypt'in alan başına haftalık sertifika sınırını tüm kullanıcıları paylaşır; sertifika alınamayabilir. kamal-proxy sertifikayı ilk HTTPS isteğinde ister (dağıtım buna bağlı değildir); alınamazsa gerçek bir alan adına geçip `DEMO_ALAN_ADI`'yı değiştirerek tüm servisleri ve `s3` accessory'sini yeniden dağıtın.

### 3. Ortam, ağ ve sırlar

```sh
export DEMO_VM_IP=... DEMO_ALAN_ADI=... DEMO_KAMAL_AG=172.30.0.0/16 DEMO_PLATFORM_IP=.../32 \
       KAYIT_DEFTERI_ADRESI=... KAYIT_DEFTERI_KULLANICI=...
ssh deploy@$DEMO_VM_IP docker network create --subnet 172.30.0.0/16 kamal        # bir kez, ağ alt ağı DEMO_KAMAL_AG ile aynı
cp .kamal/secrets.example .kamal/secrets-common     # KAMAL_REGISTRY_PASSWORD
cp .kamal/secrets.example .kamal/secrets.demo       # sir-oku yer tutucularını sır yöneticinizin komutuyla değiştirin
```

`.kamal/secrets.demo` içinde: tüm `VERI_*` ve `<SERVIS>_*` sırları (parolalar rastgele ve **kesme işareti, ters bölü, `&` içermeyen**; `*_DATABASE_*_URL` içindeki parolalar `VERI_DB_PAROLA_*` ile aynı, adres `@postgres:5432`), `API_BETTER_AUTH_SECRET` (en az 32 karakter), `API_KAYNAK_PAROLA_ANAHTARI` (32 bayt base64), `VERI_S3_ANAHTAR/GIZLI` ile aynı değerli `MEDYA_S3_ACCESS_KEY_ID/SECRET_ACCESS_KEY`, **`API_GIRIS_IZINLI_TELEFONLAR`** (proje sahibinin numarası, E.164, ör. `+905...`; birden çoksa virgülle) ve **`API_DEMO_GIRIS_KODU`** (6 hane, tahmin edilmesi zor; `000000`/`123456` reddedilir). Kullanılmayan sırlar (`API_SMTP_USER/PASS`, `API_IYZICO_*`, `API_REVENUECAT_WEBHOOK_SIRRI`, `BILDIRIM_EXPO_ERISIM_BELIRTECI`) **boş** tanımlanır; Kamal sır adının dosyada bulunmasını ister.

Önce doğrulama (sunucuya dokunmaz):

```sh
for s in api motivasyon bildirim medya web admin; do KOPRU_SERVIS=$s kamal config -d demo --version deneme >/dev/null && echo "$s tamam"; done
```

### 4. Proxy, accessory'ler, servisler (sıra önemlidir)

`kamal setup` kullanılmaz: accessory'leri proxy'den önce açmaya çalışır ve `s3` (proxy'li) `No such container: kamal-proxy` ile düşer.

```sh
export KOPRU_SERVIS=api
kamal proxy boot -d demo                                  # accessory'lerden ve dağıtımdan ÖNCE
kamal accessory boot postgres -d demo && kamal accessory boot nats -d demo
kamal deploy -d demo                                      # api: göç + /ready kapısı
kamal accessory boot s3 -d demo                           # medya'dan ÖNCE (medya açılışta kovayı kurar)
infra/scripts/dagit.sh demo motivasyon bildirim medya web admin
```

Sıra kuralı: olay üreticisi/şema sahibi önce (`api`), tüketiciler sonra. Bir servisin göçü ya da `/ready` kapısı başarısız olursa `dagit.sh` durur, eski sürüm çalışmaya devam eder.

- **TLS ve yol önekli servisler:** motivasyon, bildirim ve medya `api.<alan>`'ı yol önekiyle paylaşır. kamal-proxy TLS ayarını yalnız kök yoldaki servisten (api) kabul eder; önekli servisler `ssl: false` ile kaydolur ve sertifikayı api'den alır (yapılandırmada otomatik). Bu yüzden **önce api** dağıtılır.
- **Exporter'lar** (`node_exporter`, `postgres_exporter`) yalnız `127.0.0.1`'de yayınlar ve bir toplayıcı (Prometheus/Grafana) çekerse işe yarar. Demoda toplayıcı yoksa **açılmaz**; toplayıcı kurulunca: `kamal accessory boot node_exporter -d demo && kamal accessory boot postgres_exporter -d demo`.
- **Derleyici konteyneri:** uzak derlemeden sonra sunucuda `buildx_buildkit_*` konteyneri çalışır kalır (önbellek hacmi korunur). Boşta bellek tutmasın diye durdurulabilir (`docker stop buildx_buildkit_...`); sonraki derlemede kendiliğinden başlar.

### 5. S3 kovası ve CORS

Elle adım yoktur: demo ve staging'de `S3_KOVA_YAPILANDIR=true` ile **medya açılışta** `medya-ozel` kovasını ve CORS kuralını (yalnız `https://app.<alan>`, `GET, PUT, HEAD`) idempotent kurar; günlükte `kova ve CORS hazır`. Doğrulama (RustFS 1.0.7 ile denendi, 16 Aralık 2026):

```sh
curl -si -X OPTIONS https://s3.<alan>/medya-ozel/x -H "Origin: https://app.<alan>" -H "Access-Control-Request-Method: PUT" | grep -i access-control-allow-origin   # app adresi
curl -si -X OPTIONS https://s3.<alan>/medya-ozel/x -H "Origin: https://baska.example" -H "Access-Control-Request-Method: PUT" | head -1                     # 403
```

### 6. Yedek ve snapshot

Demo'da **pgBackRest yoktur** (staging'deki gibi `postgres:17` imajında kurulu değil; WAL arşivi gerekmez). Yerine:

1. **Günlük mantıksal yedek** `config/demo/yedek.sh` (sunucuda `/opt/kopru/yedek.sh`): `pg_dumpall --globals-only` + her veritabanı için `pg_dump -Fc`, `kopru_s3data` hacminin `tar.gz`'ı (medya dosyaları; kapatmak için `YEDEK_S3=hayir`), 14 gün saklama, `pg_restore --list` ile okunabilirlik denetimi, textfile metriği `kopru_demo_pgdump_son_basarili_zaman`. `deploy` kullanıcısının crontab'ına:

   ```cron
   30 3 * * *  YEDEK_UZAK_KOMUT='...' /opt/kopru/yedek.sh >>/var/log/kopru-yedek.log 2>&1
   ```

   `YEDEK_UZAK_KOMUT`, yedekten sonra **makine dışına** kopya alır (ör. `rclone copy "$YEDEK_GUN_DIZINI" uzak:kopru-demo/$(basename "$YEDEK_GUN_DIZINI")` ile başka bir sağlayıcıdaki S3'e; Türkiye'de kalacak şekilde). Yerel yedek tek başına makine kaybına karşı koruma değildir. Betik yerelde (geliştirme PostgreSQL'ine karşı) denendi.

2. **Sağlayıcı snapshot'ı:** disk snapshot'ı haftalık (ya da yedekten hemen sonra günlük) alın; saklama süresi ve uygulama tutarlılığı satıştan teyit edilmelidir (karşılaştırma belgesi, "Satıştan sorulacaklar" 4). Snapshot çalışan veritabanında çökme-tutarlıdır; mantıksal yedek asıl kurtarma kaynağıdır.

3. **Geri yükleme:** boş bir PostgreSQL'e rol ve veritabanları oluşturulur (`config/staging/postgres-roller.sh` ilk açılışta bunu yapar), sonra `pg_restore -d <db> --no-owner --exit-on-error <db>.dump` (mantığı `infra/scripts/geri-yukleme-tatbikati.sh`'tadır: aynı komutlar). **İlk haftada bir geri yükleme denemesi yapın** (yeni bir konteynere `pg_restore`, satır sayısı karşılaştırması); yedek denenmemişse yoktur.

**Alarmlar:** `infra/gozlem/alarmlar/alarmlar.yaml`'daki pgBackRest'e bağlı kurallar demoya **yüklenmez**: `KopruYedekYasli` ve `KopruYedekMetrigiYok` (`kopru_pgbackrest_son_basarili_yedek_zaman` metriğini arar; demoda yok, sürekli ateşler), `KopruWalArsivHatasi` (WAL arşivi yok). Gerisi (disk, sunucu/exporter metriği yok, 5xx, gecikme, outbox, iş hataları) geçerlidir. Demo için yedek yaşı kuralı toplayıcıya şu biçimde elle eklenir (repoya eklenmedi; toplayıcı yoksa yedek günlüğünü ve `ls /var/backups/kopru` çıktısını haftalık kontrol edin):

```yaml
- alert: KopruDemoYedekYasli
  expr: (time() - max by (instance) (kopru_demo_pgdump_son_basarili_zaman)) > 26 * 3600
  labels: { severity: kritik }
```

Demoda Grafana/Alertmanager zorunlu değildir; en azından dış bir erişilebilirlik denetimi (`https://api.<alan>/ready`) ve disk doluluğu için sağlayıcı alarmı kurun.

### 7. Doğrulama

```sh
curl -fsS https://api.<alan>/ready
curl -fsS https://api.<alan>/health            # yer_tutucu_saglayicilar: ["earsiv","eposta","push"] (ya da izin verdiğiniz küme)
curl -fsSI https://app.<alan>/api/saglik
curl -fsSI https://admin.<alan>/api/saglik
KOPRU_SERVIS=api kamal app details -d demo
```

`/health` yer tutucu listesinde **`sms` olmamalıdır** (demo sağlayıcısı yer tutucu sayılmaz). Açılış günlüğünde `ÜRETİMDE YER TUTUCU SAĞLAYICI AKTİF` uyarıları yalnız izin verdiğiniz sağlayıcılar için görünür.

### 8. İlk giriş ve kullanıcı ekleme

1. `https://app.<alan>` adresinde **proje sahibinin numarasını** (`API_GIRIS_IZINLI_TELEFONLAR` tohumundaki) girin; SMS gelmez, kod olarak sırdaki **demo kodunu** (`API_DEMO_GIRIS_KODU`) yazın. Tohum numaralar izin listesinin başlangıç içeriğidir (nasıl yazıldığı api işinin konusudur).
2. Diğer katılımcılar **tek tek izin listesine eklenmez**. Kurumlar admin panelinden (`https://admin.<alan>`; erişim `DEMO_PLATFORM_IP` ve yönetici oturumuyla sınırlıdır) **Kurum oluştur** ile açılır (sahip/yönetici numarası otomatik giriş izni alır); öğretmen ve öğrenciler kurumun sahibi/yöneticisinin gönderdiği **telefonlu davetle** gelir (bkz. "Giriş ayarları"). Platform listesi yalnız istisnalar (platform ekibi) içindir.
3. Demo kodunu paylaştığınız herkes kodu bilir: kodu yalnız giriş izni olan kişilere, kapalı kanaldan iletin; sızarsa `API_DEMO_GIRIS_KODU`'nu değiştirip yalnız `api`'yi yeniden dağıtın (aşağıda).

### 9. Müfredat kataloğunu yükleme (taslak)

Yeni kurulumda müfredat boştur. Katalog dosyaları (`services/api/mufredat/`: `lgs`, `tyt`, `ayt`, `ydt`, `okul`) imajdadır; yükleme **taslak** sürüm açar, yayınlamaz:

```sh
KOPRU_SERVIS=api kamal app exec --reuse -d demo "node dist/mufredat-yukle-cli.js hepsi --kuru"   # yazmadan: eklenecek sayılar
KOPRU_SERVIS=api kamal app exec --reuse -d demo "node dist/mufredat-yukle-cli.js hepsi"          # taslakları açar
```

- `hepsi` beş kataloğun tamamını kapsar: LGS (8. sınıf), TYT, AYT, **YDT** (İngilizce) ve **okul** (MEB Maarif programları, 5-12. sınıf). Tek katalog için `lgs|tyt|ayt|ydt|okul` yazılır. Komut idempotenttir: ikinci çalıştırma "değişiklik yok" der ve taslak açmaz.
- Komut api'nin `API_DATABASE_SISTEM_URL` bağlantısını (`api_sistem`) kullanır; api konteynerinde zaten tanımlıdır.
- Taslakları yayınlamak proje sahibinin kararıdır: `https://admin.<alan>` > **Müfredat editörü** > katalog > **Fark** > **Yayınla**. Yayından önce branş öğretmeni kontrolü gerekir (içerik MEB/ÖSYM kaynaklarından derlenmiştir, öğretmen onayı yoktur). Yayınlanmadıkça kurumlar müfredat ağacını boş görür.
- Güncel ekranlar: [beş katalog taslak](ekranlar/mufredat-kataloglar-5-katalog.png), [okul](ekranlar/mufredat-okul-taslak.png), [YDT](ekranlar/mufredat-ydt-taslak.png).

## Güncelleme ve geri alma

```sh
git switch main && git pull                                   # temiz, işlenmiş ağaç
infra/scripts/dagit.sh demo                                   # hepsi (api -> motivasyon -> bildirim -> medya -> web -> admin)
infra/scripts/dagit.sh demo api web                           # yalnız belirtilenler
KOPRU_SERVIS=api kamal deploy -d demo                         # tek servis
KOPRU_SERVIS=api kamal rollback <git_sha> -d demo             # son 5 sürüm konteyneri tutulur
KOPRU_SERVIS=api kamal app logs -f -d demo
KOPRU_SERVIS=api kamal app details -d demo
```

- Uygulama dağıtımı sıfır kesintilidir (`/ready` kapısı). Göç `pre-deploy` hook'unda owner rolüyle çalışır; geri alma **göçü geri almaz** (genişlet-daralt kuralı, `dagitim.md`).
- Sır değiştirme (ör. demo kodu): `.kamal/secrets.demo`'yu güncelleyip yalnız ilgili servisi yeniden dağıtın (`KOPRU_SERVIS=api kamal deploy -d demo`; aynı sürüm için `kamal redeploy` ya da `kamal app boot` da kullanılabilir). Accessory sırrı (PostgreSQL parolaları) değişirse veritabanında `ALTER ROLE` da gerekir.
- Accessory'ler dağıtımla güncellenmez: `KOPRU_SERVIS=api kamal accessory reboot <ad> -d demo` (kısa kesinti; hacimler korunur).
- **Derleme:** varsayılan `amd64`. Apple Silicon Mac'ten ilk derleme emülasyonla çok yavaştır (yerel provada ~30-40 dk); amd64 bir CI/makine ya da `docker buildx` uzak amd64 oluşturucusu kullanın.

## Demo'dan gerçek production'a geçiş

Demo kapalı grubun dışına açılmadan, ücret alınmadan ya da gerçek öğrenci/hoca verisi tutulmadan önce şunlar değişir (ayrıntı: [production-kontrol-listesi.md](production-kontrol-listesi.md)):

| Konu              | Demo                                             | Production                                                                                                                                    |
| ----------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Giriş / SMS       | İzin listesi zorunlu, sabit kod, SMS yok         | `GIRIS_IZIN_LISTESI` ve `DEMO_GIRIS_KODU` **kaldırılır**, `SMS_SAGLAYICI` gerçek (Netgsm); kod tarafında demo sağlayıcı üretimde reddedilmeli |
| Topoloji          | Tek VM, veri katmanı accessory                   | En az 2 uygulama VM'i + ayrı veri VM'leri, yük dengeleyicide TLS (`deploy.production.yml`, ADR 0005)                                          |
| Yedek             | Günlük `pg_dump` + snapshot                      | pgBackRest (WAL arşivi, PITR), `KopruYedekYasli` alarmları yüklenir, geri yükleme tatbikatı gerçek depoda                                     |
| Yer tutucular     | `URETIM_YER_TUTUCU_IZINLI=earsiv,push,eposta`    | **Değişken verilmez**; e-Arşiv entegratörü, e-posta (SMTP), push (EAS) gerçek                                                                 |
| Ödeme             | `ODEME_IYZICO=kapali`                            | `gercek` + `IYZICO_BASE_URL=https://api.iyzipay.com`, iyzico/RevenueCat hesapları                                                             |
| Admin erişimi     | Aynı 443, yalnız `PLATFORM_IP_IZINLI` + oturum   | Yük dengeleyicide kaynak IP kısıtı                                                                                                            |
| Hukuk ve güvenlik | **Bilinçli ertelendi** (kapalı grup)             | KVKK metinleri yayında, silme kararları verilmiş, VERBİS, dış pentest tamam: **genel açılış ön koşulu**                                       |
| Mobil             | Yok                                              | Mağaza hesapları, derleme, universal link, push                                                                                               |
| Veri              | Demo verisi; **gerçek kişisel veri girilmemeli** | Production veritabanına demo verisi taşınmaz; temiz başlanır (ya da KVKK'ya uygun taşıma planı)                                               |

Geçiş adımları: yeni sunucuları kurun, `deploy.production.yml`'yi doldurun, verileri `pg_dump`/`pg_restore` ile taşımanız gerekiyorsa önce hukuk onayını alın, DNS'i `TTL` düşürüp çevirin, demo makinesini kapatıp snapshot'ını saklama süresince tutun, `DEMO_*` sırlarını imha edin.
