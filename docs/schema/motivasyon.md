# `motivasyon` veritabanı şeması

Oyunlaştırma servisi: XP, seviye, seri, rozet, karakter, odak oturumları. Servis **yalnızca olaylarla beslenir** (odak oturumları hariç, bunlar istemciden doğrudan gelir). Çekirdek veri kaynağı `api`dır. Ortak kurallar, profil kodları ve RLS şablonu [README.md](README.md)'dedir. Olay yükleri [olaylar.md](olaylar.md)'dedir.

Tek şema: `motivasyon` (+ `ortak`). Roller: `motivasyon_owner`, `motivasyon_app`, `motivasyon_sistem`.

## Tasarım kuralları

- **Karar:** Oyunlaştırma durumu **üyelik (`ogrenci_id` = `hesap.uyelikler.id`) başınadır**, yani kurum başınadır. Aynı kullanıcının iki kurumdaki karakteri, XP'si ve serisi ayrıdır. Gerekçe: kiracı izolasyonu ([ADR 0003](../adr/0003-kiraci-izolasyonu-rls.md)); kurumlar arası veri birleştirmesi yapılmaz.
- XP, seri ve rozet hesapları yeniden oynatılabilir olmalıdır. Her XP satırı `kaynak_olay_id` ile bir olaya bağlıdır ve `(kaynak_olay_id, kural_kodu)` tekildir.
- **Gün sınırı** kurumun saat diliminde **04:00**'tür (bkz. "Gün tanımı"). Gün, olayın `olusma_zamani`ndan sunucuda hesaplanır.
- Oyunlaştırma modülü kapalıysa (kurum/kademe/grup, bkz. `modul_ayari_kopyalari`) olay işlenir ama XP verilmez ve kullanıcıya gösterilmez (`pasif_olay` sayacı artar). Modül sonradan açılırsa geçmiş XP geriye dönük verilmez.
- Öğretmen/yönetici, öğrencinin XP'sini elle değiştiremez. İstisnalar: grup bazlı seri duraklatma (`seri_duraklatmalari`) ve "haftanın yıldızı" (`haftanin_yildizlari`).

```mermaid
erDiagram
  xp_kurallari ||--o{ xp_hareketleri : "kural"
  ogrenci_durumlari ||--o{ xp_hareketleri : "defter"
  ogrenci_durumlari ||--o{ xp_gunluk_toplamlari : "gunluk"
  ogrenci_durumlari ||--|| seriler : "seri"
  seriler ||--o{ seri_gunleri : "gun"
  grup_kopyalari ||--o{ seri_duraklatmalari : "duraklatma"
  ogrenci_durumlari ||--o{ ogrenci_gunluk_aktivite : "aktivite"
  ogrenci_durumlari ||--o{ haftanin_yildizlari : "yildiz"
  ogrenci_durumlari ||--o{ deneme_gecmisi : "net gecmisi"
  beceri_tanimlari ||--o{ brans_beceri_eslemesi : "brans"
  xp_tavanlari ||--o{ xp_kurallari : "tavan"
  rozet_tanimlari ||--o{ ogrenci_rozetleri : "kazanim"
  karakter_turleri ||--o{ karakter_asamalari : "asama"
  ogrenci_durumlari ||--|| ogrenci_karakterleri : "karakter"
  ogrenci_karakterleri ||--o{ beceri_puanlari : "5 beceri"
  kozmetik_tanimlari ||--o{ ogrenci_kozmetikleri : "sahiplik"
  ogrenci_karakterleri ||--o{ karakter_kusanimlari : "slot"
  ogrenci_durumlari ||--o{ odak_oturumlari : "odak"
  uyelik_kopyalari ||--o{ grup_uyesi_kopyalari : "uye"
  grup_kopyalari ||--o{ grup_uyesi_kopyalari : "grup"
  grup_kopyalari ||--o{ atama_kopyalari : "atama"
```

## Yapılandırma tabloları (global, RLS: hayır)

Tohum verisidir, migrasyonla gelir. Profil: `G`.

### `motivasyon.xp_tavanlari`

Günlük tavan grupları. `kod text PK`, `gunluk_ust_sinir int NOT NULL CHECK (> 0)`, `aciklama text`. Tohum: `genel` 300 (bütün tavana tabi kurallar toplamı), `plan` 40, `odak` 120, `soru` 20, `kayit` 15, `gunluk_soru` 10 (migration 0008).

### `motivasyon.xp_kurallari`

Hangi olay ne kadar XP verir.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `kod` | text | hayır | | `UNIQUE`. Aşağıdaki tohum listesi |
| `olay_turu` | text | hayır | | Tüketilen olay (`ders.yoklama.kaydedildi`) veya `istemci` (odak, haftanın yıldızı) |
| `kosul` | jsonb | hayır | `'{}'` | Yük süzgeci, ör. `{"durum":["geldi","gec"]}` |
| `xp` | int | hayır | | CHECK `>= 0`. Sabit kuralda olay başına XP, birim kuralında birim başına XP |
| `birim` | text | evet | | NULL = sabit; `dakika` (odak), `net` (net artışı) |
| `olay_basi_ust_sinir` | int | evet | | Tek olaydan en çok XP (net artışı için 50) |
| `gec_carpani` | numeric(3,2) | hayır | 1.00 | Geç teslimde çarpan (ödev teslimi 0.50, aşağı yuvarlanır) |
| `tavan_grubu` | text | evet | | FK `xp_tavanlari(kod)` (kural grubu tavanı; NULL = grup tavanı yok) |
| `genel_tavana_tabi` | boolean | hayır | true | `genel` günlük tavanına dahil mi |
| `aktif` | boolean | hayır | true | |

Tohum (ürün şartnamesi):

| `kod` | Olay | XP | Tavan grubu |
| --- | --- | --- | --- |
| `yoklama_geldi` | `ders.yoklama.kaydedildi` (`geldi`,`gec`) | 20 | genel |
| `odev_teslim` | `ogrenme.odev.teslim_edildi` | 15 (geç: 7) | genel |
| `odev_onay` | `ogrenme.odev.incelendi` (`tamam`) | 10 | genel |
| `plan_gorevi_tamam` | `ogrenme.plan_gorevi.guncellendi` | 5 | `plan` (40) |
| `odak_oturumu` | istemci (odak oturumu) | 1 / dakika | `odak` (120) |
| `deneme_girisi` | `ogrenme.deneme.girildi` | 10 | genel |
| `deneme_net_artisi` | `ogrenme.deneme.girildi` | 5 / net, deneme başına en çok 50 | genel |
| `soru_sorma` | `ogrenme.soru.sorildi` | 3 | `soru` (20) |
| `soru_anladim` | `ogrenme.soru.cozuldu` | 5 | `soru` (20) |
| `geri_bildirim` | `ders.geri_bildirim.verildi` | 2 | genel |
| `kayit_izledi` | `ders.kaynak.izlendi` | 5 | `kayit` (15) |
| `gunluk_soru` | `ogrenme.gunluk_soru.kaydedildi` (kayıt ≥ 5 soru) | 2 / kayıt | `gunluk_soru` (10) |
| `haftanin_yildizi` | istemci (öğretmen) | 50 + rozet | yok (`genel_tavana_tabi=false`) |

Kısıtlar: `UNIQUE (kod)`. Tek günde bütün tavana tabi kurallardan en çok 300 XP.

### `motivasyon.motivasyon_ayarlari`

Anahtar/değer yapılandırması. `anahtar text PK`, `deger jsonb NOT NULL`, `aciklama text`. Anahtarlar: `seri.plan_esigi` (1), `seri.odak_dk_esigi` (20), `seri.odev_esigi` (1), `seri.soru_esigi` (1), `seri.dondurma_haftalik` (1), `seri.dondurma_azami` (2), `seri.onarim_aylik` (1), `seri.kilometre_taslari` ([3,7,14,30,60,100,365]), `haftanin_yildizi.ogretmen_haftalik_limit` (3).

### `motivasyon.yapilandirma_gecmisi`

Yapılandırma değişikliklerinin günlüğü (yalnızca ekleme, kiracısız, RLS: hayır). Sütunlar: `tablo text`, `anahtar text`, `once jsonb`, `sonra jsonb`, `degistiren_kullanici_id uuid`, `neden text`, `created_at`.

### `motivasyon.seviyeler`

Seviye eşikleri. Sütunlar: `seviye int PK`, `gereken_toplam_xp bigint NOT NULL UNIQUE`, `ad text NULL`. CHECK `seviye >= 1`, `gereken_toplam_xp >= 0`; seviye 1 = 0 XP; `gereken_toplam_xp` seviye ile kesin artan. **Tohum 1..60 ve `50·(n−1)²` değil**: şartnamenin hedeflerine oturan, seviye başı maliyeti kesin artan eğri (aşağıda "Seviye eğrisi"; göç 0011). Ayar tablosudur, platform yöneticisi değiştirir.

### `motivasyon.rozet_tanimlari`

`kod text UNIQUE`, `ad text`, `aciklama text`, `kategori text` (`devamlilik`,`emek`,`gelisim`,`merak`,`ozel`; şartnamedeki beş kategori), `kademe text` (`bronz`,`gumus`,`altin`), `sayac_kodu text NOT NULL`, `esik bigint NOT NULL` (rozet, `ogrenci_sayaclari.deger >= esik` olunca kazanılır), `gizli boolean DEFAULT false`, `sira int`, `aktif boolean`. Rozet koşulu sayaç eşiği ile ifade edilir; karmaşık koşullar sayaç türetir.

### `motivasyon.karakter_turleri`

3 tür. `kod text UNIQUE`, `ad text`, `aktif boolean`. Tohum kodları: `kivilcim`, `dinamo`, `sedir` (ayrıntı için ana daldaki `docs/karakter`).

### `motivasyon.karakter_asamalari`

Tür x aşama (1-5). `tur_kodu text FK`, `asama smallint CHECK BETWEEN 1 AND 5`, `gereken_seviye int NOT NULL`, `ad text`. `PK (tur_kodu, asama)`. Tohum `gereken_seviye`: aşama 1 = seviye 1, aşama 2 = 5, aşama 3 = 12, aşama 4 = 25, aşama 5 = 40 (üç tür için aynı).

### `motivasyon.beceri_tanimlari`

5 beceri, branş tabanlı. `kod text PK`, `ad`, `sira`. Tohum: `sayisal` (Sayısal), `sozel` (Sözel), `fen` (Fen), `sosyal` (Sosyal), `dil` (Dil).

### `motivasyon.brans_beceri_eslemesi`

Hangi branşta kazanılan XP hangi beceriyi besler. `brans_kodu text PK` (`ortak.bransler.kod`, FK yok), `beceri_kodu text NOT NULL FK beceri_tanimlari(kod)`. Tohum: `matematik`, `geometri` -> `sayisal`; `turkce`, `edebiyat` -> `sozel`; `fizik`, `kimya`, `biyoloji`, `fen_bilimleri` -> `fen`; `tarih`, `cografya`, `felsefe`, `din_kulturu`, `sosyal_bilgiler`, `inkilap_tarihi` -> `sosyal`; `ingilizce`, `almanca` -> `dil`. `diger` eşlenmez. Yeni branş eklenince eşleme eklenir; eşlemesi olmayan branş becerisiz XP verir. Platform yöneticisi tarafından değiştirilebilir (`yapilandirma_gecmisi`).

### `motivasyon.kozmetik_tanimlari`

`kod text UNIQUE`, `slot text NOT NULL` (CHECK `IN ('sapka','gozluk','aksesuar','arka_plan','cerceve')`), `ad`, `aciklama text NOT NULL` (göç 0011; en çok 160 karakter, kostüm dolabında gösterilecek kısa tanım), `nadirlik text` (`yaygin`,`nadir`,`efsanevi`), `acilma_kosulu jsonb NOT NULL` (`{"rozet":"kod"}` veya `{"seviye":10}` veya `{"seri":30}`), `aktif boolean`. Gerçek içerik: aşağıda "İçerik kararları".

