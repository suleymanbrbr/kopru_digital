# 0012. Kapalı kayıt: kurumu platform açar, giriş izni üç kaynaktan, davet telefona bağlı

## Durum

Kabul edildi (2026-12-16). [0003](0003-kiraci-izolasyonu-rls.md) (kiracı izolasyonu), [0004](0004-kimlik-dogrulama-ve-yetkilendirme.md) (kimlik, giriş izin listesi) ile ilişkilidir.

## Bağlam

Web demosu kapalı bir grupla başlıyor ([web-demo kararı](../isletim/demo-kurulumu.md)). 0004'teki giriş izin listesi bunu yalnızca "herkesi tek tek listeye ekle" biçiminde çözüyordu: her öğretmen ve öğrenci platform yöneticisinin listesine elle girilmeliydi, ayrıca herhangi bir giriş yapan kişi `POST /v1/hesap/kurumlar` ile kendi kurumunu açabiliyordu ve davet bağlantısı (tek kullanımlık olmayan, telefonsuz) ele geçirilirse her kişiye üyelik verebiliyordu.

Proje sahibinin kararı: kayıt kapalı olacak. Kurumu platform ekibi açar; kurumun içindeki herkes kurumun kendi yöneticisinin gönderdiği davetle gelir; davet yalnız davet edilen telefona aittir.

## Karar

