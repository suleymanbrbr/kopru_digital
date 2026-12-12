# Barındırma sağlayıcısı karşılaştırması (staging ve erken beta)

Tarih: 9 Aralık 2026. Kural (ADR 0005, CLAUDE.md): kişisel veri Türkiye'de kalır (KVKK). Bu belge web sayfalarından okunan bilgiyle yazıldı; **satıcı sayfalarında olmayan ya da okunamayan her şey "doğrulanamadı" diye işaretlidir** ve sözleşme öncesi satıştan yazılı teyit istenmelidir. Fiyatlar listedeki para biriminde verilmiştir; TL karşılığı fatura günü kuruna bağlıdır, bu belgede kur uydurulmamıştır.

## Önce bilinmesi gereken tuzak

Natro'nun "VPS Pro / VDS Pro" ürünleri **Hollanda'daki** bir veri merkezinde barındırılır; yalnız "XCloud" Türkiye'dedir ([Natro VPS sayfası](https://www.natro.com/sunucu-kiralama/vps-cloud-server), [Natro cloud sayfası](https://www.natro.com/sunucu-kiralama/cloud-server)). Fiyat listesinde ucuz görünen Natro VPS'i KVKK kuralını karşılamaz. XCloud planlarını resmî sayfadan okuyamadım (üçüncü taraf listeleme sitelerinde eski/çelişkili rakamlar var), bu yüzden Natro aşağıdaki tabloya alınmadı.

## Karşılaştırma

