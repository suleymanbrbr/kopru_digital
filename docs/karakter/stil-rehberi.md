# Yol Arkadaşı: Stil Rehberi

Kapsam: kopru_digital öğrenci "yol arkadaşı" karakterleri (3 tür, 5 evre, 2 varyant).
Durum: v0.1 taslak. Faz 1'de karakterler bu rehbere göre SVG ile çizildi (`assets/karakter/`, [ADR 0011](../adr/0011-karakter-animasyonu-svg-rive-faz2.md)); nihai çizim ve Rive animasyonu Faz 2'de insan illüstratör/animatör tarafından yapılacaktır. Bu belge onun ve yapay zekâ konsept üretiminin ortak referansıdır.

Faz 1 SVG notları: 5 kozmetik yuvası (şapka, gözlük, aksesuar, arka plan, çerçeve; sunucu `MOTIVASYON_KOZMETIK_SLOTLARI`) tür × aşama başına çizilir. Evre 1'de (yumurta/kapsül/tohum) şapka tepeye oturtulur, Kıvılcım yumurtasında göz olmadığı için gözlük yoktur. Dinamo'nun anteni şapkanın tepesinden çıkar (imza öğe gizlenmez); Kıvılcım'ın alevi ve Sedir'in filizi şapkanın arkasından görünür. Karakter, kozmetik arka planı yokken tür tonlu bir sahne yuvarlağında (plaka) durur.

## 1. Vizyon

Yol arkadaşı, öğrencinin çalışma yolculuğunda yanında duran, onunla birlikte büyüyen küçük bir dosttur. Öğrenci kayıt sırasında 3 türden birini seçer ve ona bir isim verir. Karakter bir ödül makinesi veya bekçi değildir: çalışınca sevinir, odak sayacında yanında oturur, birkaç gün çalışılmazsa uykuya dalar (asla suçlayıcı, üzgün veya aç görünmez).

Tasarım cümlesi: **"Sevimli ama havalı."** Bir 11 yaşındaki "çok tatlı, benimki bu olsun" demeli; bir 17 yaşındaki "bu bebek işi değil, hatta ekran görüntüsünü paylaşırım" demeli.

Üç temel ilke:

1. **Büyüme hissedilir olmalı.** Evre 1 ile evre 5 yan yana konduğunda "aynı karakterin hikâyesi" okunmalı, ama evre 5 bariz biçimde daha etkileyici olmalı.
2. **Baskı değil eşlik.** Karakter hiçbir zaman "daha çok çalış" demez. Duygusal ifadeler cesaret ve sıcaklık üzerine kurulur.
3. **Tamamen özgün.** Hiçbir bilinen franchise karakterine benzemez (bkz. bölüm 15).

## 2. Hedef kitleler

| | Ortaokul (LGS, 11-14) | Lise (YKS, 14-18) |
|---|---|---|
| Varyant kodu | `variant = 0` | `variant = 1` |
| His | Oyuncu, cesur, "benim arkadaşım" | Kendinden emin, stilize, "benim imzam" |
| Şekil | Daha yuvarlak, kafa/gövde oranı büyük, kısa uzuvlar | Daha keskin, uzuvlar uzamış, açısal kesimler |
| Palet | Doygun, canlı, 3-4 renk + parlak vurgu | Daha az doygun, koyu zemine uyumlu, tek vurgu rengi |
| Göz | Büyük, parlak, 2 highlight | Biraz daha küçük ve yatay, tek net highlight, hafif kaş çizgisi |
| Yüzey | Yumuşak yarıçaplar | Köşelerde kesik/yarım açı kesimleri |

Kural: Aynı tür iki varyantta da **tek bakışta aynı tür** olarak tanınmalı. Silüetin ana kimliği (ör. alev tüyü, anten, kulak yapısı) değişmez; yalnızca oran, keskinlik ve palet değişir. Öğrenci sınıf değiştirdiğinde (8 → 9. sınıf) varyant geçişi uygulama tarafından önerilir, zorlanmaz; öğrenci eski varyantta kalabilir.

## 3. Yapılacaklar / Yapılmayacaklar