## Öğrenci durumu

### `motivasyon.ogrenci_durumlari`

Öğrenci başına özet (türetilmiş, defterden yeniden kurulabilir).

Profil: `KS`. RLS: evet. `UNIQUE (kurum_id, ogrenci_id)`.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | `hesap.uyelikler.id` |
| `toplam_xp` | bigint | hayır | 0 | `SUM(xp_hareketleri.xp)` |
| `seviye` | int | hayır | 1 | `toplam_xp`'ye göre en yüksek `seviyeler` satırı |
| `bu_hafta_xp` | int | hayır | 0 | Pazartesi başlangıçlı hafta; gece işi sıfırlar |
| `son_aktivite_gun` | date | evet | | |
| `pasif_olay_sayisi` | int | hayır | 0 | Modül kapalıyken işlenen olay |

Güncelleme: XP satırı eklenen aynı işlemde `UPDATE ... SET toplam_xp = toplam_xp + :xp`. Seviye atlanırsa `motivasyon.seviye.atladi.v1`. İndeks: `UNIQUE (kurum_id, ogrenci_id)`, `(kurum_id, bu_hafta_xp DESC)` (ileride sıralama).

## XP

XP **geçmişe dönük düzeltilebilir ama defter değişmezdir**: düzeltme, ters çeviren bir satırdır (negatif XP).

### `motivasyon.xp_hareketleri`

XP defteri (yalnızca ekleme).

Profil: `D`. RLS: evet. Aylık bölümlenir (eşik 20 milyon satır).

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | |
| `kural_kodu` | text | hayır | | FK `xp_kurallari(kod)` |
| `kaynak_olay_id` | uuid | hayır | | Tetikleyen olay `id` |
| `kaynak_ozne_id` | uuid | evet | | Olayın öznesi (yoklama, ödev vb.) |
| `kaynak_ozne_surumu` | bigint | hayır | 0 | Yoklamada `yoklama_surumu`, diğerlerinde 0 |
| `brans_kodu` | text | evet | | Beceri puanı için (olay yükünden) |
| `xp` | int | hayır | | CHECK `<> 0`. Pozitif = kazanım (günlük tavan nedeniyle kuraldan az olabilir), negatif = ters kayıt |
| `gun` | date | hayır | | Gün (04:00 kuralı, aşağıda) |
| `kismi` | boolean | hayır | false | Tavan nedeniyle kırpıldı |
| `ters_cevrilen_id` | uuid | evet | | FK `xp_hareketleri(id)`; yalnızca negatif satırlarda dolu |
| `neden` | text | evet | | Ters kayıtta zorunlu (`yoklama_degisti`) |

Kısıtlar: `UNIQUE (kaynak_olay_id, kural_kodu)` (aynı olay iki kez işlenmez). `UNIQUE (ters_cevrilen_id) WHERE ters_cevrilen_id IS NOT NULL` (bir kazanım bir kez ters çevrilir). `CHECK ((xp < 0) = (ters_cevrilen_id IS NOT NULL))`. **Aynı özneden tekrar XP engeli:** `UNIQUE (ogrenci_id, kural_kodu, kaynak_ozne_id, kaynak_ozne_surumu) WHERE xp > 0 AND kaynak_ozne_id IS NOT NULL`. Aynı ödevi yeniden teslim ederek XP kazanılamaz. Yoklamada her `yoklama_surumu` ayrı özne sürümüdür, böylece geldi -> izinli -> geldi sırasında ters kayıttan sonra yeniden kazanım mümkündür.

**Yoklama ters kaydı.** `ders.yoklama.kaydedildi.v1` işlenirken: (a) bu `yoklama_id` için `yoklama_geldi` kuralında ters çevrilmemiş pozitif satır var ve yeni durum `geldi`/`gec` değil ise, `xp = -(özgün.xp)` ve `ters_cevrilen_id` ile ters kayıt eklenir; (b) ters çevrilmemiş satır yok ve yeni durum `geldi`/`gec` ise kazanım eklenir. Durum `geldi` -> `gec` gibi XP etkisiz geçişlerde hiçbir şey yazılmaz. Ters kayıt, orijinal `gun` için tavan sayaçlarından aynı miktarı düşer (en az 0). `ogrenci_durumlari.toplam_xp` azalabilir; `seviye` ve karakter aşaması **geri düşmez** (ulaşılan en yüksek seviye korunur), XP yeniden kazanılınca yeniden artış olmaz (seviye atlama olayı yalnızca daha önce ulaşılmamış seviyede yayımlanır).

İndeks: `(kurum_id, ogrenci_id, created_at DESC)`, `(kurum_id, ogrenci_id, gun)`, `(kurum_id, ogrenci_id, kural_kodu, kaynak_ozne_id)`.
Olaylar: yok (özet olaylar `seviye.atladi` vb.).

### Gün tanımı

Tüm "gün" alanları (`xp_hareketleri.gun`, tavan sayaçları, seri) **kurumun saat diliminde 04:00'te** değişir: `gun = ((olusma_zamani AT TIME ZONE kurum.saat_dilimi) - interval '4 hours')::date`. Gün sunucuda olayın `olusma_zamani`ndan hesaplanır, istemci saatine güvenilmez. Haftalık sayaçlar Pazartesi 04:00'te başlar.

### `motivasyon.xp_gunluk_toplamlari`

Günlük tavan sayaçları. Profil: `K` (UUID `id` yok). PK `(ogrenci_id, gun, tavan_grubu)`. RLS: evet. Sütunlar: `ogrenci_id`, `gun date`, `tavan_grubu text` (FK `xp_tavanlari(kod)`; `genel` dahil), `toplam int NOT NULL DEFAULT 0 CHECK (toplam >= 0)`.

Tavan algoritması (aynı işlem içinde, `ogrenci_id` için `pg_advisory_xact_lock`):
1. Kuralın `tavan_grubu` (varsa) ve, kural `genel_tavana_tabi` ise `genel` grubu için satırları `INSERT ... ON CONFLICT DO NOTHING` ile aç, `FOR UPDATE` ile kilitle.
2. `verilecek = LEAST(hesaplanan_xp, grup_tavani - grup_toplam, genel_tavan - genel_toplam)`, en az 0.
3. `verilecek = 0` ise satır yazılmaz. Aksi halde `xp_hareketleri` (kısmi ise `kismi=true`) yazılır ve ilgili sayaçlar `verilecek` kadar artar.

### `motivasyon.ogrenci_gunluk_aktivite`

Seri ve onarım için günlük aktivite sayaçları. Profil: `K` (UUID `id` yok). PK `(ogrenci_id, gun)`. RLS: evet. Sütunlar: `plan_gorevi_sayisi int`, `odak_sn int`, `odev_teslim_sayisi int`, `soru_anladim_sayisi int` (hepsi `NOT NULL DEFAULT 0`). Her ilgili olay/oturum işlenirken aynı işlemde artar. Plan görevi tamamlama bir `ters` ile geri alınırsa (durum `tamam`dan çıkarsa) azalır.

### `motivasyon.ogrenci_sayaclari`

Rozet koşulları için sayaçlar. Profil: `K` (UUID `id` yok). PK `(ogrenci_id, sayac_kodu)`. RLS: evet. Sütunlar: `sayac_kodu text` (`toplam_odev_teslim`, `toplam_yoklama`, `toplam_deneme`, `en_uzun_seri`, `toplam_odak_dk`, `toplam_kayit_izleme`, `toplam_soru`, `haftanin_yildizi`), `deger bigint NOT NULL DEFAULT 0`. Güncelleme olay işleme işlemindedir, ardından eşiği geçen `rozet_tanimlari` değerlendirilir.

### `motivasyon.beceri_puanlari`

Karakterin 5 beceri değeri (`sayisal`, `sozel`, `fen`, `sosyal`, `dil`). Profil: `K` (UUID `id` yok). PK `(ogrenci_id, beceri_kodu)`. RLS: evet. Sütunlar: `beceri_kodu text FK beceri_tanimlari`, `puan int NOT NULL DEFAULT 0 CHECK (puan >= 0)`. Bir branşta kazanılan XP, `brans_beceri_eslemesi` ile eşleşen becerinin puanını **verilen XP kadar** artırır (ters kayıt aynı miktarda azaltır, en az 0). `brans_kodu` boş olan veya eşlemesi olmayan kazanım (ör. deneme girişi, haftanın yıldızı) beceriyi etkilemez. Beceri puanı seviyeyi etkilemez, karakter ekranında görünür.

## Seri

**Gün tanımı** yukarıdadır (04:00). Bir gün, `ogrenci_gunluk_aktivite` değerleri şu koşullardan **en az birini** sağlıyorsa seri için `aktif` sayılır:
- `plan_gorevi_sayisi >= 1`,
- `odak_sn >= 1200` (20 dakika),
- `odev_teslim_sayisi >= 1`,
- `soru_anladim_sayisi >= 1` (cevaplanan soru "anladım" ile çözüldü).

Eşikler `motivasyon_ayarlari` tablosundadır (`seri.plan_esigi`, `seri.odak_dk_esigi`, `seri.odev_esigi`, `seri.soru_esigi`). Gün koşulu ilk sağlandığında anında `seri_gunleri` yazılır (gece işi beklenmez).

### `motivasyon.seriler`

Öğrenci başına seri durumu.

Profil: `KS`. RLS: evet. `UNIQUE (kurum_id, ogrenci_id)`.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | |
| `mevcut_seri` | int | hayır | 0 | `seri_gunleri`nden türetilir (aşağıda) |
| `en_uzun_seri` | int | hayır | 0 | |
| `son_aktif_gun` | date | evet | | |
| `dondurma_stogu` | smallint | hayır | 0 | Biriken dondurma. CHECK `BETWEEN 0 AND 2`. |
| `dondurma_son_hafta` | date | evet | | Son tahakkuk edilen hafta (Pazartesi) |
| `onarim_hakki` | smallint | hayır | 1 | Ayda bir. CHECK `BETWEEN 0 AND 1` |
| `onarim_son_ay` | date | evet | | Hakkın yenilendiği ayın ilk günü |
| `bozulan_seri` | int | evet | | Son bozulan serinin değeri |
| `bozulan_gun` | date | evet | | Kaçırılan gün |
| `onarim_bitis_at` | timestamptz | evet | | Onarım penceresi sonu = kaçırılan günü izleyen günün sonu (kaçırılan gün + 2 gün 04:00) |

