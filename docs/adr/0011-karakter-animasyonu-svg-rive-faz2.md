# 0011. Karakter animasyonu: Faz 1'de SVG, Rive Faz 2

## Durum

Kabul edildi (2026-12-09). [0006](0006-adlandirma-ve-dil-kurallari.md) (adlandırma) ile ilişkilidir; `docs/karakter/rive-yapisi.md` ve `docs/karakter/brief-illustrator.md` kararı Faz 2 için saklar.

## Bağlam

Yol arkadaşı (3 tür × 5 aşama) şimdiye kadar statik SVG yer tutucuydu. Kozmetikler çizilmiyor, yalnız etiket olarak gösteriliyordu; hareket (nefes, sevinç) mobilde tek bir ölçek animasyonundan ibaretti. Nihai sanat ve animasyon için plan, bir illüstratör ve Rive animatörü gerektiriyordu (`brief-illustrator.md`, `rive-yapisi.md`). Bu kişi henüz yok; Rive dosyaları (`.riv`) olmadan `@rive-app/react-native` yolu hiç çalıştırılamıyor ve `rive-yapisi.md` sözleşmesi de runtime'ın girdi (input) kullanımdan kalkması yüzünden gözden geçirilmeyi bekliyordu.

Ürün sahibi kararı: Rive Faz 2'ye ertelenir; Faz 1'de SVG ile görsel olarak tam bir karakter (kozmetikli, ifadeli, hafif hareketli) çıkar.

## Karar

1. **Faz 1 karakteri tamamen SVG'dir.** Tek kaynak `assets/karakter/uret.py` (gövdeler) ve `assets/karakter/uret_katmanlar.py` (kozmetik, ruh hali, sahne). Çıktı: `assets/karakter/katmanlar.json` (uygulamaların kullandığı parçalar) ve `assets/karakter/svg/<tur>-<asama>.svg` (kozmetiksiz tam çizim, önizleme ve dokümantasyon için).
2. **Katmanlı birleştirme.** Her karakter, alttan üste: sahne (arka plan/çerçeve kozmetiği ya da tür tonlu varsayılan plaka) < gövde < ruh hali ifadesi < aksesuar < gözlük < şapka. Kozmetikler **tür × aşama** başına ayrı çizilir ve bağlantı noktası tablosuna ("anchor sheet", `uret_katmanlar.py` `ANK`) göre oturur; arka plan ve çerçeve aşamadan bağımsızdır. Birleştirme iki tarafta aynı küçük işlevle yapılır: mobil `apps/mobile/src/karakter/katman.ts`, web `apps/web/src/lib/karakter/katman.ts`. Veri, mobilde `pnpm --filter @kopru/mobile karakter:uret` ile `katmanlar.generated.ts`'e, webde `pnpm hazirla` ile `katmanlar.generated.ts`'e üretilir (ikisi de depoda).
3. **Kozmetik kodları değişmez, çizim kodlara bağlıdır.** Sunucu kataloğu (`services/motivasyon`) kod, yuva, ad ve açılma koşulunun sahibidir; görsel katman yalnız kodu anahtar alır. Katalogda olup çizimi bulunmayan bir kod için yuva bazlı yedek çizim (`yedek`) gösterilir; yuvası bilinmeyen kod yok sayılır. Böylece ad/koşul/kod eklemek karakteri bozmaz, yeni çizim eklenene kadar yedek görünür.
4. **Ruh hali ifadeleri** (`mutlu`, `kutlama`, `uykulu`, `odak`; `normal` katmansızdır) gözlerin üstüne çizilen küçük katmanlardır (kapalı/gülen göz, yarım göz kapağı, parıltı, uyku baloncukları). Üzgün/kızgın/yorgun ifade yoktur (`stil-rehberi.md` bölüm 3 ve 10). Girdiler mevcut ruh hali kuralıdır (mobil `ruhHaliSec`, web aynı kuralın kopyası `lib/motivasyon/ruh-hali.ts`).
5. **Animasyon basit ve kapatılabilir.** Nefes (hafif ölçek, ayaklardan sabit) ve sevinç (zıplama + hafif ezilme). Mobilde Reanimated (`CompanionSvg.tsx`); sevinç `kutlama` ruh haline girerken ve başka bir halden `mutlu`ya geçerken (XP kazanınca, seviye atlayınca, odak bitince). Webde yalnız CSS (`globals.css`); tetikleyici XP rozeti/seviye atlama olayı (`KARAKTER_SEVINC_OLAYI`). **Azaltılmış hareket:** mobilde işletim sistemi "hareketi azalt" ya da Profil > Animasyonlar kapalıysa (`useHareketAzalt`) animasyon hiç çalışmaz; webde animasyonlar `@media (prefers-reduced-motion: no-preference)` içinde tanımlıdır, `reduce` iken hiç tanımlı değildir. İfade katmanları (statik) her durumda çalışır.
6. **Erişilebilirlik.** Web `role="img"` + `aria-label` "{tur}, aşama {n}" (kozmetik varsa ", takılı: {adlar}"); mobil `Companion` etiketi "Yol arkadaşın {ad}, {n}. evre, {ruh hali}" (+ ". Takılı: {adlar}"). Kozmetik/ifade renkle tek başına anlam taşımaz; ad etiketleri yuvada ve karakter sahnesinde ayrıca yazılıdır. Varsayılan tür tonlu plaka açık ve koyu temada gövdeyi (krem Sedir, sarı alev, turkuaz Dinamo) zeminden ayırır (`stil-rehberi.md` bölüm 7.4).
7. **Rive Faz 2'ye ertelenir; kod silinmez, devre dışıdır.**
   - `apps/mobile/src/karakter/CompanionRive.tsx` ve `riveKaynagi` özelliği kalır; hiçbir ekran `riveKaynagi` vermediği için hiç yüklenmez (lazy import, native modül çağrılmaz). Faz 2'de `.riv` teslim edilince yalnız kaynak verilir.
   - `docs/karakter/rive-yapisi.md` ve `brief-illustrator.md` **taslak/Faz 2** olarak işaretlenir; içerikleri değişmez. Faz 2 başlarken sözleşme (girdiler mi View Model mi) ayrıca karara bağlanır ve bu ADR'ye bağlı yeni bir ADR yazılır.
   - Faz 1 SVG'leri Faz 2'de hareket azaltma yedeği olarak kalır; kozmetik katman çizimleri Rive kozmetik parçalarına referans (renk, oran, bağlantı noktası) olur.