**Yapılacaklar**
- Düz renk alanları (flat), sınırlı gölge katmanı, net şekiller.
- Büyük, okunaklı gözler; ifade gözler + ağız + kulak/anten ile verilir.
- Her türde evreler boyunca **değişmeyen 2 imza öğe** (bkz. bölüm 5).
- Evre arttıkça şekil sayısı artar, ama silüet yine sade kalır.
- Koyu ve açık arka planda aynı iyi okunma (iç gölge/ışık, kontrast şeridi).
- Pozitif, merak uyandıran, hafif cesur beden dili (dik duruş, hafif öne eğik kafa).

**Yapılmayacaklar**
- Gerçekçi tüy, pul, metal dokusu; fotogerçekçi ışık; ağır gradyan.
- Mevcut bir karakterin kopyası ya da "tanıdık gelen" oran/renk/şekil kombinasyonu.
- Üzgün, hasta, aç, ağlayan, suçlayıcı ifadeler. Uyku hali sadece huzurlu uykudur.
- Silah, kan, korkutucu diş/pençe. Efsane evrede bile "kudretli", "tehditkâr" değil.
- Cinsiyetlendirilmiş (kirpik, pembe/mavi klişe) detaylar; karakterler cinsiyetsizdir.
- Görsel içinde metin, rakam, logo.
- Gerçek para gerektiren kozmetik göstergesi (parıltılı "premium" etiketi vb.).
- Sürekli ağlar ya da bağımlılık yaratan "beni besle yoksa ölürüm" dili.

## 4. Üç tür (kısa)

| Dosya kodu | Ad | Arketip | Kısa konsept |
|---|---|---|---|
| `kivilcim` | Kıvılcım | Ateş / ejderha benzeri yaratık | Tepesinde alev tüyü olan, sıcak ve cesur küçük yaratık; yumurta bir közde yanan taş gibi |
| `dinamo` | Dinamo | Küçük robot | Ekran yüzlü, merak dolu, antenli yardımcı robot; yumurta bir enerji kapsülü |
| `sedir` | Sedir | Orman ruhu (tilki/geyik karışımı) | Başında filiz, sonra dallı boynuz taşıyan yumuşak orman ruhu; yumurta bir tohum |

Notlar: İsimler yaygın marka/karakter adı değildir. Öğrenci karaktere kendi adını verir; tür adı yalnızca "tür etiketi" olarak görünür.

## 5. Şekil dili ve imza öğeler (tür bazında)

### Kıvılcım (ateş)
- **Ana şekil dili:** Damla ve alev; üçgen sivrilmeler, ama ucu yuvarlatılmış. Gövde = yuvarlak "közde yumurta".
- **İmza 1:** Başın tepesinde alev tüyü (evre 2 sonrası boynuz + alev birlikte).
- **İmza 2:** Kuyruğun ucunda alev.
- **Büyüme:** Yumurta → yuvarlak yavru → kanat tomurcukları → büyük kanatlar ve boynuz → alev tacı ve aura.
- **Lise varyantı:** Alev daha ince ve keskin ucuna doğru kıvrık; boynuzlar geriye eğik; kanat parmakları daha belirgin.
- **Silüet testi:** 48 px'te "tepede alev + yanlarda kanat + kuyrukta alev" üçlüsü okunmalı.

### Dinamo (robot)
- **Ana şekil dili:** Yuvarlatılmış dikdörtgen (squircle), daire; düz kesimli paneller.
- **İmza 1:** Koyu ekran yüz + parlayan dikdörtgen gözler.
- **İmza 2:** Tepede bir/iki anten, ucunda ışık topu.
- **Büyüme:** Kapsül → yuvarlak gövde → kollu/bacaklı robot → omuz plakalı, sırt dişlili → yörünge halkalı, çekirdek kristalli.
- **Lise varyantı:** Ekran köşeleri 45° kesik, omuz plakaları sivri, anten ince; vurgu rengi tek ve daha soluk sarı.
- **Silüet testi:** 48 px'te "kare kafa + anten + geniş omuz" okunmalı.