Kurallar:
- **Dondurma:** haftada 1 tahakkuk eder (Pazartesi 04:00 işi), en çok 2 birikir. Gün kaçırılınca **otomatik** kullanılır (`seri_gunleri.durum='dondurma'`, stok -1). Dondurma günü seriyi korur ama artırmaz.
- **Kaçırma:** gece işi (her kurumun 04:10'unda) bir önceki günü değerlendirir. Gün `aktif` değil, öğretmen duraklatması yok ve dondurma stoğu yoksa gün `kacirildi` olur, `bozulan_seri`/`bozulan_gun`/`onarim_bitis_at` yazılır.
- **Onarım:** `onarim_hakki = 1` ve `now() < onarim_bitis_at` iken, kaçırılan günü izleyen gün (yani kaçırılandan sonraki 24 saatlik pencerede) aktivite **günlük hedefin 2 katına** ulaşırsa kaçırılan gün `onarim` olur, hak 0 olur. Günlük hedefin 2 katı: `plan_gorevi_sayisi >= 2 * plan_esigi` veya `odak_sn >= 2 * odak_dk_esigi * 60` veya `odev_teslim_sayisi >= 2 * odev_esigi` veya `soru_anladim_sayisi >= 2 * soru_esigi`. Hak her ayın ilk günü 1'e döner. Bozulmuş seri onarımla geri gelir.
- **Türetme:** `mevcut_seri` = bugünden geriye doğru ardışık `aktif`/`onarim` günlerinin sayısı; `dondurma` ve `duraklatma` günleri sayılmaz ama zinciri kırmaz; `kacirildi` kırar. Her `seri_gunleri` değişiminde aynı işlemde yeniden hesaplanır.
- **Öğretmen duraklatması (grup bazlı):** bir grup için duraklatma aralığı varsa, o aralıktaki günlerde grubun etkin üyeleri için `duraklatma` yazılır; seri bozulmaz, dondurma harcanmaz.
- Kilometre taşları: 3, 7, 14, 30, 60, 100, 365.
Kısıtlar: `CHECK (mevcut_seri >= 0 AND en_uzun_seri >= mevcut_seri)`. İndeks: `UNIQUE (kurum_id, ogrenci_id)`, `(son_aktif_gun)` (gece işi taraması, `_sistem`).
Olaylar: `motivasyon.seri.bozuldu.v1`, `motivasyon.seri.kilometre_tasi.v1`, `motivasyon.seri.risk.v1` (20:00 yerel, `seri.risk_saati` ile değişir; bugün henüz `aktif` olmayan ve `mevcut_seri >= 3` öğrenciler).

### `motivasyon.seri_gunleri`

Gün bazlı seri kaydı. Profil: `D`-benzeri (UUID `id` yok). PK `(ogrenci_id, gun)`. RLS: evet. Sütunlar: `ogrenci_id uuid`, `gun date`, `durum text NOT NULL` (CHECK `IN ('aktif','dondurma','duraklatma','onarim','kacirildi')`), `kaynak_olay_id uuid NULL`. Yazım: `ON CONFLICT (ogrenci_id, gun) DO UPDATE SET durum = EXCLUDED.durum WHERE seri_gunleri.durum = 'kacirildi'` (yalnızca `kacirildi` gün yükseltilebilir; `aktif` en yüksek öncelikli).

### `motivasyon.seri_duraklatmalari`

Öğretmen duraklatmaları (grup başına tarih aralığı).

Profil: `KS`. RLS: evet.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `grup_id` | uuid | hayır | | `grup_kopyalari` |
| `veren_ogretmen_id` | uuid | hayır | | `atama_kopyalari` ile ilişki doğrulanır |
| `baslangic_gun` | date | hayır | | |
| `bitis_gun` | date | hayır | | CHECK `bitis_gun >= baslangic_gun AND bitis_gun - baslangic_gun <= 30` |
| `neden` | text | evet | | ≤ 200 |
| `iptal_at` | timestamptz | evet | | |

Kısıtlar: `EXCLUDE USING gist (grup_id WITH =, daterange(baslangic_gun, bitis_gun, '[]') WITH &&) WHERE (iptal_at IS NULL)`. Yetki: öğretmenin `atama_kopyalari`nda grupta aktif ataması olmalı; yönetici kapsamda hepsi. Değerlendirme gece işinde `grup_uyesi_kopyalari` ile yapılır. İndeks: `(kurum_id, grup_id, baslangic_gun)`. Olaylar: yok.

### `motivasyon.haftanin_yildizlari`

Öğretmenin seçtiği "haftanın yıldızı". Öğretmen doğrudan `motivasyon` servisine yazar (JWT; atama doğrulaması `atama_kopyalari`). Profil: `K`. RLS: evet.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | |
| `veren_ogretmen_id` | uuid | hayır | | |
| `grup_id` | uuid | hayır | | Öğrencinin bu öğretmenle ortak grubu |
| `hafta_baslangic` | date | hayır | | Pazartesi (04:00 kuralı) |
| `gerekce` | text | evet | | ≤ 200 |

Kısıtlar: `UNIQUE (ogrenci_id, hafta_baslangic)` (öğrenci haftada bir kez). **Öğretmen haftalık sınırı:** öğretmen başına haftada en çok `motivasyon_ayarlari['haftanin_yildizi.ogretmen_haftalik_limit']` (varsayılan 3, ürün onayı gerekir) kayıt; ekleme işleminde `pg_advisory_xact_lock(ogretmen)` ile sayılır, aşımda `409 haftalik_limit_asildi`. Ekleme: 50 XP (`haftanin_yildizi` kuralı, tavandan muaf) + `haftanin_yildizi` sayacı +1 (rozet). İndeks: `(kurum_id, veren_ogretmen_id, hafta_baslangic)`. Olaylar: yok.

### `motivasyon.deneme_gecmisi`

Net artışı hesabı için öğrencinin kendi deneme geçmişi. Profil: `K`. RLS: evet. Sütunlar: `ogrenci_id`, `deneme_id uuid NOT NULL`, `kural_kodu text NOT NULL`, `sinav_tarihi date NOT NULL`, `toplam_net numeric(6,2) NOT NULL`. `UNIQUE (deneme_id)`. İndeks: `(kurum_id, ogrenci_id, kural_kodu, sinav_tarihi DESC)`. `net artışı = max(0, toplam_net - ortalama(aynı kural_kodu'ndaki en son 3 önceki deneme))`; önceki deneme yoksa 0. Kazanım: `deneme_net_artisi` kuralı, net başına 5 XP, deneme başına en çok 50.

## Yapılandırma ve kural tabloları

Tüm XP değerleri, tavanlar ve seri eşikleri bu tablolardadır, **platform yöneticisi tarafından değiştirilebilir** (`PUT /platform/motivasyon/*`, `_sistem` rolü). Her değişiklik `motivasyon.yapilandirma_gecmisi`ne (yalnızca ekleme; `tablo`, `anahtar`, `once jsonb`, `sonra jsonb`, `degistiren_kullanici_id`, `neden`) yazılır. Değişiklik yeni olayları etkiler, geçmiş XP değişmez.

## Rozet

### `motivasyon.ogrenci_rozetleri`

Kazanılan rozetler. Profil: `K`. RLS: evet. Sütunlar: `ogrenci_id uuid`, `rozet_kodu text FK rozet_tanimlari(kod)`, `kazanildi_at timestamptz NOT NULL DEFAULT now()`, `kaynak_olay_id uuid NOT NULL`. Kısıtlar: `UNIQUE (ogrenci_id, rozet_kodu)` (rozet bir kez kazanılır). İndeks: `(kurum_id, ogrenci_id, kazanildi_at DESC)`. Olaylar: `motivasyon.rozet.kazanildi.v1` (yalnızca yeni eklemede).

### `motivasyon.rozet_vitrini`

Öğrencinin profilde seçtiği en çok 3 rozet (şartname: "profilde seçilen 3 rozet vitrinde"). Önceden yalnız mobilde cihazda tutuluyordu (migration `0009`). Profil: `K`. RLS: evet. PK `(ogrenci_id, sira)`; sütunlar `ogrenci_id uuid`, `sira smallint` (CHECK `BETWEEN 1 AND 3`), `kurum_id uuid`, `rozet_kodu text`, `created_at`, `updated_at`. Kısıtlar: `UNIQUE (ogrenci_id, rozet_kodu)`; bileşik FK `(ogrenci_id, rozet_kodu)` -> `ogrenci_rozetleri` (**yalnız kazanılmış rozet** vitrine girer); bileşik FK `(kurum_id, ogrenci_id)` -> `ogrenci_durumlari`. Kişisel veri yok (rozet kodu ve sıra); KVKK dışa aktarmaya `rozet_vitrini` olarak girer. Okuma `GET .../benim` ve `.../ogrenciler/{id}/ozet` yanıtında `rozetler.vitrin` (kod dizisi, vitrin sırasıyla); yazma `PUT .../benim/rozet-vitrini` (aşağıda).

## Karakter

Gelişen yoldaş karakter: 3 tür x 5 aşama, 5 branş tabanlı beceri, kozmetikler. Aşama, öğrenci **seviyesine** bağlıdır (`karakter_asamalari.gereken_seviye`: 1, 5, 12, 25, 40). Ters XP kaydı seviyeyi düşürmediği için aşama geri dönmez.

### `motivasyon.ogrenci_karakterleri`

Profil: `KS`. RLS: evet. `UNIQUE (kurum_id, ogrenci_id)`.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | |
| `tur_kodu` | text | hayır | | FK `karakter_turleri(kod)` |
| `ad` | text | hayır | | Öğrencinin verdiği ad, ≤ 24; küfür/uygunsuz ad süzgeci uygulamada |
| `asama` | smallint | hayır | 1 | CHECK `BETWEEN 1 AND 5`. Seviye değişince `asama = MAX(asama) WHERE gereken_seviye <= seviye` |
| `secildi_at` | timestamptz | hayır | now() | |
| `tur_degistirme_hakki` | smallint | hayır | 1 | Tür değiştirme tek sefer; değişirse aşama korunur |

Aşama yükselince `motivasyon.karakter.evrildi.v1`. Seviye eşikleri `seviyeler` ve `karakter_asamalari` tohum verisidir. İndeks: `UNIQUE (kurum_id, ogrenci_id)`. İlk giriş: öğrenci tür seçene kadar satır yoktur (arayüz seçim ekranı).

### `motivasyon.ogrenci_kozmetikleri`

Açılan kozmetikler. Profil: `K`. RLS: evet. Sütunlar: `ogrenci_id`, `kozmetik_kodu text FK`, `acildi_at timestamptz DEFAULT now()`, `kaynak_olay_id uuid`. `UNIQUE (ogrenci_id, kozmetik_kodu)`. Açılma, rozet/seviye/seri olayı işlenirken `acilma_kosulu` değerlendirilerek yapılır.

### `motivasyon.karakter_kusanimlari`

Slot başına giyilen kozmetik. Profil: `K`. RLS: evet. PK `(ogrenci_id, slot)`. Sütunlar: `ogrenci_id`, `slot text` (CHECK, `kozmetik_tanimlari.slot` değerleri), `kozmetik_kodu text NOT NULL`. Bileşik FK `(ogrenci_id, kozmetik_kodu)` -> `ogrenci_kozmetikleri` (sahip olunmayan kozmetik giyilemez) ve slot eşleşmesi tetikleyiciyle doğrulanır.

## Odak oturumları

### `motivasyon.odak_oturumlari`

Odak zamanlayıcısı. İstemci doğrudan `motivasyon` servisine yazar (JWT ile).

Profil: `KS`. RLS: evet.

| Sütun | Tip | Null | Varsayılan | Not |
| --- | --- | --- | --- | --- |
| `ogrenci_id` | uuid | hayır | | |
| `istemci_id` | uuid | hayır | | İstemcinin ürettiği UUIDv7 (idempotency) |
| `baslangic_at` | timestamptz | hayır | | |
| `bitis_at` | timestamptz | evet | | |
| `planlanan_dk` | smallint | hayır | | CHECK `BETWEEN 5 AND 180` |
| `gerceklesen_sn` | int | hayır | 0 | CHECK `>= 0`. Sunucu üst sınırı: `LEAST(bitis_at - baslangic_at, planlanan_dk*60 + 60)` |
| `durum` | text | hayır | `'devam'` | CHECK `IN ('devam','tamam','yarida')` |
| `brans_kodu` | text | evet | | |
| `plan_gorev_id` | uuid | evet | | `ogrenme.plan_gorevleri.id` |
| `cihaz` | text | evet | | |

Kısıtlar: `UNIQUE (kurum_id, ogrenci_id, istemci_id)`. Aynı anda tek `devam` oturumu: `UNIQUE (ogrenci_id) WHERE durum = 'devam'`. 6 saatten uzun `devam` oturum gece işiyle `yarida` yapılır. XP: `durum='tamam'` (veya `yarida` ama `gerceklesen_sn >= 60`) oturumdan `odak_oturumu` kuralıyla `floor(gerceklesen_sn/60)` XP (`odak` günlük tavanı 120). `odak_sn` aktivite sayacı oturum kapanışında artar (20 dakika seri koşulu). Kaynak olay yerine oturum kimliği `kaynak_olay_id`dir (sentetik, `odak:{id}` UUIDv5). İndeks: `(kurum_id, ogrenci_id, baslangic_at DESC)`.
Olaylar: yok.

## Yerel okuma kopyaları

Yalnızca olay tüketicisi yazar. Olay zarfında `ozne_surumu` olmadığından her kopya, `(son_olay_at, son_olay_id)` = olayın (`occurredAt`, UUIDv7 kimliği) ikilisiyle eski olayı yok sayar; eşit zamanda büyük kimlik kazanır. Aynı durumun yeniden yayımı (api `olaylari-yeniden-yayimla`) upsert olarak etkisizdir. RLS: evet (`kurum_id`). Profil: `K` benzeri; PK kaynak kimliğidir.

| Tablo | Kaynak olay | Sütunlar | Neden gerekli |
| --- | --- | --- | --- |
| `kurum_kopyalari` | `hesap.kurum.degisti.v1` | `kurum_id` PK, `tur`, `durum`, `saat_dilimi`, `son_olay_at`, `son_olay_id` | Gün sınırı saat dilimi, askıdaki kurum için XP durdurma |
| `uyelik_kopyalari` | `hesap.uyelik.degisti.v1` | `uyelik_id` PK, `kurum_id`, `kullanici_id`, `rol`, `durum`, `kademe_id`, `son_olay_at`, `son_olay_id` | Yalnızca etkin `ogrenci` için durum açılır; kademe modül çözümlemesi için |
| `grup_kopyalari` | `hesap.grup.degisti.v1` | `grup_id` PK, `kurum_id`, `kademe_id`, `tur`, `durum`, `son_olay_at`, `son_olay_id` | Modül çözümleme (grup düzeyi) |
| `grup_uyesi_kopyalari` | `hesap.grup_uyesi.degisti.v1` | `grup_id`, `ogrenci_id`, `grup_uyesi_id`, `baslangic_tarihi`, `bitis_tarihi`, `son_olay_at`, `son_olay_id`; PK `(grup_id, ogrenci_id)` | Öğrencinin hangi gruplarda olduğu (modül çözümleme, duraklatma yetkisi) |
| `atama_kopyalari` | `hesap.atama.degisti.v1` | `atama_id` PK, `grup_id`, `ogretmen_id`, `brans_kodu`, `baslangic_tarihi`, `bitis_tarihi`, `son_olay_at`, `son_olay_id` | Öğretmenin öğrenciye seri duraklatma yetkisi |
| `modul_ayari_kopyalari` | `hesap.modul_ayari.degisti.v1` | `kurum_id`, `modul_kodu`, `kapsam`, `kapsam_id`, `acik` (boş olamaz; `acik: null` olayı satırı siler), `son_olay_at`, `son_olay_id`; PK `(kurum_id, modul_kodu, kapsam, kapsam_id)` | `oyunlastirma` modülü açık mı (kurum > kademe > grup, ADR 0004) |

`hesap.kullanici.silindi.v1` (`motivasyon.kvkk` tüketicisi, `motivasyon_sistem`, `kiraci:'yok'`; olay `uyelik_idleri[]` taşır) işlenince: `ogrenci_karakterleri.ad` = `Anonim`, `haftanin_yildizlari.gerekce` ve `odak_oturumlari.cihaz` NULL'lanır. **Sapma (önceki plan: satırlar silinir):** XP defteri ve türev satırlar (`ogrenci_id` = üyelik kimliği) hesap anonimleştiğinde kişiye bağlanamadığından **anonim veri olarak kalır**; defter değişmezliği bozulmaz, kurumun sıralaması/toplamları korunur. Ayrıntı: [kvkk-silme.md](kvkk-silme.md). Disa aktarma: `POST /ic/kvkk/veri`.

## Tüketilen olaylar

| Olay | İşleme |
| --- | --- |
| `ders.yoklama.kaydedildi.v1` | `yoklama_geldi` XP kazanımı ya da **ters kaydı** (XP bölümü). Özne: `yoklama_id`, özne sürümü `yoklama_surumu`. |
| `ders.geri_bildirim.verildi.v1` | `geri_bildirim` XP. |
| `ders.kaynak.izlendi.v1` | `kayit_izledi` XP. |
| `ogrenme.odev.teslim_edildi.v1` | `odev_teslim` XP (`gec_teslim` ise yarısı); `odev_teslim_sayisi` aktivite sayacı; `toplam_odev_teslim` sayacı. |
| `ogrenme.odev.incelendi.v1` | `inceleme_sonucu='tamam'` ise `odev_onay` XP. |
| `ogrenme.plan_gorevi.guncellendi.v1` | `durum='tamam'` geçişinde `plan_gorevi_tamam` XP; `plan_gorevi_sayisi` sayacı. |
| `ogrenme.deneme.girildi.v1` | `deneme_girisi` + `deneme_net_artisi` XP; `deneme_gecmisi` satırı. |
| `ogrenme.soru.sorildi.v1` | `soru_sorma` XP. |
| `ogrenme.soru.cozuldu.v1` | `soru_anladim` XP; `soru_anladim_sayisi` sayacı. |
| `ogrenme.gunluk_soru.kaydedildi.v1` | `gunluk_soru` XP (kayıt başına 2, kayıt ≥ `gunluk_soru.en_az_soru` (5) soru, günlük tavan 10); düzeltme/silme ters kayıt; `toplam_cozulen_soru` sayacı `toplam - onceki_toplam` farkıyla. |
| `hesap.*` kopya olayları | Kopya upsert (yukarıdaki tablo). |
| `hesap.kullanici.silindi.v1` | Veri temizliği. |

Her tüketici `ortak.processed_events` ile idempotent çalışır ([ADR 0002](../adr/0002-olay-sozlesmesi-outbox-idempotent-tuketici.md)); tüketici adı `motivasyon.xp` (XP kuralları) ve `motivasyon.kopya` (hesap kopyaları).

## Üretilen olaylar

`motivasyon.seviye.atladi.v1`, `motivasyon.seri.risk.v1`, `motivasyon.seri.bozuldu.v1`, `motivasyon.seri.kilometre_tasi.v1`, `motivasyon.rozet.kazanildi.v1`, `motivasyon.karakter.evrildi.v1`. Yükler [olaylar.md](olaylar.md)'dedir. Tüketicisi `bildirim`dir.

## Açık sorular (bu servis)

- Rozet adları, açıklamaları, eşikleri ve kozmetik tanımları gerçek içeriğe çevrildi (göç 0011). Proje sahibi bu içerik kararlarını Claude'a bıraktı (2026-12-09); ileride değiştirilebilir (aşağıda "İçerik kararları").
- `haftanin_yildizi.ogretmen_haftalik_limit` varsayılanı (3) ürün onayı bekler (orkestratör kararı: 3 kalsın).
- Net artışı referansı: öğrencinin aynı sınav türündeki önceki 3 denemesinin ortalaması ve 50 XP sınırı yalnızca net artışı bonusu için varsayıldı (toplam deneme XP'si en çok 60).
- `oyunlastirma.oku` izni öğretmene verilmedi (izin sözlüğü sürüm 7); öğretmen özeti şimdilik uçta rol + atama kapsamıyla açılıyor. Sözlüğe `ogretmen: oyunlastirma.oku = grup` eklenip sürüm artırılmalı.
- KVKK temizliği uygulandı (`kvkk.ts`, bkz. yukarıdaki not); `ortak.anonimlestir` yordamı yazılmadı (gerek kalmadı).

## Uygulama notları (paket M1, çekirdek)

Bu bölüm şemadan **bilinçli sapmaları** ve orkestratör/uygulama kararlarını gerekçesiyle listeler. Tüm değerler ayar tablolarındadır, sonradan değiştirilebilir.

### Seviye eğrisi (tohum 1..60)

Üretici: `services/motivasyon/src/seviye-egrisi.ts` (`pnpm --filter @kopru/motivasyon egri` tabloyu yazdırır); testler tablonun fonksiyonla aynı olduğunu, seviye başı maliyetin **kesin artan** olduğunu ve hedefleri denetler. Şemadaki `50·(n−1)²` hedefleri tutmuyordu: seviye 5 için 800 XP (haftalık ~393 XP ile ~14 gün), seviye 12 için 6.050 XP (~108 gün), seviye 40 için 76.050 XP (~7 yıl).

**"Düzenli çalışan öğrenci" varsayımları** (`services/motivasyon/src/duzenli-ogrenci.ts`, XP değerleri `xp_kurallari` tohumundan): haftada 3 ders (yoklama 20 + geri bildirim 2), 2 ödev (zamanında teslim 15 + onay 10), 5 gün × 3 plan görevi (5 XP, günlük tavan 40 altında), 5 gün × 30 dk odak (1 XP/dk, tavan 120 altında), 4 gün × (1 soru sorma 3 + 1 "anladım" 5), haftada 2 ders kaydı (5), iki haftada bir deneme (10 + ortalama 2 net artışı × 5), 5 gün × 3 günlük soru kaydı (2 XP, günlük tavan 10). **Haftalık 423 XP, günlük ortalama ~60,4 XP**, ilk gün XP'si 81. Günlük 300 genel tavanı bu modelin çok üstündedir.

**Eğri (göç 0011).** Önceki parçalı eğride seviye 12'ye geçişte maliyet düşüyordu (11→12: 470 XP, 12→13: 220 XP). Yeni eğri seviye başı maliyetle tanımlanır ve **hiçbir seviye bir öncekinden ucuz değildir**:

| Seviyeler | Seviye başı maliyet (XP) |
| --------- | ------------------------ |
| 1→5       | elle: 20, 40, 110, 210   |
| 5→25      | 362'den başlar, seviye başına +2 (en yavaş artan bant; 24→25: 400) |
| 25→40     | 430'dan başlar, seviye başına +68 (39→40: 1.382) |
| 40→60     | her seviye bir öncekinin %4 fazlası (efsane sonrası uzun kuyruk) |

Hedef karşılaştırması (düzenli öğrenci, günlük 60,4 XP; "önceki" göç 0004–0010 tohumu):

| Hedef               | Seviye | Toplam XP | Gün (yeni) | Gün (önceki eğri) | Şartname hedefi     | Sapma    |
| ------------------- | ------ | --------- | ---------- | ----------------- | ------------------- | -------- |
| İlk gün             | 3      | 60        | 1 (ilk gün XP'si 81) | 1       | ilk gün 2 seviye (→ seviye 3) | tutuyor  |
| İlk evrim (aşama 2) | 5      | 380       | 7          | 7                 | ilk hafta           | tutuyor  |
| 3. aşama            | 12     | 2.956     | 49         | 55                | ~2 ay (~60. gün)    | −11 gün (%18 erken) |
| 4. aşama            | 25     | 8.000     | 133        | 125               | dönem sonu ~4,5 ay (135. gün) | −2 gün (%1) |
| Efsane (aşama 5)    | 40     | 21.590    | 358        | 331               | bir yıl (365. gün)  | −7 gün (%2) |
| Üst sınır           | 60     | 64.260    | 1.064      | 947               |                     |          |

**Neden seviye 12 ~49. günde:** beş hedefi kesin artan tek maliyet dizisine sığdırmak matematiksel olarak mümkün değildir (5→12 aralığının ortalama maliyeti 12→25 aralığınınkinden büyük olmak zorunda kalırdı). Maliyet artış kısıtı altında seviye 12'nin en geç ulaşılabileceği nokta ~2.950–3.100 XP'dir (~49–51. gün); diğer iki hedef (25, 40) bunun karşılığında tam oturur. Seviye 12 yine "~2 ay"ın yakınındadır (7 hafta). Platform ayar uyarılarının referans günleri (`SEVIYE_HEDEFLERI`) yeni eğriye göre 7/49/133/357'dir.

**Mevcut öğrencilere etkisi.** `ogrenci_durumlari.seviye` saklanır ve yalnız yükselir (`seviyeKontrol`); göç 0011 bu sütuna ve XP'ye dokunmaz, **kimsenin seviyesi ya da karakter aşaması düşmez**. Eşikler 8–14 ve 29–34. seviyelerde düştüğü için (örn. seviye 12: 3.300 → 2.956) o seviyelere gelen öğrenciler daha erken atlar; 6–7, 15–28 ve 35–60. seviyelerde yükseldiği için (örn. seviye 25: 7.500 → 8.000, seviye 40: 20.000 → 21.590) o seviyelere sonradan gelenler biraz daha geç atlar. Saklı seviyesi yeni eşikten yüksek kalan öğrencide `seviye_baslangic_xp` toplam XP ile sınırlanır (ilerleme çubuğu negatif olmaz) ve çubuk bir sonraki eşiğe kadar dolar. Yeni eşik, saklı seviyenin altında kalan XP'yi yeniden hesaplayıp seviye düşürmez. Kozmetik koşulları değişti (aşağıda); yeni koşulu sağlayıp da kozmetiğe sahip olmayanlar sonraki seviye/rozet olayında açılır. Eşik değişiklikleri `yapilandirma_gecmisi`'ne (`tablo = 'seviyeler'`) yazılır.

### İçerik kararları: rozetler, kozmetikler, karakter adı (göç 0011, 2026-12-09)

**Karar sahibi:** proje sahibi bu içerik kararlarını Claude'a bıraktı (2026-12-09); ileride değiştirilebilir. Değerler tanım tablolarındadır (`rozet_tanimlari`, `kozmetik_tanimlari`, `seviyeler`); değişiklik yeni bir migration (ya da platform yöneticisi) ile yapılır ve her değişen satır `yapilandirma_gecmisi`'ne (`tablo`, `anahtar`, `once`, `sonra`, `neden`) yazılır. Göç 0011 yalnız ad, açıklama, eşik ve açılma koşulunu (kozmetiklerde ayrıca yeni `aciklama` sütununu) değiştirir; **kod, slot, kategori, kademe, nadirlik, sayaç kodu ve gizli bayrağı değişmez**, böylece kazanılmış rozetler ve kuşanılmış kozmetikler bozulmaz. Üslup: "sen" dili, olumlu ve cesaretlendirici; hiçbir rozet başkasıyla kıyaslamaz, kaçırılan güne ya da eksiğe değinmez (`docs/karakter/stil-rehberi.md`, şartname "Başkasıyla kıyaslayan rozet yok").

#### Rozet listesi (33 rozet, 5 kategori × bronz/gümüş/altın)

Her rozet bir sayaç eşiğidir. Gizli (`gizli=true`) olanlar kazanılana kadar listelenmez: `odak_altin`, `yildiz_*`. Eşikler "düzenli çalışan öğrenci" modeline (haftada 3 ders, 2 ödev, 5 gün × 30 dk odak, ~4 soru, 5 gün × ≥15 soru çözümü, 2 kayıt, iki haftada bir deneme) göre ayarlandı: bronz ~1–3 hafta, gümüş ~1–3 ay, altın ~6–12 ay. "Yaklaşık süre" bu modelin tahminidir.

| Kod | Ad | Açıklama | Sayaç | Eşik | Yaklaşık süre |
| --- | --- | --- | --- | --- | --- |
| `seri_bronz` | Bir Hafta Üst Üste | 7 gün üst üste çalıştın. Düzenin oturmaya başladı. | `en_uzun_seri` | 7 | 1 hafta |
| `seri_gumus` | Bir Ay Üst Üste | 30 gün üst üste çalıştın. Artık bu bir alışkanlık. | `en_uzun_seri` | 30 | 1 ay |
| `seri_altin` | Yüz Günlük Yolculuk | 100 gün üst üste çalıştın. Bu kararlılık takdire değer. | `en_uzun_seri` | 100 | 3,5 ay |
| `aktif_gun_bronz` | On Çalışma Günü | Toplam 10 gün çalıştın. Ara verdiğin günler bu sayıyı azaltmaz. | `toplam_aktif_gun` | 10 | 2 hafta |
| `aktif_gun_gumus` | Elli Çalışma Günü | Toplam 50 gün çalıştın. Emeğin birikiyor. | `toplam_aktif_gun` | 50 | 10 hafta |
| `aktif_gun_altin` | Bir Okul Yılı Emeği | Toplam 180 gün çalıştın; bir okul yılı kadar emek verdin. | `toplam_aktif_gun` | 180 | 36 hafta |
| `odev_bronz` | İlk Ödevler | 5 ödev teslim ettin. Güzel bir başlangıç. | `toplam_odev_teslim` | 5 | 2,5 hafta |
| `odev_gumus` | Ödev Düzeni | 25 ödev teslim ettin. Düzenli çalışıyorsun. | `toplam_odev_teslim` | 25 | 3 ay |
| `odev_altin` | Ödev Ustası | 75 ödev teslim ettin. Sorumluluk almayı biliyorsun. | `toplam_odev_teslim` | 75 | 8,5 ay |
| `odak_bronz` | Beş Saat Odak | Toplam 5 saat odaklandın. İlk adım atıldı. | `toplam_odak_dk` | 300 | 2 hafta |
| `odak_gumus` | Yirmi Beş Saat Odak | Toplam 25 saat odaklandın. Dikkatin güçleniyor. | `toplam_odak_dk` | 1.500 | 10 hafta |
| `odak_altin` (gizli) | Yüz Saat Odak | Toplam 100 saat odaklandın. Sabrın ve emeğin gerçekten etkileyici. | `toplam_odak_dk` | 6.000 | 40 hafta |
| `soru_cozum_bronz` | İki Yüz Soru | 200 soru çözdün. Pratik yaptıkça güçleniyorsun. | `toplam_cozulen_soru` | 200 | 3 hafta |
| `soru_cozum_gumus` | Bin Soru | 1.000 soru çözdün. Bol pratik, sağlam temel. | `toplam_cozulen_soru` | 1.000 | 3 ay |
| `soru_cozum_altin` | Dört Bin Soru | 4.000 soru çözdün. Gerçek bir soru çözücüsün. | `toplam_cozulen_soru` | 4.000 | 12 ay |
| `net_bronz` | İlk Adım Yukarı | Bir denemende önceki denemelerinden daha iyi yaptın. | `net_artisi_deneme` | 1 | 2–4 hafta |
| `net_gumus` | Gelişen Denemeler | 4 denemede önceki denemelerinden daha iyi yaptın. | `net_artisi_deneme` | 4 | 3 ay |
| `net_altin` | Sürekli Gelişim | 10 denemede önceki denemelerinden daha iyi yaptın. | `net_artisi_deneme` | 10 | 8 ay |
| `net_toplam_bronz` | On Net Yukarı | Denemelerinde toplam 10 net artırdın. | `toplam_net_artisi` | 10 | 3 ay |
| `net_toplam_gumus` | Otuz Net Yukarı | Denemelerinde toplam 30 net artırdın. | `toplam_net_artisi` | 30 | 8 ay |
| `net_toplam_altin` | Altmış Net Yukarı | Denemelerinde toplam 60 net artırdın. Emeğin sayıya dönüştü. | `toplam_net_artisi` | 60 | 15 ay |
| `merak_soru_bronz` | Meraklı | 3 soru sordun. Soru sormak öğrenmenin başlangıcıdır. | `toplam_soru` | 3 | 1 hafta |
| `merak_soru_gumus` | Soru Avcısı | 20 soru sordun. Merakın seni ileri taşıyor. | `toplam_soru` | 20 | 5 hafta |
| `merak_soru_altin` | Soru Ustası | 60 soru sordun. Merak ettikçe öğreniyorsun. | `toplam_soru` | 60 | 15 hafta |
| `merak_anladim_bronz` | Anladım! | 3 soruyu "anladım" diyerek tamamladın. | `toplam_anladim` | 3 | 1 hafta |
| `merak_anladim_gumus` | Bir Şey Öğrendim | 20 soruyu "anladım" diyerek tamamladın. | `toplam_anladim` | 20 | 5 hafta |
| `merak_anladim_altin` | Taşlar Yerine Oturdu | 60 soruyu "anladım" diyerek tamamladın. | `toplam_anladim` | 60 | 15 hafta |
| `merak_kayit_bronz` | Tekrar İzleyen | 3 ders kaydını izledin. | `toplam_kayit_izleme` | 3 | 1,5 hafta |
| `merak_kayit_gumus` | Kayıt Takipçisi | 15 ders kaydını izledin. | `toplam_kayit_izleme` | 15 | 7,5 hafta |
| `merak_kayit_altin` | Tekrar Ustası | 50 ders kaydını izledin. Tekrar, öğrenmenin anahtarı. | `toplam_kayit_izleme` | 50 | 25 hafta |
| `yildiz_bronz` (gizli) | Haftanın Yıldızı | Öğretmenin seni haftanın yıldızı seçti. | `haftanin_yildizi` | 1 | öğretmene bağlı |
| `yildiz_gumus` (gizli) | Üç Kez Yıldız | Öğretmenin seni 3 kez haftanın yıldızı seçti. | `haftanin_yildizi` | 3 | öğretmene bağlı |
| `yildiz_altin` (gizli) | Parlayan Yıldız | Öğretmenin seni 10 kez haftanın yıldızı seçti. | `haftanin_yildizi` | 10 | öğretmene bağlı |

Önceki yer tutucudan değişen eşikler: `aktif_gun_altin` 150 → 180 (bir okul yılı), `odev_altin` 100 → 75, `soru_cozum_*` 100/500/2.000 → 200/1.000/4.000 (sayaç ödev ve günlük soru kaydı sorularını sayar; düzenli öğrencide haftada ≥ 75 soru), `net_artisi_deneme` 1/5/15 → 1/4/10, `toplam_net_artisi` 10/50/150 → 10/30/60 (yalnız artışlar sayılır; iki haftada bir denemede 150 net bir yıla sığmazdı), `merak_soru_*` ve `merak_anladim_*` 3/15/50 → 3/20/60. Diğerleri aynı kaldı (seri 7/30/100, aktif gün 10/50, ödev 5/25, odak 300/1.500/6.000, kayıt 3/15/50, yıldız 1/3/10). **Mevcut öğrenciler:** rozet bir kez kazanılır ve geri alınmaz; daha önce kazanılmış rozet eşik yükselse de kalır. Eşiği düşen rozetler, sayaç değeri yeni eşiği geçmişse o sayacı güncelleyen sonraki olayda kazanılır; eşiği yükselenler yeni eşikle değerlendirilir. Sayaç değerlerine dokunulmaz.

Ek sayaçlar: `toplam_yoklama` (rozeti yok; yoklama etkin duruma göre artar/azalır), `toplam_deneme`.

#### Kozmetik listesi (12; kod, slot ve ad sabit, çizimler başka bir iş kolunda hazırlanıyor)

Gerçek parayla satılmaz; yalnız seviye, rozet ya da seri ile açılır. Düzenli öğrencide yaklaşık ilerleme: 1. gün Orman, 3. gün Kasket, 7. gün Yuvarlak Gözlük, ~3. hafta Kitap, 14. gün Atkı, 30. gün Gece Gökyüzü ve ~5. hafta Bilgin Gözlüğü, 60. gün Gümüş Çerçeve, ~100. gün Mezuniyet Şapkası (seviye 20) ve Taç (100 gün seri), 365. gün Altın Çerçeve. Yıldızlı Arka Plan öğretmenin seçimiyle (özel). Nadirlik değişmedi; açılma süresiyle uyumludur (yaygın ≤ ~3 hafta, nadir ≤ ~4 ay, efsanevi ≥ 100 gün seri ya da öğretmen seçimi).

| Kod | Slot | Ad | Nadirlik | Açılma koşulu | Açıklama |
| --- | --- | --- | --- | --- | --- |
| `arka_plan_orman` | arka_plan | Orman | yaygın | seviye 3 (önceden 5) | Sakin, yemyeşil bir orman manzarası. İlk seviyelerde seni karşılar. |
| `sapka_kasket` | sapka | Kasket | yaygın | seri 3 | Her gün takabileceğin rahat bir kasket. 3 gün üst üste çalışınca açılır. |
| `gozluk_yuvarlak` | gozluk | Yuvarlak Gözlük | yaygın | seri 7 | Yuvarlak çerçeveli, sevimli bir gözlük. 7 gün üst üste çalışınca açılır. |
| `aksesuar_kitap` | aksesuar | Kitap | yaygın | rozet `odev_bronz` | Koltuğunun altında taşıdığı kalın bir kitap. İlk ödevlerini teslim edince açılır. |
| `aksesuar_atki` | aksesuar | Atkı | nadir | seri 14 | Soğuk günlerde sarınacak yumuşak bir atkı. 14 gün üst üste çalışınca açılır. |
| `arka_plan_gece` | arka_plan | Gece Gökyüzü | nadir | seri 30 | Yıldızlarla dolu sakin bir gece gökyüzü. 30 gün üst üste çalışınca açılır. |
| `gozluk_bilgin` | gozluk | Bilgin Gözlüğü | nadir | rozet `merak_soru_gumus` | Her şeyi merak eden birinin gözlüğü. Sorular sordukça açılır. |
| `cerceve_gumus` | cerceve | Gümüş Çerçeve | nadir | seri 60 | Karakterini çevreleyen parlak gümüş bir çerçeve. 60 gün üst üste çalışınca açılır. |
| `sapka_mezuniyet` | sapka | Mezuniyet Şapkası | nadir | seviye 20 (önceden 10) | Emeğin karşılığı bir mezuniyet şapkası. Seviye 20'ye ulaşınca açılır. |
| `sapka_tac` | sapka | Taç | efsanevi | seri 100 | Yüz günlük kararlılığın tacı. 100 gün üst üste çalışınca açılır. |
| `arka_plan_yildiz` | arka_plan | Yıldızlı Arka Plan | efsanevi | rozet `yildiz_bronz` | Öğretmenin seni haftanın yıldızı seçince açılan, ışıl ışıl bir gökyüzü. |
| `cerceve_altin` | cerceve | Altın Çerçeve | efsanevi | seri 365 | Bir yıl boyunca vazgeçmeyenlerin altın çerçevesi. 365 gün üst üste çalışınca açılır. |

`aciklama` yeni sütun (göç 0011); `/karakter/kozmetikler` yanıtında `aciklama` döner (`KozmetikSema`) ve web/mobil kostüm dolabında kısa ikincil metin olarak gösterilir. **Mevcut öğrenciler:** sahip olunan ve kuşanılan kozmetikler korunur; koşulu gevşeyenler (`arka_plan_orman`: seviye 3) sonraki seviye ya da rozet olayında açılır; koşulu sıkılaşanlar (`sapka_mezuniyet`: seviye 10 → 20) zaten sahip olanlardan geri alınmaz.

#### Karakter adı süzgeci

`services/motivasyon/src/karakter-ad.ts` (mantık) ve `karakter-ad-liste.ts` (listeler; genişletme yalnız bu dosyada). Biçim: kırpılmış 1–24 karakter, yalnız harf/rakam/tek boşluk, aynı sözcükte Latin ile Kiril/Yunan harfi karışık olamaz (aksi 422 `karakter_adi_uygunsuz`, `neden: bicim`). Yasaklı ad (`neden: yasakli`):

- **Kişisel veri deseni:** adda toplam ≥ 7 rakam (telefon, TC kimlik, IBAN) ya da `1488`; e-posta ve iletişim ipuçları (`gmail`, `hotmail`, `outlook`, `yahoo`, `icloud`, `yandex`, `protonmail`, `instagram`, `whatsapp`, `snapchat`, `telegram`, `tiktok`, `facebook`, `discord`, `noktacom`, `dotcom`, `http`, `www`). `@` ve nokta biçim denetiminde zaten reddedilir.
- **Kategoriler:** küfür, cinsellik ve hakaret (Türkçe ve yaygın İngilizce), nefret söylemi ve ayrımcı sözcükler, şiddet ve kendine zarar, terör örgütleri, tarihî suçlular (Hitler, Himmler, Goebbels, Mussolini, Pol Pot, Bin Ladin, Breivik...), güncel siyasi figürler (ayırt edici soyad ya da ad-soyad), kişisel veri ve iletişim.
- **Atlatmaya dayanıklılık:** Türkçe büyük/küçük harf (`İ/ı/I/i`), aksan ve Türkçe harfler (`ş→s`, `ç→c`...), Latin'e benzeyen Kiril/Yunan harfler, rakamla harf (`0→o 1→i 3→e 4→a 5→s 7→t`, ayrıca `1→l`), rakamı silme ya da ayraç sayma (`a1m2k`, `amk123`), harf tekrarı (`siiiktir`, `yarrak`→`yarak`), boşluk ve tek harfli parçaları birleştirme (`o r o s p u`, `A M K`), `BüyükHarfleBitişik` yazım (`SiktirGit`).
- **Scunthorpe önlemi (üç kademe):** `KELIME`: kısa ya da masum sözcükle çakışan kökler (`sik`, `got`, `bok`, `pic`, `yarak`, `shit`, `dick`, `cock`, `cunt`, `erdogan`...) yalnız **tam kelime** olarak; `PARCA`: en az 4 harfli ve masum sözcüğün içinde geçme ihtimali ihmal edilebilir kökler birleşik adın **içinde** (`orospu`, `siktir`, `hitler`...); `SADECE_RAKAMLI`: yalnız rakamla yazıldığında yasak (`am1na`; `Amina` yaygın bir ad olduğu için rakamsız yazımı serbest). `MASUM` istisna sözcükler (`Niger`, `Nigeria`). `karakter-ad.test.ts` 230'dan fazla durum içerir: `Sikke`, `Basik`, `Kamkat`, `Amasya`, `Kayarak`, `Uyarak`, `Beşiktaş`, `Hancock`, `Cockpit`, `Scunthorpe`, `Trumpet`, `Disputing`, `Reşit`, `Amina Koyuncu` ve yaygın Türkçe adlar reddedilmez; listenin her girdisi kendi başına reddedilir.
- **Bilinen sınırlar:** süzgeç sezgiseldir; harf ya da büyük/küçük harf ipucu vermeyen bitişik yazımlar ("xxamkxx" gibi kısa küfürler) ve bilinmeyen yeni argo yakalanmaz. Yanlış reddedilen masum ad olursa listeden çıkarılır ya da `MASUM`'a eklenir. Siyasi figür listesi bilinçli olarak dardır; `Erdoğan`, `Bahçeli` gibi tek sözcük soyadlar tam kelime olarak reddedilir ve gerçek soyadı bu olan öğrenci başka bir ad seçer.

### Şemadan sapmalar ve ek tablolar

- **`kod` doğal anahtar** (`xp_kurallari`, `xp_tavanlari`, `rozet_tanimlari`, `kozmetik_tanimlari`, `karakter_turleri` vb.): `id uuid` profili yerine metin PK; FK'ler koda bağlanır.
- **Kopya tabloları `surum` yerine (`son_olay_at`, `son_olay_id`)**: olay zarfında özne sürümü yok. `kurum_kopyalari`'nda `ad` saklanmaz (gereksiz kişisel veri riski), `tur` saklanır.
- **`xp_hareketleri.olusma_at`** (tetikleyen olayın zamanı) eklendi: `created_at` işleme zamanıdır, `gun` olay zamanından hesaplanır.
- **`ogrenci_durumlari.hafta_baslangic`** eklendi: `bu_hafta_xp`'in haftası. XP yazımı hafta değişmişse sıfırlayıp yazar (eski haftanın gecikmiş olayı yeni haftaya eklenmez); haftalık iş (10 dakikada bir, Pazartesi 04:00'ü geçmiş kurumlar için) sıfırlar ve idempotenttir.
- **`xp_ozne_durumlari`** (yeni tablo): yoklama (`geldi`/`gec` mi) ve plan görevi (tamam mı) gibi durumu değişen öznelerin son işlenen sürümü/zamanı ve "etkin" durumu. Eski olayı yok saymak (yoklama: `yoklama_surumu`, plan: `occurredAt`), sayaçları XP tavanından bağımsız doğru tutmak (`toplam_yoklama`; `plan_gorevi_sayisi` tamamlanan günden azalır) ve şüpheli örüntü sayımı için gerekli. Ayrıca soru, "anladım", kayıt izleme ve ödev teslim ödülü/sayaçları özne başına bir kez çalışır. `baglam_id` (göç 0010): öznenin üst kaydı; yoklamada `ders_id`. Ders iptal edilince (`ders.ders.degisti`, `iptal_edildi`) o derse bağlı etkin yoklama özneleri etkisizleşir, `ders_iptal` nedenli ters kayıt yazılır ve `toplam_yoklama` azalır.
- `seri_gunleri`, `seri_duraklatmalari`, `haftanin_yildizlari`, `odak_oturumlari`, karakter ve kozmetik tabloları şemadaki gibidir; **mantıkları yok**, yalnız tablolar (sonraki paketler migration eklemeden çalışsın diye).
- `rozet_tanimlari.kademe`, `rozet_tanimlari.kategori` listesi ve `kozmetik_tanimlari.acilma_kosulu` CHECK'i eklendi. Yapılandırma tabloları `motivasyon_app`'e salt okunurdur (değişiklik `motivasyon_sistem` ile).
- `btree_gist` uzantısı migration bootstrap'inde etkinleştirilir (`seri_duraklatmalari` EXCLUDE).
- `xp_hareketleri` bölümlenmedi (eşik 20 milyon satır; README kuralı).

### XP tüketicisi kuralları (uygulanan)

- **Gün** = `((occurredAt AT TIME ZONE kurum.saat_dilimi) − 4 saat)::date`; kurum kopyası yoksa `Europe/Istanbul`.
- **Modül/kurum çözümlemesi**: kurum durumu `aktif` değilse veya `oyunlastirma` modülü kurum > kademe > grup düzeyinde kapalıysa olay işlenir ama XP yazılmaz, `pasif_olay_sayisi` artar (sayaç/rozet/aktivite de işlenmez; `deneme_gecmisi` modül kapalıyken de tutulur). Grup bağlamı olan olayda (yoklama, kayıt izleme) o grup; olmayanda öğrencinin o günkü etkin grupları: **tümü kapalıysa** kapalı (grubu olmayan öğrenci yalnız kurum ve öğrencinin kademesine bakar). Kopya yoksa modül açık. `uyelik_kopyası` var ve (rol ≠ `ogrenci` ya da durum ≠ `aktif`) ise olay tümüyle yok sayılır; kopya yoksa öğrenci etkin sayılır.
- **Tavan**: öğrenci başına `pg_advisory_xact_lock`; kuralın grup tavanı ve (tabiyse) `genel`; `verilecek = min(ham, kalanlar)`; kırpılmışsa `kismi=true`; 0 ise satır yok. Ters kayıt orijinal günün sayaçlarından (en az 0) düşer.
- **Net artışı**: `floor(artış × 5)` (numeric, SQL'de), deneme başına en çok 50; önceki en son 3 deneme (aynı `kural_kodu`, `sinav_tarihi` ≤ bu denemenin tarihi) ortalaması, yoksa artış 0. Düşüşte 0.
- **Geç teslim**: `floor(15 × 0,50) = 7`. Yeniden teslimde (bayrak ya da ikinci kez) XP ve sayaç yok.
- **Şüpheli örüntü (günlük soru)**: aynı öğrencinin `motivasyon_ayarlari['supheli.gunluk_soru_pencere_sn']` (600) saniye içindeki etkin kayıtlarının toplam sorusu (`xp_ozne_durumlari.miktar`, bu kayıt dahil) `['supheli.gunluk_soru_esik']` (150) değerinden **fazlaysa** yeni/düzeltilen kayıt XP almaz (sayaç yine artar). Ayarlanabilir. Kayıt `xp_ozne_durumlari` öznesidir (`kayit_surumu` ile eski olay atılır): kazanımdan çıkınca (silme ya da soru sayısının eşiğin altına düşmesi) `gunluk_soru_silindi`/`gunluk_soru_degisti` nedenli ters kayıt yazılır, tekrar eşiğe çıkınca yeni özne sürümüyle verilir. `ogrenci_gunluk_aktivite`/seri etkilenmez (seri koşulları ayrı pakettedir).
- **Şüpheli örüntü**: aynı öğrencinin `motivasyon_ayarlari['supheli.plan_gorevi_pencere_sn']` (60) saniye içinde `['supheli.plan_gorevi_esik']` (10) değerinden **fazla** plan görevini tamamlaması: o tamamlama XP almaz (aktivite sayacı artar). Ayarlanabilir.
- **Seviye**: `seviye = max(seviye, hedef)`; ters kayıt seviyeyi/aşamayı düşürmez; çoklu seviye atlayışı tek olay (`eski_seviye` → `yeni_seviye`). Karakter varsa aşama yükselince `karakter.evrildi`; seviye/rozet sonrası kozmetikler açılır.
- **Rozet**: sayaç eşiği geçilince `ogrenci_rozetleri` + `motivasyon.rozet.kazanildi.v1` (tek kez).
- Seri paketi için yeniden kullanılabilir yardımcılar: `aktiviteArtir`, `sayacArtir`, `sayacEnAz`, `rozetleriDegerlendir`, `kozmetikleriAc`, `durumuGarantile`, `ogrenciKilitle`, `xpKazan` (`services/motivasyon/src/xp-cekirdek.ts`, `ortak.ts`).

### Okuma uçları

`GET /v1/motivasyon/kurumlar/{kurum_id}/benim` (rol `ogrenci`) ve `GET .../ogrenciler/{ogrenci_id}/ozet` (aynı gövde; öğrenci kendini, `sahip`/`yonetici` kurumdakini, `ogretmen` atama + grup üyeliği kopyalarıyla atandığı gruptakini görür, kapsam dışı 404; veli 403). Kurum yolu JWT'deki kurumla uyuşmazsa 403. Modül kapalıysa `403 modul_kapali`. Gizli rozetler kazanılana kadar yok. Şema: `packages/contracts/src/motivasyon/api.ts`.

## Uygulama notları (paket M2, seri)

Kod: `services/motivasyon/src/{seri,seri-isleri,seri-yollari,seri-komut}.ts`; API şemaları `packages/contracts/src/motivasyon/seri.ts`. Migration eklenmedi.

### Algoritma

- **Aktif gün:** aktivite sayacı artan olay (plan görevi tamam, ödev teslimi, "anladım"; odak paketi de `seriDegerlendir`'i çağırmalı) aynı işlemde `seriDegerlendir(tx, b)` çağırır. Gün (olayın `occurredAt`'inden, kurum saatiyle 04:00 kuralı) eşiklerden birini sağlıyorsa `seri_gunleri`ne `aktif` yazılır (`ON CONFLICT`: yalnız `kacirildi` yükselir), `toplam_aktif_gun` +1, seri yeniden türetilir. Geç eşlenen geçmiş gün doğru güne yazılır. Seri satırı ilk aktif günde açılır (`dondurma_son_hafta`/`onarim_son_ay` o dönemdir: ilk dondurma sonraki Pazartesi gelir).
- **Türetme** (`zincirOlc`): kaydı olan günlerde `kacirildi` dışındakilerin ardışık adası; en son kayıtlı günde biten ada sayılır (`aktif`/`onarim` sayılır, `dondurma`/`duraklatma` zinciri korur). Kaydı olmayan gün zinciri kırar; değerlendirilmemiş son günler kırmaz. `en_uzun_seri` azalmaz. Bozulma bilgisi (`bozulan_*`, `onarim_bitis_at`) kaçırılan gün artık `kacirildi` değilse temizlenir.
- **Kilometre taşı:** ulaşılan en yüksek taş `ogrenci_sayaclari['seri_kilometre_tasi']`'nda; yalnız ondan büyük yeni taşlar için olay (seri bozulup yeniden 3 olsa da tekrar yok). `en_uzun_seri` rozet sayacı ve kozmetikler güncellenir.
- **Gece işi** (`seriGeceIsi`, worker 5 dakikada bir; kurum saatiyle 04:10'dan sonra): `seri > 0` olan öğrencinin kaydı olmayan günlerini (son 60 gün) eskiden yeniye değerlendirir. Her gün için önce hak yenileme (o günü izleyen günün Pazartesi tahakkuku, ayın ilk günü onarım hakkı; `dondurma_son_hafta`/`onarim_son_ay` ile idempotent, kaçırılan hafta kadar birikir, en çok 2), sonra: eşik sağlanmışsa `aktif` → önceki zincir 0 ise kayıt açılmaz → grup duraklatması / kapalı modül / askıdaki kurum ise `duraklatma` → dondurma stoğu varsa `dondurma` → ertesi gün zaten 2 kat hedefse doğrudan `onarim` → aksi halde `kacirildi` + `bozuldu` olayı (yalnız seri > 0 iken, tek kez). Öğrenci başına ayrı işlem ve `ogrenciKilitle`: iki worker aynı anda çalışsa da tek sonuç. Etkin olmayan üyelik kopyası (rol ≠ öğrenci ya da durum ≠ aktif) atlanır.
- **Onarım:** kaçırılan günü izleyen gün (`bozulan_gun + 1`; pencere gün ile ölçülür, çevrimdışı geç eşlenen iş de kabul) aktivite 2 kat hedefe ulaşırsa kaçırılan gün `onarim`, hak 0.
- **Risk işi** (`seriRiskIsi`, 5 dakikada bir): kurum saatinde `seri.risk_saati` (varsayılan **20**, 4–23; `motivasyon_ayarlari`'nda satır yoksa kodun varsayılanı) ile ertesi 04:00 arası; `mevcut_seri >= 3`, bugün `aktif` değil, duraklatma/kapalı modül yok. Gün başına bir kez: `ogrenci_sayaclari['seri_risk_gun']` o günün numarasını (1970-01-01'den gün) tutar, ilk yazan olayı üretir.
- **Uçlar:** `GET .../benim/seri`; `POST/GET /v1/motivasyon/kurumlar/{kurum_id}/gruplar/{grup_id}/seri-duraklatmalari`, `DELETE .../{duraklatma_id}`. Duraklatma izni sözlükte olmadığından `oyunlastirma.oku` kapsamından türetildi: kurum kapsamı (sahip/yönetici) her grup, grup kapsamı (öğretmen) yalnız `atama_kopyalari`'nda aktif atandığı grup; öğrenci/veli 403. Başlangıç geçmiş gün olamaz (422), en çok 31 gün (422), çakışma 409, zaten iptalse DELETE 404. İptal yalnız henüz değerlendirilmemiş günleri etkiler.

### Şemadan sapmalar ve kararlar

- Risk saati 21:00 yerine şartnamedeki **20:00**, `seri.risk_saati` ile değişir (şema ve `olaylar.md` güncellendi).
- Seri 0 iken (korunacak zincir yok) gün kaydı açılmaz ve dondurma harcanmaz; takvimde `yok` görünür.
- Kapalı modül/askıdaki kurum günleri `duraklatma` yazılır (yeniden açılınca geçmiş gün cezası olmasın).
- `dondurma`/`duraklatma` günü sonradan `aktif` olmaz (şema kuralı); o gün sayılmaz.
- Dev/test: `tsx src/seri-komut.ts gece|risk <ISO>` işi verilen anda çalıştırır (`NODE_ENV=production`'da reddeder).

### Bilinen eksikler

- Kesinti sonrası boşluk taraması 60 günle sınırlı; gece işi adayları son 3 gündeki boşluklarla seçilir.
- Odak paketi `seriDegerlendir`'i `odak_sn` güncellemesinden sonra çağırmalıdır; çağırmazsa gece işi eşiği sağlayan günü yine `aktif` yazar (kilometre taşı/rozet gecikir).

## Uygulama notları (paket M3: odak, haftanın yıldızı, karakter)

Şemalar `packages/contracts/src/motivasyon/odak-karakter.ts`; kod `services/motivasyon/src/{odak,yildiz,karakter}*.ts`. Migration eklenmedi. Tüm uçlar `/v1/motivasyon/kurumlar/{kurum_id}/...` altındadır, yol kurumu JWT'deki kurumla uyuşmazsa 403; `oyunlastirma` kapalıysa (ya da kurum aktif değilse) 403 `modul_kapali`. Yazma kararları izin sözlüğündendir (**sürüm 13**, `oyunlastirma.yaz`: yalnız öğrenci `kendi`; `oyunlastirma.yildiz.ver` ve `oyunlastirma.seri.duraklat`: öğretmen `grup`, sahip/yönetici `kurum`). Önceki rol + kapsam kararıyla birebir aynı sonucu verir (`vitrin.test.ts` matrisi ve `scripts/vitrin-akisi.sh` kanıtlar); sahip/yönetici/öğretmen/veli öğrenci yazma uçlarında, öğrenci/veli yıldız ve duraklatmada `403 izin_yok` alır.

### Uçlar

| Yöntem | Yol | Rol / kapsam | Açıklama |
| --- | --- | --- | --- |
| POST | `/odak-oturumlari` | öğrenci (kendi) | Başlat. `istemci_id` ile idempotent (201 yeni, 200 aynı oturum). Başka açık oturum varsa 409 `acik_oturum_var` (`details.oturum`) |
| GET | `/odak-oturumlari/acik` | öğrenci | Devam eden oturum (`oturum: null` olabilir; 6 saati geçen sayılmaz) |
| GET | `/odak-oturumlari?limit=` | öğrenci | Son oturumlar |
| POST | `/odak-oturumlari/{istemci_id}/bitir` | öğrenci | `tamam`/`yarida`, isteğe bağlı `bitis_at`; tekrar bitirme etkisiz |
| POST | `/haftanin-yildizlari` | öğretmen (atandığı grup), yönetici/sahip (kurum) | Yıldız ver; 409 `haftanin_yildizi_verilmis`, 409 `haftalik_limit_asildi`; kapsam dışı 404 |
| GET | `/haftanin-yildizlari/verdiklerim` | öğretmen, yönetici, sahip | Bu haftaki yıldızlar, `limit`/`kalan` (yönetici için null) |
| GET | `/ogrenciler/{id}/haftanin-yildizlari` | öğrenci kendi, öğretmen grup, yönetici kurum | Alınan yıldızlar |
| GET | `/karakter/turler` | öğrenci | Tür ve aşama tanımları |
| GET / POST | `/karakter` | öğrenci | Benim karakterim / ilk seçim (`tur_kodu`, `ad`) |
| PATCH | `/karakter/tur`, `/karakter/ad` | öğrenci | Tür tek sefer (409 `tur_degistirme_hakki_yok`), ad sınırsız |
| GET | `/karakter/kozmetikler` | öğrenci | Tüm kozmetikler (`ad`, `aciklama`, `nadirlik`), sahiplik, kuşanım, açılma koşulu (rozet adıyla) |
| PUT / DELETE | `/karakter/kusanimlar/{slot}` | öğrenci | Kuşan / çıkar |
| PUT | `/benim/rozet-vitrini` | öğrenci (`oyunlastirma.yaz`) | Vitrinin tamamı `{ rozet_kodlari: [...] }` (sıra önemli, en çok 3, boş dizi vitrini boşaltır). Kazanılmamış rozet 422 `rozet_kazanilmamis`; tekrar eden kod ya da 3'ten fazlası 400; idempotent. Yanıt `{ vitrin }` |

### Odak kuralları

- `mod`: `25_5` (25 dk), `50_10` (50 dk), `serbest` (`planlanan_dk` 5-180 zorunlu). Mod saklanmaz, yalnız `planlanan_dk` belirler.
- `baslangic_at` (çevrimdışı başlatma) isteğe bağlı: gelecekte (2 dk sapma payı) ya da 24 saatten eski olamaz (422 `baslangic_gecersiz`).
- Süre: `gerceklesen_sn = LEAST(bitis - baslangic, planlanan_dk*60 + 60, 10800)`. İstemcinin `bitis_at` değeri `[baslangic, şimdi]` aralığına **sıkıştırılır** (reddedilmez).
- XP: `tamam` ya da `yarida` ve `gerceklesen_sn >= 60` ise `odak_oturumu` kuralı `floor(sn/60)` (`odak` tavanı 120). `kaynak_olay_id` = UUIDv5(`odak:{oturum_id}`). `odak_sn` aktivite sayacı (gün = bitiş zamanının günü) ve `toplam_odak_dk` + rozet değerlendirmesi XP tavanından bağımsız artar.
- **Doğrulanmamış süre (hile koruması, migration `0006_odak_karakter.sql`):** `odak_oturumlari.sunucu_gordu_at` başlat isteğinin ulaştığı andır. `baslangic_at` ile `sunucu_gordu_at` arasındaki süre (2 dk saat kayması payı düşülür) doğrulanamaz; öğrenci başına, bitiş gününde en çok `motivasyon_ayarlari['odak.dogrulanmamis_gunluk_azami_dk']` (30) kadarı XP'ye, `odak_sn` aktivitesine ve `toplam_odak_dk` sayacına girer. Süre üst sınırı (`planlanan*60+60`, 3 saat) önce doğrulanmamış kısımdan keser. Sayılan/sayılmayan süre oturumda (`dogrulanmamis_sayilan_sn`, `dogrulanmamis_sayilmayan_sn`, `dogrulanmamis_gun`) saklanır ve `kazanim` içinde döner; günlük kullanım aynı öğrenci kilidi altında toplanır. Aşan kısım oturumun `gerceklesen_sn`'inde görünür ama XP/aktivite/rozete girmez. Çevrimiçi başlatılan oturum tamamen doğrulanmıştır. En çok 30 dk + 2 dk kayma payı XP alınabilir.
- Kapanmış oturumu yeniden bitirmek hiçbir şeyi değiştirmez; yanıttaki `kazanim.xp` defterdeki toplamdır.
- Aynı öğrenci için işlemler `ogrenciKilitle` ile sıralanır.
- Altı saati geçen `devam` oturumlar worker işiyle (10 dakikada bir) ve yeni oturum başlatılırken `yarida` yapılır: `bitis_at = baslangic_at + planlanan_dk`, `gerceklesen_sn = 0` (doğrulanmamış süreye XP verilmez; şemadaki "yarida ve >= 60 sn" kuralı yalnız istemcinin bildirdiği bitişlere uygulanır).
- `plan_gorev_id` yalnız saklanır; plan görevine "gerçekleşen" yazımı api'ye ayrıca gönderilir.

### Haftanın yıldızı

Hafta Pazartesi 04:00 (kurum saati). Öğretmen için sayım `pg_advisory_xact_lock(727004, öğretmen)` altında; öğrenci kilidi sonra alınır (sıra sabit). 50 XP `haftanin_yildizi` kuralı (tavandan muaf), `haftanin_yildizi` sayacı +1, rozet değerlendirmesi (`yildiz_bronz` gizli rozet; kozmetik `arka_plan_yildiz` açılır). Öğretmen yalnız aktif atandığı grupta aktif üye olan öğrenciye verir (`atama_kopyalari` + `grup_uyesi_kopyalari`, tarih aralıkları bugünü içermeli); yönetici/sahip grup üyeliğini doğrular, haftalık sınır uygulanmaz. Kapsam dışı ve bilinmeyen öğrenci aynı 404'tür. Olay yazılmaz.

### Karakter

- Aşama seçimde mevcut seviyeden hesaplanır; sonrasını XP işleyicisi evrimleştirir. Tür değişiminde aşama ve kuşanımlar korunur, `tur_degistirme_hakki` 0 olur.
- Ad süzgeci (`karakter-ad.ts`): kırpılmış 1-24 karakter, yalnız harf/rakam/tek boşluk (aksi 422 `karakter_adi_uygunsuz`); küçük harfe, aksansız ASCII'ye, leet rakamlara ve harf tekrarına indirgenmiş ad kapsamlı bir yasaklı listeyle (küfür, nefret, şiddet, terör, siyasi figür, tarihî suçlu, kişisel veri) taranır; ayrıntı ve Scunthorpe önlemi "İçerik kararları" bölümünde (göç 0011 ile genişletildi; moderasyonla genişletilir).
- Kuşan: karakter seçilmemişse 422 `karakter_secilmemis`; sahip olunmayan (ya da bilinmeyen) kozmetik 422 `kozmetik_sahip_degil`; slot uyuşmazlığı 422 `kozmetik_slot_uyusmuyor`. Çıkarma boş slot için de başarılıdır.
- `benim.karakter` zaten kuşanımları içerir (çekirdekte); `tur_degistirme_hakki` gibi ek alanlar `GET /karakter`'dedir.
- Betik: `services/motivasyon/scripts/odak-karakter-akisi.sh`.

## Platform ayarları (paket P3: XP kuralları ve tavanların platformdan yönetimi)

Kod: `services/motivasyon/src/{platform-ayar,platform-yollari,platform-yetki}.ts`; migration `0007_platform_ayarlari.sql`; API şemaları `packages/contracts/src/motivasyon/platform.ts`; betik `services/motivasyon/scripts/motivasyon-ayar-akisi.sh`.

### Veri modeli

- **Geçerli değerler** `xp_kurallari` (`xp`, `olay_basi_ust_sinir`, `gec_carpani`, `aktif`) ve `xp_tavanlari` (`gunluk_ust_sinir`) tablolarında kalır; XP işleyicisi her olay işleminde buradan okurken **önbellek yoktur**, bu yüzden değişiklik herhangi bir worker'da bir sonraki olay işleminde etkilidir (gecikme yok). Yapısal alanlar (`olay_turu`, `kosul`, `birim`, `tavan_grubu`, `genel_tavana_tabi`) platformdan değişmez.
- **`motivasyon.platform_ayar_surumleri`** (yeni, global, kiracısız, RLS yok, yalnızca ekleme): `id uuid PK`, `surum int UNIQUE` (1'den, ardışık), `degerler jsonb` (tam kopya: `{"kurallar": {kod: {xp, olay_basi_ust_sinir, gec_carpani, aktif}}, "tavanlar": {kod: sayı}}`), `onceki_surum`, `geri_alinan_surum` (FK, geri almada hedef), `degistiren_kullanici_id uuid NULL` (tohum: boş), `neden text NOT NULL` (1..500), `uyarilar jsonb`, `created_at`. Surum 1 = tohum. `UPDATE/DELETE` tetikleyiciyle engellenir; `motivasyon_app` yazamaz, `motivasyon_sistem` yalnız ekler. Kişisel veri ve `kurum_id` içermez.
- Her değişiklik ayrıca anahtar bazında `yapilandirma_gecmisi`ne (`tablo`, `anahtar`, `once`, `sonra`, kullanıcı, neden) yazılır; ikisi ve ayar uygulaması tek işlemde, global advisory kilidi altındadır (eş zamanlı iki değişiklik sıralanır, surumler benzersiz). Servis `api` veritabanına dokunmaz; denetim bu servisin kendi tablolarındadır.

### Uçlar (`/platform/motivasyon/ayarlar`)

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/platform/motivasyon/ayarlar?limit=` | `gecerli` (`surum`, `degerler`) ve `gecmis` (yeniden eskiye, varsayılan 20) |
| PUT | `/platform/motivasyon/ayarlar` | Kısmi değişiklik (`kurallar`, `tavanlar`) + zorunlu `neden` (3..500) + isteğe bağlı `beklenen_surum`; yeni sürümü döner (`uyarilar` dahil) |
| POST | `/platform/motivasyon/ayarlar/geri-al` | `{surum, neden}`: eski sürümün değerleriyle **yeni** sürüm (201); geçmiş silinmez |

Yetki (`platformYoneticisiGerekli`, tek fonksiyon): JWT'de `plat = yonetici`; `imp` (taklit) varsa 403 `taklit_salt_okunur`; `plat` yok/`destek` 403 `izin_yok`; **`plat_2fa_exp` claim'i (epoch sn) yok ya da geçmişse 403 `ikinci_adim_gerekli`** (api yalnız oturumda taze iki adımlı doğrulama varsa koyar; istemci `/platform/ikinci-adim/onayla|dogrula` sonrası `POST /auth/token` ile yeni belirteç alır); istemci IP'si `PLATFORM_IP_IZINLI` (IP ya da CIDR listesi; boşsa geliştirmede açık, `NODE_ENV=production`'da herkes 403) listesinde değilse 403. Belirteç kurumsuz olabilir; JWT doğrulayıcı `allowNoKurum` ile kurulur (kurum uçları kurumsuz belirteci zaten 403 `kurum_gerekli` ile reddeder). Okuma ve yazma `motivasyon_sistem` bağlantısıyla (`DATABASE_SISTEM_URL`) yapılır; tanımlı değilse uçlar 503. Her uç yalnızca bu servisin sistem veritabanına yazar.

### Doğrulama (422 `ayar_gecersiz`, `details.hatalar: [{alan, mesaj}]`)

- `xp` 0..500 tam sayı; `olay_basi_ust_sinir` 1..500 tam sayı ya da `null`; `gec_carpani` 0..1 (en çok 2 ondalık); günlük tavan 1..2000 tam sayı; bilinmeyen kural/tavan kodu.
- **Tutarlılık:** alt tavanlar (`plan`, `odak`, `soru`, `kayit`) `genel` tavanını aşamaz; birimsiz kuralın XP'si ve herhangi bir kuralın `olay_basi_ust_sinir`'i tabi olduğu en dar tavanı (kural grubu tavanı ve `genel`, tabiyse) aşamaz; birimli kuralda (`net`) birim XP'si olay başı üst sınırı aşamaz. Gerçek değişiklik yoksa 422 `degisiklik_yok`; `beklenen_surum` son sürümden farklıysa 409 `surum_catismasi`.

### Düzenli öğrenci uyarıları (reddetmez; yanıtta ve sürümde `uyarilar`)

`duzenli-ogrenci.ts` modeli yeni değerlerle yeniden hesaplanır ve tohum modelle (haftalık 393 XP; seviye 5/12/25/40 için 7/59/134/356. gün) kıyaslanır:
`haftalik_xp_degisti` (haftalık XP tohumdan %10'dan fazla sapar), `seviye_hedefi_kaydi` (herhangi bir seviye hedefi %25'ten fazla kayar), `ilk_gun_hedefi` (tipik ilk gün XP'si seviye 3 eşiğinin (60) altında kalır), `genel_tavan_dar` (genel tavan tipik ders gününü kırpar), `kural_kapatildi` (kural kapatılır ya da XP'si 0 olur). Kapalı kural modelde 0 XP sayılır.

### Davranış

Değişiklik yalnızca sonraki olayları etkiler; `xp_hareketleri` defteri ve `toplam_xp` değişmez (testlerle doğrulandı: 20 XP'lik eski yoklama kaydı 25'e dönmez, sonraki olay 25 verir; tavan düşürülünce sonraki olay kırpılır ve `kismi=true` olur). Geri alma de yeni bir sürümdür.

### Sapmalar

- Şema notundaki `PUT /platform/motivasyon/*` tek kaynağa (`/platform/motivasyon/ayarlar`, kural + tavan) indirgendi; seri eşikleri, `motivasyon_ayarlari`, seviye eğrisi, rozet, branş eşlemesi platform ucunda yoktur (ürün ihtiyacı çıkınca aynı sürümleme kalıbıyla eklenir; `yapilandirma_gecmisi` kalıbı hazırdır).
- "Önbellekli okuma" yerine **önbelleksiz** okuma seçildi: değerler küçük tablolarda ve XP işlemi zaten bu tablolara bakıyordu; önbellek yalnız bayatlık riski getirirdi.
- Surum 1 satırının `id`'si sabit bir UUIDv7 biçimli sabittir (PostgreSQL 17'de `uuidv7()` yok).
