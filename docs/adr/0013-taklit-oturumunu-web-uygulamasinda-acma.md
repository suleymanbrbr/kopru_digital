# 0013. Taklit oturumunu web uygulamasında açma: tek kullanımlık aktarım kodu, ayrı çerez, salt okunur

## Durum

Kabul edildi (2026-12-17). [0004](0004-kimlik-dogrulama-ve-yetkilendirme.md) "Platform yöneticisi ve taklit" bölümünü uygular ve tamamlar.

## Bağlam

0004 destek amaçlı taklidi tanımlamıştı: platform kullanıcısı (`destek`/`yonetici`, 2FA, IP izin listesi) zorunlu nedenle bir üyeliğe bürünür; 15 dakikalık, yenilenemez, `imp` claim'li belirteç api'de her rotada yalnız okuma yapabilir, her istek denetlenir. Uygulamada admin paneli bu belirteci kendi httpOnly çerezinde tutuyor ve yalnızca üç ham JSON okuması sunuyordu; destek ekibi hedef kullanıcının gördüğü ekranı göremiyordu.

Gereksinim: platform yöneticisi taklidi başlatınca web uygulaması, seçilen üyeliğin gözünden **salt okunur** açılsın.

Sınırlar: web uygulaması erişim belirtecini bellekte tutar ve `Authorization: Bearer` ile BFF'ye yollar; kalıcı oturum httpOnly `kopru_oturum` çerezindedir. Admin ve web ayrı kaynaklardır (çerezler paylaşılmaz). Bir belirteç URL'de, tarayıcı geçmişinde, `Referer`'da ya da günlükte bırakılmamalıdır.

## Karar

1. **Aktarım kodu.** `POST /platform/taklit` (ve etkin taklidi yeniden açmak için `POST /platform/taklit/:id/aktarim`) 256 bit rastgele bir aktarım kodu üretir. Kod **60 sn** geçerli ve **tek kullanımlıktır**; veritabanında yalnız SHA-256 özeti tutulur (`hesap.taklit_kayitlari.aktarim_ozeti/aktarim_bitis_at/aktarim_kullanildi_at`, göç 0031). Yanıt, `${WEB_URL}/api/taklit/gecis?kod=...` adresini döner. Kod bir erişim belirteci değildir: tek başına hiçbir api ucunu açmaz, yalnız aşağıdaki değişim ucunda geçer.
2. **Değişim.** `POST /auth/taklit/degistir {kod}` herkese açık uçtur (kodun kendisi sırdır; IP izin listesi ve hız sınırı uygulanır). Tek bir `update ... where aktarim_kullanildi_at is null and aktarim_bitis_at > now() and sonlandirildi_at is null ... returning` ile kodu atomik tüketir; ikinci kullanım, süre dolumu, sonlanmış taklit ve taklit edenin platform rolünü yitirmesi aynı ayrıntısız `401` ile döner. Başarıda taklit belirteci (15 dk kalan süreyi aşmaz, yenilenemez) üretilir. Kodlu istekler denetlenir (`taklit.aktarim` her deneme, `taklit.web_acildi` başarı); kodun değeri denetime girmez.
3. **Web oturumu.** `GET /api/taklit/gecis?kod=...` (web BFF rotası; `proxy.ts` kapsamı dışında olduğundan oturumsuz tarayıcıda da çalışır) kodu hemen değiştirir, taklit belirtecini **httpOnly, SameSite=Lax, Secure (üretimde) `kopru_taklit` çerezine** yazar (ömrü belirtecin kalan süresi) ve adresi temizleyen `303` ile kurum ana sayfasına yönlendirir; kod hiçbir sayfa yüklenmeden tüketildiği için geçmişte/`Referer`'da geçersiz kalır. Yönlendirme `Referrer-Policy: no-referrer` ve `Cache-Control: no-store` taşır.
4. **Oturum ayrımı.** Taklit çerezi varken web BFF'si normal `kopru_oturum` çerezini **hiç kullanmaz** ve değiştirmez: `/api/oturum/yenile`, `/api/oturum/baglam` ve servis vekilleri taklit belirtecinden yanıt kurar. Tarayıcıdaki JS'e verilen "erişim belirteci" yer tutucudur (`taklit`); gerçek taklit belirteci yalnız sunucuda çerezden okunur ve vekil tarafından `Authorization` olarak eklenir (istemciden gelen başlık yok sayılır). Yönlendirme koruması (`proxy.ts`) taklit çerezini oturum sayar. Aynı tarayıcıda taklit sırasında yapılan istekler asla gerçek kullanıcı oturumuna karışmaz; taklit bitince kullanıcının kendi oturumu (varsa) olduğu gibi durur.
5. **Salt okunurluk, katmanlı.** (a) **api (esas güvence):** `imp` claim'li belirteçle GET/HEAD/OPTIONS dışındaki her istek `403 taklit_salt_okunur` alır (kök `onRequest` kancası, tüm rotalar) ve veritabanı işlemi `READ ONLY` açılır (0004 adım 8). Tek istisna `POST /v1/hesap/taklit/cikis`'tir (rota yapılandırması `taklitCikis`): tenant verisi yazmaz, yalnız bu taklit kaydını sonlandırır. (b) **Web BFF:** taklitte GET dışındaki her vekil isteği api'ye hiç gitmeden `403 taklit_salt_okunur` döner. (c) **Arayüz:** her sayfada sabit "Taklit modu: salt okunur, {ad} adına" şeridi ve "Taklitten çık" düğmesi vardır; gönderme (`type=submit`) düğmeleri devre dışıdır ve engellenen bir yazma denemesi Türkçe uyarı gösterir. Arayüz katmanı kullanıcı kolaylığıdır, güvenlik sınırı (a)'dır.
6. **Çıkış.** "Taklitten çık" `POST /api/taklit/cikis` (web BFF) → `POST /v1/hesap/taklit/cikis` çağırır: kayıt `sonlandirildi_at` ile kapanır, `sid` iptal listesine yazılır (belirteç her serviste hemen `401`, ADR 0008) ve BFF çerezi siler. api hata verse bile çerez silinir (belirteç zaten en çok 15 dk yaşar). Süre dolunca belirteç `401` olur; BFF çerezi siler ve kullanıcıyı taklit-sona-erdi bilgisiyle kapatır.
7. **Denetim.** Başlangıç: `platform.taklit_baslat` (neden, hedef kurum). Web'de açılış: `taklit.web_acildi`. Her istek: `taklit.istek` (yöntem, yol, durum; reddedilenler dahil). Bitiş: `platform.taklit_sonlandir` (admin) ya da `taklit.cikis` (web), ikisi de ayrıntıda **`sure_sn`** taşır. Süre dolumuyla biten taklitte ayrı bir "bitiş" satırı yazılmaz; bitiş zamanı `taklit_kayitlari.bitis_at`'tir ve en çok 15 dakikadır.
8. **Erişim.** Taklit başlatma ve aktarım kodu üretme 0004'ün kuralları geçerlidir: yalnız platform rolü (`destek`/`yonetici`), tazelenmiş 2FA, IP izin listesi, yalnız başlatan ya da `yonetici` aktarım/sonlandırma yapabilir, platform kullanıcısı taklit edilemez. Web değişim ucu ayrıca IP izin listesini uygular.