### Sedir (orman ruhu)
- **Ana şekil dili:** Yaprak ve damla; yumuşak, uzun kıvrımlar; kulaklar sivri (tilki), boynuzlar dal gibi (geyik).
- **İmza 1:** Başta yaprak/filiz, sonra dallı boynuz (boynuz uçlarında yapraklar).
- **İmza 2:** Büyük, yapraklı tek kuyruk.
- **Büyüme:** Tohum → filizli yavru → küçük boynuz tomurcuklu genç → dallı boynuz ve yaprak yakalı usta → ışıldayan yapraklı büyük boynuz ve aura.
- **Lise varyantı:** Kulaklar ve yüz biraz daha uzun/ince, boynuz dalları daha belirgin, yapraklar sivri.
- **Silüet testi:** 48 px'te "sivri kulaklar + dallı tepe + kıvrık kuyruk" okunmalı.
- **Dikkat:** Çok kuyruk, dokuz kuyruk, kurdele/maske gibi bilinen tilki motiflerinden kaçınılır; tek kuyruk kuralı.

## 6. Silüet kuralları (48 px)

1. Karakter tek renkli siyah silüete çevrildiğinde **3 tür birbirinden** ve **5 evre birbirinden** ayırt edilebilmeli.
2. 48 x 48 px'te en az 2 imza öğe görünür kalmalı; 1-2 px kalınlığında detaylar silüete güvenilerek tasarlanmaz.
3. Üç tür aynı geometrik ailede olmaz: Kıvılcım = üçgen/damla ağırlıklı, Dinamo = kare/daire, Sedir = yay/yaprak.
4. Uzantılar (kanat, anten, boynuz, kuyruk) gövdeden **en az gövde genişliğinin %15'i** kadar çıkar; yoksa küçük boyutta kaybolur.
5. Gözler her zaman en yüksek kontrastlı iki noktadır; küçük boyutta yüz okunmalı.
6. Aura ve efektler silüetin parçası **değildir**; ayrı katmandır, küçük boyutta kapatılabilir.
7. Test: Her çıktı 48, 96 ve 256 px'e küçültülür, bulanıklaştırılıp (Gaussian ~1 px) yine tanınıp tanınmadığına bakılır.

## 7. Paletler (hex)

Her tür için: gövde (G), ikincil/gölge (G2), vurgu (V), koyu/mürekkep (K), aydınlık (A). Kontrast oranları WCAG hesabıyla; açık zemin = `#FFFFFF`, koyu zemin = `#121826`.

### 7.1 Kıvılcım

| Rol | Ortaokul | Lise |
|---|---|---|
| Gövde G | `#FF7A3D` | `#D94A22` |
| Gölge G2 | `#E55F2B` | `#B33A18` |
| Vurgu V (alev) | `#FFC247` | `#F2A93B` |
| Aydınlık A (karın, boynuz) | `#FFD08A` | `#E8B27C` |
| Mürekkep K | `#3B1F4A` | `#1F1A2E` |
| Yanak/özel | `#FF5C7A` | `#C2455E` |

### 7.2 Dinamo

| Rol | Ortaokul | Lise |
|---|---|---|
| Gövde G | `#2EC4B6` | `#2A8F9E` |
| Gölge G2 | `#1E9C91` | `#1E6F7C` |
| Vurgu V (sarı) | `#FFD166` | `#E8C14A` |
| Ekran/mürekkep K | `#26324D` | `#1B2236` |
| Aydınlık A (panel) | `#F4F7FB` | `#DDE5EC` |
| Göz ışığı | `#8CF2E8` | `#7FD6D0` |
| Antena ucu (efsane) | `#FF6B6B` | `#E0564F` |

### 7.3 Sedir

| Rol | Ortaokul | Lise |
|---|---|---|
| Gövde G (krem) | `#F6E7C8` | `#E6D9BE` |
| Gölge G2 | `#E3CFA3` | `#CDBE9B` |
| Vurgu V (yaprak) | `#5BAE6A` | `#3F8F5A` |
| Koyu yaprak | `#2F7D4F` | `#2A6244` |
| Mürekkep K | `#2B3A2E` | `#1F2A24` |
| Parıltı (efsane) | `#C8FF9E` | `#A8E08A` |
| Boynuz (odun) | `#8A5A3C` | `#6E4730` |
| Yanak | `#F29B8B` | `#D98476` |

### 7.4 Kontrast notları (WCAG 2.x oranları)