| Ölçüt                      | DT Cloud                                                                                                                                      | Radore (Radore Cloud Datacenter)                                                                                                             | Turkcell Bulut                                                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Konum                      | İstanbul ve Ankara bölgeleri (Compute ve nesne depolama için listeli)                                                                         | Türk şirketi; şehir/tesis sayfada yok: **doğrulanamadı**                                                                                     | Nesne depolama: Gebze ve Temelli (Türkiye). Sanal sunucu konumu sayfada yok: **doğrulanamadı**                                                                                                                |
| Ubuntu LTS VPS             | Evet (SSS'de Ubuntu geçer; sürüm listesi yok: **doğrulanamadı**)                                                                              | **Doğrulanamadı** (sayfada işletim sistemi listesi yok)                                                                                      | **Doğrulanamadı** (VMware tabanlı sanal veri merkezi; işletim sistemi listesi yok)                                                                                                                            |
| Örnek boyut (4 vCPU)       | Large: 4 vCPU, 16 GB RAM, 5 TB aktarım, 19,47 USD + disk (SSD 0,058 USD/GB; 100 GB = 5,80 USD). c.Large: 4 vCPU, 8 GB, 16,25 USD + disk       | Disk-Elite: 4 çekirdek (2,70 GHz), 8 GB DDR4, 300 GB NVMe, 29,5 USD/ay                                                                       | Gün bazlı, CPU/bellek/disk başına aylık tarife; liste fiyatı yok, teklif usulü: **doğrulanamadı**                                                                                                             |
| KDV                        | Liste "vergisiz"; satın alma ekranı vergi dahil gösterir. KDV hariç sayın                                                                     | "Fiyatlara KDV dahil değildir." (KDV hariç)                                                                                                  | **Doğrulanamadı**                                                                                                                                                                                             |
| Para birimi / TL           | USD listesi; TL fatura günü kuruyla                                                                                                           | USD listesi                                                                                                                                  | **Doğrulanamadı**                                                                                                                                                                                             |
| Anlık görüntü / yedek      | Snapshot: 0,04 USD/GB (Cloud Compute Engine bölümü)                                                                                           | "Otomatik yedekleme" kontrol panelinden; snapshot sayfada yok                                                                                | Ayrı yedek ürünleri (sunucu yedekleme, uzaktan yedekleme) var; fiyat **doğrulanamadı**                                                                                                                        |
| Özel ağ                    | VPC (kullanıcı yönetimli sanal ağlar) var                                                                                                     | Sayfada yok: **doğrulanamadı**                                                                                                               | Superonline omurgasına/VPN'e bağlanabilir; ayrıntı **doğrulanamadı**                                                                                                                                          |
| IPv4                       | **Doğrulanamadı**                                                                                                                             | **Doğrulanamadı**                                                                                                                            | **Doğrulanamadı**                                                                                                                                                                                             |
| S3 uyumlu nesne depolama   | Evet: 0,04 USD/GB, İstanbul ve Ankara, API isteği için ek ücret yok (politika sınırları var)                                                  | Sayfada yok: **doğrulanamadı**                                                                                                               | Evet (nDepo): AWS S3 API uyumlu, **yalnız path-style**, kullandıkça öde (kapasite + okuma sayısı), iki site (Gebze/Temelli) arası isteğe bağlı kopya; birim fiyat ve CORS/presigned desteği **doğrulanamadı** |
| KVKK sözleşmesi / belgeler | Sayfada KVKK ve ISO 27001 ifadesi **yok** (doğrulanamadı); BTK yetkili işletmeci, TCMB onaylı topluluk bulutu sağlayıcısı olduğunu belirtiyor | KVKK uyumlu sunucu/bulut sayfası, KVKK aydınlatma metni ve ISO 27001 + PCI-DSS beyanı var; veri işleyen sözleşmesi şablonu **doğrulanamadı** | Nesne depolama dokümanı "KVKK uyumlu" diyor; ISO 27001 ve sözleşme **doğrulanamadı**                                                                                                                          |
| Destek                     | Destek sayfası var; 7/24 beyanı **doğrulanamadı**                                                                                             | 7/24 telefon ve bilet                                                                                                                        | Kurumsal satış/hesap yöneticisi; destek saatleri **doğrulanamadı**                                                                                                                                            |

Kaynaklar: [DT Cloud fiyatlar](https://dtcloudnow.com/en/pricing/), [DT Cloud tanıtım](http://dtcloudnow.com/en/welcome/), [Radore Cloud](https://radore.com/en/cloud-server), [Turkcell nDepo dokümanı](https://docs.turkcellbulut.com/articles/ndepo/objectstorage.html), [Turkcell sanal veri merkezi](https://www.turkcell.com.tr/kurumsal/dijital-is-servisleri/bulut-servisleri/sanal-veri-merkezi).

Yalnız S3 için ek seçenek: [sunucu.com.tr nesne depolama](https://sunucu.com.tr/nesne-depolama) (Ceph, bölge `tr-ist-1`, SigV4, presigned URL var, kovalar özel; CORS belgelenmemiş; 5 GB 102 TL/ay KDV hariç ile başlayan sabit kademeler). Yedek deposu için DT Cloud ya da Turkcell S3 ile farklı bir sağlayıcıda tutmak ADR 0005'in "farklı veri merkezi" şartına da uyar. [Narbulut NOSS](https://narbulut.com/en/narbulut-object-storage-service-noss-s3/) de S3 uyumlu ve İstanbul'dadır, fiyatı sayfada yoktur.

## Erken beta için boyut (10-15 hoca, birkaç yüz öğrenci)

Tahmin, yerel provadaki ölçümle (docs/isletim/dagitim.md "Staging provası", `docker stats` çıktısı) ve ADR 0005 topolojisiyle: 8 Node süreci (api, motivasyon, bildirim, medya; her biri web + worker; 100-250 MB), 2 Next.js (200-350 MB), PostgreSQL 17 (tek küme 4 veritabanı, 0,5-1 GB), NATS, S3 depolama, kamal-proxy ve işletim sistemi. Toplam yaklaşık 4-5 GB; eşzamanlı kullanıcı sayısı birkaç on olduğundan CPU belirleyici değil, bellek ve disk G/Ç belirleyicidir.

- **Staging:** 4 vCPU, 8 GB RAM, 100 GB NVMe. Tek VM, veri katmanı aynı makinede (Kamal accessory).
- **Erken beta (production):** ADR 0005 "en az iki uygulama VM'i" der; beta yüküne göre pragmatik başlangıç: **2 uygulama VM'i (2 vCPU, 4 GB) + 1 veri VM'i (4 vCPU, 8 GB, 150 GB NVMe, PostgreSQL + NATS)** ya da bütçe sıkışırsa tek 4 vCPU / 16 GB VM ve günlük yedek (ADR'den bilinçli sapma, ADR notu gerekir). Medya/yedek depolama ayrı S3'te: ilk yıl 100-200 GB yeterlidir.
- Disk: veritabanı küçük kalır (yüzlerce öğrenci); yer yiyen medya dosyaları S3'tedir. WAL arşivi ve imaj katmanları için 100 GB rahat yeter.

Aylık maliyet örneği (DT Cloud listesi, KDV hariç, USD; KDV için ×1,20):

| Kalem                                                        | USD/ay (KDV hariç)         |
| ------------------------------------------------------------ | -------------------------- |
| Staging: c.Large (4 vCPU, 8 GB) + 100 GB SSD                 | 16,25 + 5,80 = 22,05       |
| Beta uygulama VM x2: Medium (2 vCPU, 8 GB; 1:4 oran) + 50 GB | 2 x (12,35 + 2,90) = 30,50 |
| Beta veri VM: c.Large (4 vCPU, 8 GB) + 150 GB SSD            | 16,25 + 8,70 = 24,95       |
| S3 200 GB                                                    | 8,00                       |
| Snapshot (toplam 300 GB varsayımıyla)                        | 12,00                      |
| **Toplam beta (staging hariç)**                              | **yaklaşık 75,45**         |

Radore karşılığı: Disk-Elite 29,5 USD/VM (KDV hariç); üç VM yaklaşık 88,5 USD, ayrıca S3 yok (ayrı sağlayıcı gerekir).

## Öneri

**Staging için DT Cloud** (İstanbul): tek sağlayıcıda Türkiye içi VM, VPC, snapshot ve S3 uyumlu depolama bulunan, listede şeffaf fiyatı olan tek seçenek. Ubuntu sürümü, KVKK veri işleyen sözleşmesi, ISO 27001 ve IPv4 sunulup sunulmadığı satıştan **yazılı teyit edilmeden** sözleşme imzalanmamalıdır. Radore, KVKK/ISO 27001 beyanı ve 7/24 destekle güçlüdür ama S3 ve özel ağ doğrulanamadı; yedek deposu/S3 için Turkcell nDepo ya da DT Cloud S3 ile birlikte düşünülebilir. Turkcell Bulut kurumsal teklif gerektirir ve VM tarafı açık değildir; üretim büyüyünce ikinci veri merkezi (yedek) için aday.

Staging'i DT Cloud'da denemek ucuzdur (aylık yaklaşık 22 USD) ve karar için yeterli veri üretir: teyit listesindeki maddeler staging sırasında test edilir (aşağıya bakın), production sağlayıcısı o veriyle kesinleşir.

### Satıştan sorulacaklar (sözleşme öncesi)

1. Ubuntu 24.04 LTS imajı var mı; cloud-init/anahtarla giriş; VM'in fiziksel konumu (İstanbul mı Ankara mı) ve verinin yurt dışına çıkmadığına dair yazılı taahhüt.
2. KVKK veri işleyen (işleyen sıfatıyla) sözleşmesi ve alt işleyen listesi; ISO 27001 belge numarası.
3. Genel IPv4 ücreti ve sayısı; 80/443 internetten açık, 22 yalnız yönetim IP'sinden (güvenlik grubu/güvenlik duvarı).
4. Snapshot'ın uygulama tutarlılığı (çalışan VM'de), saklama süresi ve fiyatı; farklı veri merkezine yedek.
5. S3: **CORS kuralı** (tarayıcıdan presigned PUT için `GET, PUT, HEAD`), presigned URL, path-style, kova ACL'i; Kamal staging'de kendi accessory'mizi kullanırız, ama production'da yönetilen S3 tercih edilirse bu şarttır.
6. Yük dengeleyici (TLS sonlandırma, Türkiye içinde) ve ücreti; production'da iki VM önünde gerekir (ADR 0005).
7. Destek: 7/24 mi, yanıt süresi, Türkçe nöbetçi.
8. Fiyatın KDV durumu ve TL kuru (fatura günü kuru mu, sabit mi).
