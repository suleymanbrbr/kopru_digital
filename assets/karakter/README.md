# Yol Arkadaşı: SVG çizimleri ve katmanlar (Faz 1)

Faz 1 karakteri SVG'dir ([ADR 0011](../../docs/adr/0011-karakter-animasyonu-svg-rive-faz2.md)); Rive Faz 2'ye ertelendi. Stil: `docs/karakter/stil-rehberi.md`.

## Dosyalar

| Yol | Ne |
|---|---|
| `uret.py` | 3 tür × 5 aşama gövde çizimleri (kıvılcım, dinamo, sedir) |
| `uret_katmanlar.py` | Kozmetik katmanları, ruh hali ifadeleri, sahne/plaka, birleştirme ve çıktılar |
| `katmanlar.json` | Uygulamaların kullandığı parçalar: gövde, kozmetik (tür × aşama), ruh hali, plaka, yuva yedekleri |
| `svg/<tur>-<asama>.svg` | Kozmetiksiz tam çizim (plaka + gövde), 15 dosya: önizleme ve doküman için |
| `onizleme.html` / `onizleme.png` | Tüm kozmetikler × 15 karakter, 4 ruh hali, kombinasyonlar, 48 px satırı |

Aşama eşlemesi: 1 = tohum/yumurta (seviye 1), 2 = yavru (5), 3 = genç (12), 4 = usta (25), 5 = efsane (40).

## Üretim akışı

```bash
python3 assets/karakter/uret_katmanlar.py          # svg/, katmanlar.json, onizleme.html
pnpm --filter @kopru/mobile karakter:uret          # apps/mobile/src/karakter/katmanlar.generated.ts
pnpm --filter @kopru/web hazirla                   # apps/web/src/lib/karakter/katmanlar.generated.ts (+ tema)
```

Üretilen `katmanlar.generated.ts` dosyaları depoda tutulur (typecheck ve test için). Elle düzenlenmez.

## Katmanlar

Alttan üste: sahne (arka plan/çerçeve kozmetiği ya da tür tonlu varsayılan plaka) < gövde < ruh hali ifadesi < aksesuar < gözlük < şapka. Birleştirme `apps/mobile/src/karakter/katman.ts` ve `apps/web/src/lib/karakter/katman.ts` içinde aynıdır (testli).

Kozmetik kodları sunucu kataloğundandır (`services/motivasyon`); burada yalnız çizimler vardır:

| Yuva | Kodlar |
|---|---|
| `sapka` | `sapka_kasket`, `sapka_tac`, `sapka_mezuniyet`, `sapka_bere`, `sapka_kasif` |
| `gozluk` | `gozluk_yuvarlak`, `gozluk_bilgin`, `gozluk_yildiz` |
| `aksesuar` | `aksesuar_atki`, `aksesuar_kitap` |
| `arka_plan` | `arka_plan_orman`, `arka_plan_gece`, `arka_plan_gokyuzu`, `arka_plan_yildiz` |
| `cerceve` | `cerceve_gumus`, `cerceve_altin` |

Yeni kod için `uret_katmanlar.py`'ye çizim ekleyin ve yukarıdaki üç komutu çalıştırın. Çizimi olmayan kod, yuvanın yedek çizimiyle görünür (`yedek`); yuvası bilinmeyen kod yok sayılır.

Bağlantı noktaları (`ANK`): her tür × aşama için şapka tabanı (x, y, genişlik, açı), gözler, boyun, kitap. Gövde çizimi değişirse buradan ayarlanır.

## Teknik

- `viewBox="0 0 256 256"`, düz renk, sınırlı gölge, görsel içinde metin yok. Harici bağlantı yok; yerel `radialGradient` yalnız efsane evre aurasında, `clipPath` yalnız arka plan sahnelerinde.
- Evre 4-5 çizimleri, kanat/boynuz/aura sığsın diye grup dönüşümüyle %76-92 ölçeklenir; kozmetikler aynı dönüşümle ölçeklenir.
- Evre 1'de şapka tepeye oturur; Kıvılcım yumurtasında göz olmadığı için gözlük yoktur.
- Dinamo'da antenli şapkalarda anten şapkanın tepesinden yeniden çizilir (imza öğe gizlenmez).
- Varsayılan plaka (tür tonlu daire) açık ve koyu temada gövdeyi zeminden ayırır (`stil-rehberi.md` bölüm 7.4).
- Bu çizimler nihai tasarım değildir; Kıvılcım'ın kanatlı hâli ve Sedir'in tilki formu bilinen karakterlere yakınlık riski taşır (`stil-rehberi.md` bölüm 15).