| Renk | Beyaz zeminde | Koyu zeminde (`#121826`) | Not |
|---|---|---|---|
| Kıvılcım G ortaokul `#FF7A3D` | 2.59 | 6.84 | Açık zeminde silüet için koyu kontur/gölge şart; koyu zeminde güvenli |
| Kıvılcım G lise `#D94A22` | 4.24 | 4.18 | Her iki zeminde ≥3:1 (grafik nesne eşiği) |
| Kıvılcım V `#FFC247` | 1.61 | 11.03 | Yalnızca koyu zeminde güçlü; açık zeminde alevin altına koyu mürekkep alt katman |
| Dinamo G ortaokul `#2EC4B6` | 2.17 | 8.18 | Açık zeminde ekran (`#26324D`, 12.76:1) çerçeve işlevi görür |
| Dinamo G lise `#2A8F9E` | 3.80 | 4.66 | İki zeminde de ≥3:1 |
| Dinamo V `#FFD166` | 1.44 | 12.3 | Açık zeminde tek başına kullanılmaz |
| Sedir krem `#F6E7C8` | 1.22 | 14.51 | Açık zeminde silüet kaybolur: gövdenin altına `G2` gölge + koyu zemin plakası (bkz. bölüm 14) |
| Sedir yaprak `#5BAE6A` | 2.72 | 6.51 | Koyu zeminde güvenli |
| Sedir yaprak lise `#3F8F5A` | 3.97 | 4.46 | İki zeminde de ≥3:1 |
| Mürekkep renkleri (K) | 12-17 | 1.0-1.5 | Koyu zeminde göz/ağız tek başına okunmaz; gözler daima aydınlık highlight'lı |

Genel kurallar:
- Karakter için **tek bir zemin bağımlılığı yoktur**. Karakter ekranda her zaman bir "zemin plakası" (yumuşak daire/yer gölgesi) ile gelir; açık temada gövdeyi koyu, koyu temada açık bir halka/gölge ayırır.
- Gövde ile arka plan arasındaki kontrast hedefi: **en az 3:1** (WCAG 1.4.11, grafik nesneler). Sağlanamıyorsa kontur uygulanır (yalnızca 1.5-2 px dış ışık/gölge halkası, çizgi stili değiştirilmez).
- Anlam yalnızca renkle verilmez: beceri özellikleri renk + şekil (ikon/aksesuar) ile birlikte ifade edilir (bölüm 11).
- Renk körlüğü: Kıvılcım (turuncu/sarı) ile Sedir (yeşil) yan yana konduğunda protanopi simülasyonunda da farklı silüet taşıdıkları için ayırt edilir; palet tek başına ayırt edici değildir.

## 8. Çizgi ve gölge stili

- **Dış çizgi yok** (outline-free flat). Şekil sınırı renk farkıyla belirlenir. İstisna: küçük boyut/açık zemin için opsiyonel 1.5 px koyu ışık halkası (ayrı katman, kapatılabilir).
- **İç çizgiler:** Yalnızca ifade ve detay için (ağız, kaş, kanat damarı, panel çizgisi). Kalınlık 3-4 px @ 256 tuval; uçlar yuvarlak (`stroke-linecap: round`).
- **Gölge:** En fazla **2 ton**: gövde + bir koyu gölge şekli (alt kısım, kuyruk altı, kol altı). Gradyan yalnızca aura ve ışık efektlerinde.
- **Highlight:** Gözlerde 2 nokta (büyük + küçük), gövdede 1 yumuşak oval parlama (opaklık %25-30).
- **Işık yönü:** Sol üstten; gölgeler sağ alta.
- **Köşe yarıçapı:** Ortaokulda büyük, lisede yarıya yakın.
- **Efektler:** Alev, ışık, parçacıklar düz şekil ve düşük opaklık; blur/glow Rive'da maliyetlidir, kullanılmaz (bkz. rive-yapisi.md).

## 9. Evrelere göre oranlar

Baş yüksekliği (BY) = gövde toplam yüksekliği / baş yüksekliği. Düşük BY = büyük baş = daha "yavru".