1. **Kurumu platform açar.** Admin panelinde (platform `yonetici` rolü, 2FA ve IP kısıtıyla diğer yazma uçlarıyla aynı kapı) `POST /platform/kurumlar` ile kurum oluşturulur: ad, tür (bireysel/ekip/kurum), atanacak kişinin telefonu, rol (`sahip` varsayılan, `yonetici`) ve isteğe bağlı görünen ad. Kullanıcı yoksa `platform-yonetici-ekle-cli` ile aynı biçimde oluşturulur (telefon doğrulanmış, KVKK onayı ilk girişte istenir). Kurum, onboarding ile aynı çekirdekle (`kurumuKur`) kurulur: Merkez şube, kademeler, 14 günlük deneme, kurucu rolleri ve olaylar. Denetim satırı `platform.kurum_olustur` yazılır (telefon yok).
2. **Kendi kurumunu açma ortam ayarıyla kapanır.** `KURUM_ACMA=platform|herkes`; varsayılan `NODE_ENV=production` iken `platform`, aksi halde `herkes` (geliştirme ve testler değişmez). Kapalıyken `POST /v1/hesap/kurumlar` `403 kurum_acma_kapali` döner. `GET /v1/hesap/ben` `kurum_acma_acik` döner; web "Kurumunu kur" bağlantısını gizler ve üyeliği olmayan kullanıcıya "Henüz bir kuruma eklenmedin; kurumunun yöneticisinden davet iste" der. `deploy.demo.yml`, `deploy.staging.yml` ve `deploy.production.yml` değeri açıkça `platform` yazar.
3. **Giriş izni üç kaynaktan** (`GIRIS_IZIN_LISTESI=zorunlu` iken, OTP gönderme ve doğrulamada aynı kontrol): (a) platform izin listesi (ortam tohumu ∪ `hesap.giris_izinleri`; artık yalnız istisnalar); (b) herhangi bir kurumda **etkin üyelik**; (c) o telefon için **bekleyen, süresi dolmamış, kullanılmamış davet**. Yeni bir RLS aşması eklenmez: (a) zaten `api_app`'in okuyabildiği platform tablosudur; (b) telefondan kullanıcıyı bulup `withUser` ile kullanıcının kendi üyeliklerini okur; (c) tek dar `SECURITY DEFINER` boolean fonksiyonu (`hesap.telefona_bekleyen_davet_var_mi(text)`, migration 0029) ile yapılır, `hesap.davet_coz` ile aynı kalıp. Log ve olaylara telefon konmaz. Telefonsuz üyelik/davet bu kaynaklardan hiçbirini sağlamaz (eşleşecek numara yok).
4. **Davet telefona bağlıdır.** Bağlantı, SMS ve e-posta dahil her kanalda telefon zorunludur (tekil ve toplu; telefonsuz satır `gecersiz_telefon`). Bağlantı davetleri tek kullanımlıktır (`max_kullanim=1`). Çok kişilik bağlantı yerine sınıf kodu kullanılır (değişmedi).
5. **Davet yalnız aynı telefonla kabul edilir.** `POST /davetler/kabul`, kabul eden kullanıcının doğrulanmış telefonunu davetin `hedef_telefon_e164`'üyle karşılaştırır; uyuşmazsa `403 davet_hedef_uyusmuyor` (mesajda telefon yok; 2026-12-17 notuna bak). **Telefonsuz eski davetler kapanır** (fail-closed): hedef telefonu olmayan bekleyen davet kabul edilemez ve giriş izni vermez; yönetici yeniden telefonlu davet gönderir. Daveti kabul edemeyen kullanıcı, davetin gönderildiği numarayla giriş yapmalıdır.
6. **Sınıf koduyla katılım değişmez.** Kod giriş gerektirir ve giriş zaten (1-3) ile kapalıdır; yani kodu yalnız giriş yapabilen kullanıcılar kullanır.
7. **Platformdan rol seçimi ve sahipsiz kurum.** Kurum oluştururken atanan kişinin rolü `sahip` (varsayılan; abonelik dahil her şey) ya da `yonetici` olabilir; **bireysel kurumda yalnız `sahip`**. Platform kurum içi **üye yönetimi** de yapar: telefonla üye ekleme (sahip/yonetici/ogretmen/ogrenci; kullanıcı yoksa oluşturulur; plan sınırı uygulanmaz), rol değiştirme (yalnız sahip/yonetici/ogretmen arasında; öğrenci/veli/ayrılmış üyelik ve etkin ataması olan öğretmen rolü değişmez: `409 rol_degistirilemez`), pasifleştirme (`askida`) ve çıkarma (`ayrildi`). Üyelik silinmez, mevcut durum modeli kullanılır; hepsi platform denetimine yazılır (`platform.uyelik_ekle`, `.uyelik_rol_degistir`, `.uyelik_durum_degistir`, `.kurum_guncelle`) ve platform `yonetici` rolü + 2FA ister.
   - **Son yönetici koruması:** her zaman en az bir etkin `sahip` **ya da** `yonetici` kalmalıdır. DB değişmezi (`hesap.son_sahip_korumasi`, migration 0030) "en az bir etkin sahip"ten bu kurala gevşetildi; uygulama da `409 son_yonetici_engeli` ile açık hata verir.
   - **Sahipsiz (yalnız yöneticili) kurum** kasıtlı olarak mümkündür. Abonelik/ödeme işleri sahibe aittir; sahipsiz kurumda bunları platform ekibi mevcut `/platform/kurumlar/:id/abonelik/*` uçlarıyla (kurumsal aktivasyon vb.) yürütür, sonradan üye yönetiminden bir sahip eklenebilir. KVKK "kurum sahibi hesap silemez" engeli uygulama düzeyinde değişmeden kalır (muhafazakâr).
8. **Taklit** (platform yöneticisinin kullanıcı gözüyle görmesi) değişmedi; yeni kurumlarda da çalışır.

## Alternatifler