## Sonuçlar

- Uzun ömürlü erişim belirteci hiçbir URL'de görünmez; URL'deki tek değer 60 sn'lik tek kullanımlık kodun kendisidir. Kod ele geçirilse bile ilk kullanımdan sonra ve 60 sn sonra değersizdir; ele geçiren ilk kullanırsa taklit eden kişi değişimin başarısız olduğunu görür (denetimde `taklit.aktarim` satırları).
- Hedef kullanıcı KVKK rızasını tamamlamamışsa api'nin rıza kapısı taklitte de çalışır (`403 riza_gerekli`); destek bunun için kullanıcının kendi akışını beklemelidir (bilinçli: rıza vermemiş kişinin verisi açılmaz).
- Admin `/taklit` sayfasındaki ham okuma araçları kalır; "Web'de aç" düğmesi yeni kod üretir. Her kod tek kullanımlıktır, sekme kapanırsa yeniden üretilir.
- Yeni yan etkili `GET` uçları 0004'teki gibi `saltOkunurMu()` ile yazmayı atlamalıdır.

## Değerlendirilen alternatifler

- **Belirteci URL'de taşımak** (`?token=`): geçmişte, günlüklerde, `Referer`'da kalır; reddedildi.
- **Belirteci admin'den web'e `postMessage`/çapraz çerezle taşımak:** iki kaynak ayrı, ortak alan adı varsayımı yok; ele geçirme yüzeyi büyür; reddedildi.
- **Taklit belirtecini JS belleğinde tutmak (mevcut web biçimi):** XSS'te okunabilir; yer tutucu + sunucu tarafı ekleme ile kaçınıldı (maliyet: tek vekil noktası).
- **Taklitte çıkış için platform ucunu kullanmak:** taklit belirteci `/platform/*` çağıramaz (0004) ve web'in platform oturumu yoktur; bu yüzden belirteçle çağrılan tek bir istisna ucu tanımlandı.