| Evre | Seviye | Ad | BY (ortaokul) | BY (lise) | Kaplama (tuval) | Karakter |
|---|---|---|---|---|---|---|
| 1 | 1 | Tohum/yumurta | tek form | tek form | %55-65 | Yumurta/kapsül/tohum; yüz yok ya da çok minimal (Sedir tohumunda minik gözler); imza öğenin tohumu üstte |
| 2 | 5 | Yavru | 1.6-1.8 | 1.8-2.0 | %60-70 | Neredeyse tek yuvarlak form, çok büyük göz, kısa uzuvlar, imza öğenin minik hali |
| 3 | 12 | Genç | 2.0-2.2 | 2.3-2.5 | %70-80 | Baş ve gövde ayrışır, uzuvlar belirir, ilk "ek parça" (kanat tomurcuğu / dişli / boynuz tomurcuğu) |
| 4 | 25 | Usta | 2.4-2.6 | 2.7-3.0 | %80-90 | Dik duruş, belirgin aksesuar, güçlü kanat/omuz/boynuz, kuyruk büyümüş |
| 5 | 40 | Efsane | 2.6-2.8 | 3.0-3.2 | %90-100 (aura hariç) | Tam form, ışıklı çekirdek öğe, aura, parçacıklar; yine de sevimli yüz korunur |

- Gözün baş içindeki göreli boyutu evre 2'den evre 5'e **%25 küçülür** ama asla küçük kalmaz (bebeksilikten uzaklaşma).
- Her evre için **göz seviyesi (eye line)** aynı yatay çizgide tutulursa Rive'da evre geçişi (morph/çapraz geçiş) kolaylaşır.
- Evre geçiş animasyonunda silüet hacmi sürekli artmalı, ani sıçrama olmamalı.

## 10. İfade sayfası rehberi