- **Herkesi platform izin listesine ekle (0004'ün mevcut hali).** Reddedildi: ölçeklenmez, listeyi yönetici elle şişirir, kullanıcı kişisel verisi (telefon) tek bir listede birikir ve kurum yöneticisi kendi kullanıcısını getiremez.
- **Yalnız davetle giriş izni, üyelik kaynağı olmadan.** Reddedildi: davet kabul edildikten sonra numara bekleyen davet kaybolur ve kullanıcı bir sonraki girişte dışarıda kalır; etkin üyelik kaynağı gerekli.
- **Kendi kayıt + platform onayı (bekleme kuyruğu).** Reddedildi: Faz 1 için fazladan akış ve durum; kapalı grupta kurumu elle açmak yeterli, ürün sahibi istemedi.
- **Çok kullanımlı telefonsuz bağlantı davetini korumak.** Reddedildi: bağlantı sızarsa (ekran görüntüsü, mesaj iletme) herkes üye olur. Toplu katılım için sınıf kodu zaten var.
- **Davet hedef telefonunu kabulde doğrulamak yerine bağlantıyı yalnız SMS ile göndermek.** Reddedildi: demoda SMS yok ve bağlantı kanalı paylaşılabilir; telefon bağı kanaldan bağımsız güvenlik sağlar.
- **Son sahip kuralını koruyup sahipsiz kuruma izin vermemek.** Reddedildi: ürün sahibi platformun yöneticiyle kurum açabilmesini istedi; sahip sonradan eklenebilir.

## Sonuçlar

- Kayıt kapalıdır; platform ekibi kurumları açar ve üyeleri yönetir, kurum yöneticileri telefona bağlı davetlerle ekibini getirir. İzin listesi bir istisna aracı olur.
- Giriş izni kararı birkaç sorgu daha yapar (kullanıcı arama + üyelikler, davet fonksiyonu). Yalnız `zorunlu` modda ve yalnız izin listesinde bulunmayan numaralar için çalışır; OTP hız sınırları değişmez. `giris_izinli_degil` yanıtı "bu telefonun daveti var mı" bilgisini yeni bir yoldan sızdırmaz (aynı 403).
- Yeni hata kodları: `kurum_acma_kapali`, `davet_hedef_uyusmuyor` (ilk adı `davet_telefon_uyusmuyor`), `son_yonetici_engeli`, `rol_degistirilemez`. Yeni ortam değişkeni: `KURUM_ACMA`. Yeni migration'lar: 0029 (davet indeksi ve fonksiyon), 0030 (son yönetici değişmezi).
- Mevcut telefonsuz bekleyen davetler artık kabul edilemez; yöneticilerin yeniden göndermesi gerekir (demo öncesi bilinen sınır). Mobilde davet **gönderme** ekranı yoktur; kabul akışı aynı hata koduyla anlaşılır mesaj verir.
- Üretimde `KURUM_ACMA=herkes` açıkça verilirse kayıt açılır; deploy yapılandırmaları bunu `platform` olarak sabitler.

## Değişiklik notu (2026-12-17): davet hedefi telefon ya da e-posta

E-posta kodu girişi eklenince (ADR 0004, aynı tarihli not) davet hedefi genişler: **davet bir telefona ya da bir e-postaya (en az biri) bağlıdır.** Bağlantı, SMS ve e-posta kanalının hepsi için geçerlidir; `sms` kanalı telefon, `eposta` kanalı e-posta ister, `baglanti` ikisinden en az birini (tekil ve toplu; toplu satır "Ad, telefon ya da e-posta").

- **Kabul.** `POST /davetler/kabul`, kabul eden kullanıcının **doğrulanmış** telefonunu davetin `hedef_telefon_e164`'üyle **ya da** doğrulanmış e-postasını `hedef_eposta` ile (büyük/küçük harf duyarsız) karşılaştırır; ikisi de uyuşmuyorsa `403 davet_hedef_uyusmuyor` (eski adı `davet_telefon_uyusmuyor`; istemciler ve sözleşme birlikte güncellendi). Davette hem telefon hem e-posta varsa ikisinden biri yeter. Doğrulanmamış e-posta eşleşme sayılmaz.
- **Giriş izni.** Bekleyen e-posta daveti, o adrese e-posta koduyla giriş izni verir (`hesap.epostaya_bekleyen_davet_var_mi`, migration 0034); telefon daveti yalnız telefona verir (çapraz izin yoktur).
- **Gönderim.** `eposta_acik` (`EPOSTA_SAGLAYICI=smtp`) iken e-posta kanalı davet bağlantısını gerçekten postalar; `log` sağlayıcıda `gonderim: "yok"` döner ve bağlantı yanıtta gösterilir. `GET /davetler/onizle` `hedef_ad`'ı e-posta eşleşen kullanıcıya da doldurur.
- **Platform.** `POST /platform/kurumlar` ve `POST /platform/kurumlar/{id}/uyelikler` telefon *ya da* e-posta alır (yalnız biri). Ayrıntı ve atanmış adres güvenlik gerekçesi: ADR 0004, 2026-12-17.