## Sonuçlar

- Karakter, illüstratör olmadan da kozmetik, ifade ve hareketle ürün çıtasını karşılar; kozmetik açılınca öğrenci kuşanıp karakterinde görür.
- Veri boyutu: `katmanlar.json` ~175 KB (web paketine ve mobil JS paketine girer; gzip ile küçük). Kozmetik sayısı büyürse parçalar türe göre bölünüp tembel yüklenebilir.
- Çizim tutarlılığı betiğe bağlıdır: yeni kozmetik `uret_katmanlar.py`'ye eklenir, `python3 assets/karakter/uret_katmanlar.py`, `pnpm --filter @kopru/mobile karakter:uret` ve `pnpm --filter @kopru/web hazirla` yeniden çalıştırılır; testler her kozmetiğin her tür × aşamada çizimi olduğunu doğrular.
- Aşama başına gövde değişirse (illüstratör çizimi) bağlantı noktaları yeniden ayarlanmalıdır (`ANK`); Faz 2'de aynı tablo Rive kemiklerine taşınır.
- SVG çizimler bilinen karakterlere benzerlik riski taşır (özellikle Kıvılcım'ın kanatlı hâli, Sedir tilki formu); nihai özgün tasarım Faz 2'de `stil-rehberi.md` bölüm 15'e göre yapılır.
- İfade katmanları gözlerin üstüne çizilir (flat renkli ortü); gözün arkasındaki gerçek çizim değişirse ortü renkleri (`YUZ`) güncellenmelidir.

## Değerlendirilen alternatifler

- **Rive'ı şimdi kullanmak (yer tutucu `.riv` üretmek):** `.riv` yazmak editör ve tasarımcı bilgisi ister; runtime girdileri kullanımdan kalkıyor (View Model yazılımı değişir); iki kez yazma maliyeti. Reddedildi.
- **Lottie:** Ek bağımlılık ve ayrı bir animasyon hattı; kozmetik katman mantığı yine bize ait olurdu, Rive ile aynı tasarımcı bağımlılığı. Reddedildi.
- **Kozmetik başına tam birleşik SVG dosyaları (tür × aşama × kozmetik kombinasyonları):** Kombinasyon sayısı patlar. Reddedildi; katmanlı birleştirme seçildi.
- **Birleştirmeyi ortak pakete koymak (`@kopru/karakter`):** Doğru uzun vadeli yer, ama bu işin kapsamı dışında (yeni paket, bağımlılık grafiği); iki küçük kopya testlerle eşit tutuluyor. Faz 2'de Rive geldiğinde yeniden değerlendirilir.