Her tür ve evre 2-5 için (evre 1'de yalnızca "çatlak/parıltı" durumları) ifade sayfası şu 8 ifadeyi içerir:

1. **Nötr/idle:** Hafif gülümseme, göz açık.
2. **Mutlu (happy):** Göz kavisli (kapalı gülen) veya büyük parlak göz, açık gülümseme.
3. **Kutlama (celebrate):** Ağız açık sevinç, kollar/kanatlar/anten havada.
4. **Odak (focus):** Hafif kısık gözler, tek kaş çizgisi, ağız düz ve sakin; gözler masaya/sayfaya bakar.
5. **Uykulu (sleepy):** Kapalı göz çizgileri, "z" yerine soyut baloncuk/parıltı (metin yok), kıvrılmış beden.
6. **Şaşkın/merak:** Büyük göz, kaş yukarı.
7. **Gurur:** Göğüs önde, göz yarı kapalı, kendinden emin gülümseme.
8. **Cesaret verme (sakin gülümseme):** Başı hafif yan eğik, küçük gülümseme. Zorlama ve suçlama yok.

İfade kuralları:
- **Yasak:** Üzgün, ağlayan, kızgın, hasta, aç, yorgun-bitkin ifade. "Uykulu" daima huzurlu, kendi kendine uyuyan bir dost olarak çizilir.
- İfade önce **göz + kaş + ağız** ile, sonra **ek parça** (kulak, anten, alev, yaprak) ile verilir. Gövde dili ikincildir.
- Gözler ayrı katmandır (açık/kapalı/gülen/kısık kareleri) ve her biri aynı merkez noktasında hizalıdır.
- Lise varyantında ifadeler hafifçe "sakin" ve ironik: kutlama bile biraz kısıtlı, ama coşkuyu kaybetmez.

## 11. Beceri özellikleri (5 stat) görsel olarak nasıl görünür

Beceriler: **Sayısal, Sözel, Fen, Sosyal, Dil**; her biri 0-10. Özellik **ekleme** olarak görünür, karakterin temel formunu değiştirmez.

Üç kademe: 0-2 yok/çok hafif, 3-6 orta, 7-10 güçlü. Aynı anda en fazla **2 özellik "baskın" (yüksek)** görsel yoğunlukta gösterilir; geri kalanlar sönük kalır (okunurluk için).

| Beceri | Renk vurgusu | Aksesuar / iz | Aura (kademe 3) | Şekil dili (renk körlüğü için ayrı sinyal) |
|---|---|---|---|---|
| Sayısal | Mavi `#4C8DFF` | Gövdede küçük geometrik desen (üçgen/altıgen) | Altıgen halka parçacıkları | Köşeli |
| Sözel | Mor `#9B6BFF` | Kulak/anten yanında yaprak/kurdele kıvrımı, yumuşak harf-benzeri kıvrım (metin değil) | Konuşma baloncuğu şeklinde parçacıklar | Kıvrımlı |
| Fen | Yeşil-turkuaz `#20C997` | Atom/damla izi, ışıldayan nokta | Küçük orbit noktaları | Yörünge/daire |
| Sosyal | Turuncu-sarı `#FFA94D` | Küçük pusula/yol çizgisi, harita deseni | Sıcak ışık halesi | Yıldız/pusula |
| Dil | Pembe `#FF6FA5` | Küçük işaret çiçeği, "iki dilli" çift renkli ucu | Kelebek benzeri parçacıklar | Çift kıvrım |

- Renkler türün palet farkından bağımsız çalışır: tür paletinin üzerine **vurgu** olarak gelir (kulak içi, kuyruk ucu, aksesuar, gövde deseni).
- Her beceri **ayrı katman grubu** olarak çizilir ve `skill_*` değeriyle opaklık/ölçek (0-10 → %0-100) kontrol edilir. Evre arttıkça aynı özelliğin yerleşimi evreye göre ayarlanır (bkz. rive-yapisi.md).
- Lise varyantında vurgular daha ince çizgi/desen olarak, ortaokulda daha dolgun şekil olarak görünür.
- 48 px'te beceri özellikleri görünmez; küçük boyutta yalnızca **en yüksek beceri** tek bir küçük renkli nokta olarak gösterilebilir (uygulama tarafı kararı).
- Beceri özellikleri karşılaştırma/rekabet aracı değildir; başkalarının karakteri ile "sıralama" gösterilmez.

## 12. Kozmetik bağlantı noktaları

Kozmetikler yalnızca oyun içi kazanımla açılır (rozet, seri, seviye); gerçek para yok. Dört slot: **şapka, aksesuar, arka plan, tema**.

| Slot | Bağlantı noktası | Kural |
|---|---|---|
| Şapka (`hat`) | Başın üst merkezi + yatay eğim açısı (`head` kemiği üzerinde) | Her türün imza öğesi (alev, anten, filiz/boynuz) şapkayla çakışır: şapka imza öğeyi **gizlemez**, yanından/çevresinden geçer (delikli taban, yan montaj) veya "imza öğeyi gizle" bayrağı |
| Aksesuar (`accessory`) | 3 alt nokta: boyun/yaka, sırt/omuz, kuyruk/el | Aynı anda tek aksesuar; alt nokta aksesuar tanımına gömülü |
| Arka plan (`background`) | Karakterin arkasındaki yuvarlak sahne (bölüm 13) | Karakter silüeti arka planda 3:1 kontrast korur |
| Tema (`theme`) | Renk ve yüzey değişimi: karakterin ikincil rengi ve ışık rengi (gövde rengi tür kimliğidir, değişmez) | Tema 2-3 renkli değişim; ana tür silüeti korunur |

- Her evre için şapka ve aksesuar bağlantı noktaları (koordinat + açı + ölçek) bir tabloda tutulur ("anchor sheet"); evre değişince kozmetik otomatik yeni konuma geçer (bkz. rive-yapisi.md).
- Kozmetikler **evre bağımsız** çizilir, ölçek parametresiyle uyarlanır; çok farklı olan evre 1'de (yumurta) şapka yoktur.
- Kozmetik havuzu: 20-30 adet; çizim dili karakterle aynı (flat, 2 ton). Kültürel/dini/siyasi sembol içermez; marka/logo yok; spor takım forması yok.

**Lansman kozmetikleri (12; ad, açılma koşulu ve ilerleme: `docs/schema/motivasyon.md` "İçerik kararları", göç 0011).** Sunucu tarafında beş slot vardır (`sapka`, `gozluk`, `aksesuar`, `arka_plan`, `cerceve`); yukarıdaki dört slotluk tablo çizim bağlantı noktalarıdır (`gozluk` yüz/şapka bölgesine, `cerceve` arka planın dış halkasına eklenir). Kodlar ve adlar çizimlerle eşleşir, değişmez:

| Kod | Ad | Slot | Nasıl açılır |
|---|---|---|---|
| `arka_plan_orman` | Orman | arka plan | Seviye 3 (ilk gün) |
| `sapka_kasket` | Kasket | şapka | 3 gün seri |
| `gozluk_yuvarlak` | Yuvarlak Gözlük | gözlük | 7 gün seri |
| `aksesuar_kitap` | Kitap | aksesuar | "İlk Ödevler" rozeti |
| `aksesuar_atki` | Atkı | aksesuar | 14 gün seri |
| `arka_plan_gece` | Gece Gökyüzü | arka plan | 30 gün seri |
| `gozluk_bilgin` | Bilgin Gözlüğü | gözlük | "Soru Avcısı" rozeti |
| `cerceve_gumus` | Gümüş Çerçeve | çerçeve | 60 gün seri |
| `sapka_mezuniyet` | Mezuniyet Şapkası | şapka | Seviye 20 |
| `sapka_tac` | Taç | şapka | 100 gün seri |
| `arka_plan_yildiz` | Yıldızlı Arka Plan | arka plan | "Haftanın Yıldızı" rozeti (öğretmen) |
| `cerceve_altin` | Altın Çerçeve | çerçeve | 365 gün seri |

Her kozmetiğin kısa açıklaması (`kozmetik_tanimlari.aciklama`) çizim brifi olarak da okunabilir (örn. Atkı: "soğuk günlerde sarınacak yumuşak bir atkı"; Taç: "yüz günlük kararlılığın tacı"). İçerik kararı proje sahibinden Claude'a bırakıldı (2026-12-09); ileride değiştirilebilir.

## 13. Arka plan / ortam stili

- Karakter bir **sahne yuvarlağında** (daire veya yumuşak rounded-square) durur; sahne içi ortam basit, 2-3 katmanlı (ön, orta, arka) düz şekillerden oluşur.
- Temalar:
  - Kıvılcım: Közlü kaya vadisi, gün batımı, sıcak ışık.
  - Dinamo: Atölye/gökyüzü terası, ızgara desenli panel zemin, yumuşak neon çizgi.
  - Sedir: Sabah ormanı, sis katmanları, yumuşak ışık huzmeleri.
- Arka plan paleti karakter paletinin **tamamlayıcı/analog** tonlarında ve **düşük doygunlukta**; karakter her zaman en doygun ve en kontrastlı öğedir.
- Ortaokul: Daha canlı, daha dolu; lise: daha sakin, daha az nesne, daha fazla negatif boşluk.
- Odak modunda arka plan hafif sakinleştirilir (hareket azalır, parıltı kısılır); uyku modunda ton biraz kararır ve soğur (karanlık/ürkütücü değil, "akşam").
- Arka plan tek başına bir Rive görüntüsü ya da statik SVG/PNG olabilir; karakterden bağımsızdır.

## 14. Ek kurallar

- **Zemin plakası:** Karakter altında yumuşak oval yer gölgesi; yer gölgesi karakteri her iki temada zeminden ayırır.
- **Erişilebilirlik:** Hareket azaltma tercihinde statik evre görseli gösterilir (bkz. rive-yapisi.md). Parlama/flaş yok (saniyede 3'ten fazla parlak değişim yok).
- **Kültürel duyarlılık:** Türk öğrenci kitlesine uygun, nötr; dinî/siyasi/etnik çağrışım yok.
- **Çocuk güvenliği:** Karakter hiçbir noktada sosyal baskı, korku veya utanç aracı olmaz.

## 15. Özgünlük kontrol listesi

Aşağıdaki kontroller her konsept seçiminden önce ve illüstratör teslimlerinde yapılır. Hepsi "evet" değilse tasarım revize edilir.

**A. Çıkarım testi (otomatik/insan)**
1. Konsept görseli, **Google Lens / TinEye / Bing Visual Search** ile aranır; ilk 20 sonuçta aynı/çok benzer bir karakter var mı?
2. Görselin siyah silüeti çıkarılıp tekrar aranır ("silhouette" araması); bilinen bir karakter silüetiyle örtüşme var mı?
3. Midjourney/Ideogram/GPT çıktısını bağlamsız bir kişiye gösterip "bu hangi karaktere benziyor?" sorusu sorulur; **3 kişiden 2'si belirli bir karakter adı veriyorsa** tasarım reddedilir.
4. Ad kontrolü: Karakter/tür adı marka veritabanlarında (TÜRKPATENT, EUIPO, WIPO Global Brand DB) ve oyun/uygulama mağazalarında aranır.

**B. Yapısal özgünlük**
5. İmza öğe çifti (ör. alev tüyü + kuyruk alevi, ekran yüz + anten, filiz + yapraklı kuyruk) bilinen bir karakterde **aynı kombinasyonla** kullanılıyor mu? (Tek tek öğeler jenerik olabilir, kombinasyon özgün olmalı.)
6. Renk + şekil + tür üçlüsü bilinen bir mascot ile örtüşüyor mu? (Örn. turuncu ejderha + alev kuyruk gibi çok yaygın üçlü: ayırt edici üçüncü öğe: alev tüyü + boynuz + kanat oranı, damgalama deseni, özel göz şekli.)
7. Evre silsilesi: Yumurta→yavru→genç→usta→efsane yapısı genel bir oyun şablonudur ama **her evrenin görsel geçiş mantığı** (hangi parça eklenir) özgün olmalı.
8. Her evrede **en az bir özgün "imza detay"** var (örn. Kıvılcım'ın kanat membranı alev renginde ve damar desenli; Dinamo'nun ekran yüzünde gözler dikdörtgen; Sedir'in boynuzunda yaprak yapısı).

**C. Yasak referans listesi (benzerlik için kıyaslanacaklar)**
- Pokémon, Digimon, Tamagotchi, Duolingo (baykuş), Disney/Pixar, Studio Ghibli (özellikle orman ruhları), Dragon Ball, Nintendo/Mario/Zelda, Sonic, Cuphead, Minecraft yaratıkları, Wall-E/Baymax/BB-8/R2-D2 vb. robotlar, Kitsune klişeleri (çok kuyruklu tilki), How to Train Your Dragon (Toothless), Spyro, Charmander/Charizard, Eevee evrimleri (Leafeon dahil), Pikmin, Klonoa, Neopets, Axolotl/Neko Atsume tarzı popüler mascot'lar.
- Bu listedekilerin görselleri tasarım kararlarına **referans olarak verilmez**; istem setinde de bu isimler yalnızca olumsuz istem olarak geçer.

**D. Süreç**
9. Her seçilen konsept için `docs/karakter/ozgunluk-kaydi` (illüstratör teslim klasörüne dahil) içinde: tarih, kullanılan araç ve sürüm, aranan görseller ve sonuçlar, ekran görüntüleri, kontrolü yapan kişi.
10. Yapay zekâ konsept görselleri **yalnızca ilham/yön** olarak kullanılır; nihai çizim illüstratör tarafından sıfırdan yapılır (telif ve özgünlük için bkz. brief-illustrator.md). Konsept görselin kendisi doğrudan üretime girmez.
11. Hukuki gözden geçirme: Nihai karakter seti yayından önce bir fikri mülkiyet danışmanı/avukat tarafından gözden geçirilir; marka tescili (TÜRKPATENT) başvurusu değerlendirilir.

**Bilinen riskler (v0.1)**
- Kıvılcım: "turuncu, kanatlı, kuyruğu alevli ejderha" kombinasyonu bilinen bir franchise karakterini çağrıştırabilir. Önlem: kuyruk ucu alevini kaldırmak/değiştirmek, alev tüyünü tepede yapmak, kanat membranını alev dilimli ve damarlı yapmak, rengi sıcak kırmızı-turuncu yerine mercan/kiremit eksenine çekmek ve ayırt edici bir damga deseni eklemek. Seçim turunda bu risk puan tablosunda ayrıca işaretlenir.
- Sedir: "yeşil yapraklı tilki" bazı bilinen yaratıklarla görsel akraba olabilir. Önlem: kulakları daha yuvarlak uçlu, kuyruğu tek ve yaprak yığını değil dalsı yapmak, boynuz-tilki karışımını güçlendirmek, yüz oranını farklılaştırmak.
- Dinamo: Küçük yardımcı robotlar yaygın. Önlem: ekran yüz + anten + dişli sırt kombinasyonu ve özgün omuz plakası dili ile ayrışmak.
