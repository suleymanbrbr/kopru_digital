# Müfredat kataloğu: resmî kaynaklar ve doğrulama notu

Tarih: 2026-12-17. Hedef: 2026-2027 öğretim yılı ve 2027 sınavları (LGS 13 Haziran 2027; YKS 19-20 Haziran 2027). Veri: `services/api/mufredat/{lgs,tyt,ayt,ydt,okul}.json`. Yükleme: [gelistirme.md](../gelistirme.md#müfredat-kataloğunu-yükleme-lgs-tyt-ayt-ydt-okul-taslağı). Yalnız resmî kaynak kullanıldı; dershane ve blog siteleri konu listesi için kullanılmadı.

## Önce bilinmesi gerekenler

- **Geçiş takvimi** (resmî: tymm.meb.gov.tr/taslak-cerceve-planlari/temel-egitim ve /ortaogretim, 2026-12-17): 2026-2027'de Türkiye Yüzyılı Maarif Modeli programları 1, 2, 3, 5, 6, 7. sınıflarda; ortaöğretimde hazırlık, 9 ve 10. sınıflarda sürer, 11. sınıflarda başlar. **4, 8 ve 12. sınıflar önceki (2018-2019) programlarla devam eder.** Maarif 8 ve 12. sınıf programları yayımlanmıştır (tymm.meb.gov.tr) ama 2027-2028'de yürürlüğe girer.
- **2027 sınavları hâlâ eski programlara dayanır.** 2027 YKS'ye girenler 12. sınıfta (veya mezun) 2018 programlarını izledi; ÖSYM adayları MEB TTKB'nin "ortak derslere ait kazanım ve açıklamalar" belgesinden sorumlu tutar. **2027 sürümü bu tarihte yayımlanmamıştır** (2027-YKS kılavuzu Şubat 2027'de beklenir); esas alınan belge **2026 sürümüdür**. Yeni belge çıkınca bu kataloglar yeniden karşılaştırılmalıdır.
- LGS merkezî sınavı 8. sınıf öğretim programlarındaki kazanımlara dayanır (MEB duyurusu); 2026-2027'de bu programlar 2018-2019 programlarıdır.

## Kaynaklar (erişim 2026-12-17)

| Kaynak                                                                                                                                                                                       | URL                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| MEB TTKB, ÖSYM TYT/AYT/YDT ortak dersler kazanım ve açıklamalar, 2026 sürümü (TYT, AYT, YDT; 9-12. sınıf eski programlar)                                                                    | https://ttkb.meb.gov.tr/meb_iys_dosyalar/2025_11/26164023_2026_yks.pdf                                                    |
| ÖSYM 2026-YKS Kılavuzu (Tablo 1A, 1B: testler ve soru sayıları; YDT dilleri)                                                                                                                 | https://dokuman.osym.gov.tr/pdfdokuman/2026/YKS/basvuru_kilavuz06022026.pdf                                               |
| MEB Maarif programları portalı (ders listesi, ünite/tema başlıkları, program PDF'leri)                                                                                                       | https://tymm.meb.gov.tr/ogretim-programlari (`/Ders/GetDerslerBySinif`, `/Unite/GetUnitelerByDersId`, `/assets/pdf/*`)    |
| Maarif geçiş takvimi                                                                                                                                                                         | https://tymm.meb.gov.tr/taslak-cerceve-planlari/temel-egitim, https://tymm.meb.gov.tr/taslak-cerceve-planlari/ortaogretim |
| MEB Müfredat portalı, eski (2018-2019) programlar: Matematik 2018, Fen Bilimleri 2018, Türkçe 2019, T.C. İnkılap Tarihi ve Atatürkçülük, Din Kültürü ve Ahlak Bilgisi (4-8), İngilizce (2-8) | https://mufredat.meb.gov.tr/Programlar.aspx (ProgramDetay PID 355, 318, 327, 325 ve Matematik/Türkçe dosyaları)           |
| MEB LGS 2026 merkezî sınav duyurusu (kapsam: 8. sınıf programı kazanımları; oturumlar)                                                                                                       | https://www.meb.gov.tr/lgs-kapsamindaki-merkezi-sinava-1-milyondan-fazla-ogrenci-katilacak/haber/40956/tr                 |
| ÖSYM 2027 sınav takvimi (28 Ekim 2026): YKS 19-20 Haziran 2027                                                                                                                               | osym.gov.tr duyurusu; basın yansımaları                                                                                   |

odsgm.meb.gov.tr'de 2027 LGS kılavuzu bu tarihte yayımlanmamıştı; konu kapsamı için 8. sınıf programları esas alındı.

## Katalog başına değişiklikler

Sayılar dosya düzeyinde anahtar farkıdır (`brans[@sinif]/ünite/konu` yolu, normalize edilmiş ad); eskisi `origin/main`, yenisi bu daldır.

| Katalog | Eski | Yeni | Eklenen (ünite/konu/alt) | Kaldırılan (ünite/konu/alt) | Değişmeyen |
| ------- | ---- | ---- | ------------------------ | --------------------------- | ---------- |
| lgs     | 200  | 195  | 0 / 7 / 0                | 0 / 12 / 0                  | 188        |
| tyt     | 380  | 422  | 10 / 68 / 0              | 13 / 23 / 0                 | 344        |
| ayt     | 372  | 429  | 18 / 63 / 0              | 12 / 12 / 0                 | 348        |
| ydt     | 72   | 104  | 4 / 28 / 0               | 0 / 0 / 0                   | 72         |
| okul    | 1221 | 1261 | 97 / 216 / 8             | 73 / 200 / 8                | 940        |
| toplam  |      |      | 519                      | 353                         |            |

### LGS (8. sınıf)

Ünite adları 2018-2019 programlarıyla bire bir eşleşti: İnkılap Tarihi 7 ünite, Fen 7 ünite, Din Kültürü 5 ünite, Matematik 12 konu (M.8.x.y), İngilizce 10 tema. Düzeltmeler:

- Matematik: programda olmayan "Denklem sistemleri" (Doğrusal Denklemler altında) ve "Dönme (orta nokta etrafında)" (Dönüşüm Geometrisi: yalnız öteleme ve yansıma) çıkarıldı. "Dik koni ve küre" yerine programdaki "Dik piramit" ve "Dik koni" (M.8.3.4.5-6); küre programda yok. "Hacim ve yüzey alanı" silindir konusuna katıldı.
- Fen: programda olmayan "Kaldırma kuvveti" (Basınç) çıkarıldı; "Enerji Dönüşümleri ve Çevre Bilimi" konuları F.8.6.1-4 başlıklarına (Besin Zinciri ve Enerji Akışı; Enerji Dönüşümleri; Madde Döngüleri ve Çevre Sorunları; Sürdürülebilir Kalkınma) uyduruldu; "Mevsimler ve İklim" F.8.1.1-2'ye uyduruldu.
- Türkçe: programdaki 8. sınıf kazanımları (fiilimsiler, cümlenin ögeleri, cümle türleri, çatı, söz sanatları, anlatım bozuklukları, deyim ve atasözü) katalogla örtüşüyor; değişiklik yok.
- Açıklama metni kaynak ve geçiş durumuyla güncellendi.

### TYT

- Din Kültürü ve Ahlak Bilgisi: eski 9 ünitenin 4'ü programda yoktu ("Vahiy ve Akıl", "Din, Kültür ve Medeniyet" vb.). 9 ve 10. sınıf programının 10 ünitesi ve ünite açıklamasındaki konu başlıklarıyla yeniden kuruldu.
- Tarih: uydurma "Sermaye ve Emek" yerine 11. sınıf programındaki "XIX ve XX. Yüzyılda Değişen Sosyo-Ekonomik Hayat".
- Felsefe: 10. sınıf programının 4 ünitesi (Felsefeyi Tanıma; Felsefe ile Düşünme; Felsefenin Temel Konuları ve Problemleri [varlık, bilgi, bilim, ahlak, din, siyaset, sanat felsefesi]; Felsefi Okuma ve Yazma) ve kazanım başlıklarından konular.
- Matematik: programda olmayan "devirli ondalık" ifadesi "Rasyonel sayıların ondalık gösterimi" yapıldı.
- Fizik, Kimya, Biyoloji, Matematik ve Geometri ünite adları belgedeki 9-10. sınıf alt öğrenme alanı/ünite başlıklarıyla karşılaştırıldı; ciddi sapma bulunmadı, değişiklik yok.

### AYT

- Din Kültürü ve Ahlak Bilgisi **eklendi** (AYT Sosyal Bilimler-2'de 6 soru, ÖSYM Kılavuz Tablo 1B; kataloğa hiç girmemişti): 11 ve 12. sınıf programının 10 ünitesi ve konuları.
- Tarih-2: uydurma ünite adları programdaki adlarla değişti: "Sermaye ve Emek" → "XIX ve XX. Yüzyılda Değişen Sosyo-Ekonomik Hayat"; "Soğuk Savaş Dönemi'nde Türkiye ve Dünya" → "II. Dünya Savaşı Sonrasında Türkiye ve Dünya"; "Yumuşama Dönemi ve Sonrasında Türkiye ve Dünya" → "Toplumsal Devrim Çağında Dünya ve Türkiye"; "Küreselleşen Dünya" → "21. Yüzyılın Eşiğinde Türkiye ve Dünya" (T.C. İnkılap Tarihi 12. sınıf, 5-8. ünite).
- Felsefe: TYT ile aynı 4 ünite yapısı; Felsefe Tarihi 5 ünitesi (MÖ 6. yy - 20. yy) programla zaten uyumluydu.
- Fizik (11-12), Kimya (11-12), Biyoloji (11-12), Matematik (9-12 alt öğrenme alanı/konu) ünite adları programla uyumlu bulundu; değişiklik yok.

### YDT

- **Almanca eklendi** (`almanca` branşı `ortak.bransler`'de var): belgedeki "Rahmenplan Deutsch als Fremdsprache" düzeyleri A1.1, A1.2, A2.1, A2.2 ünite; her düzeyin Themenkreis başlıkları konu (8+8+6+6). Belge Almanca düzeylerini sınıfa bağlamadığı için sınıfsız bölümdür.
- İngilizce 9-12. sınıf tema listeleri (2018 ortaöğretim İngilizce temaları) belgeyle uyumlu; değişiklik yok. Sınıfsız İngilizce soru türü/dilbilgisi bölümünün **resmî kaynağı yoktur** (ÖSYM soru türlerini listelemez; önceki sürümden korundu).
- **Arapça, Fransızca, Rusça eklenmedi.** Belgede kapsamları var (Fransızca: 9-10. sınıf 8, 11-12. sınıf 6 Thème; Arapça ve Rusça düzey/öğrenme alanı tablosu) ama `ortak.bransler`'de `arapca`, `fransizca`, `rusca` kodları yok. Kod eklemek migration ve istemci (`apps/web/src/lib/bransler.ts`, mobil, `packages/i18n`, motivasyon servisi) değişikliği gerektirir; bu iş kapsam dışı bırakıldı, ürün kararı olarak sorulmalı.

### Okul (5-12. sınıf)

- Ünite/tema adları tymm.meb.gov.tr ders listesindeki başlıklarla karşılaştırıldı (5-12. sınıf, 16 ders): **tamamı uyumlu** (yalnız numara öneki ve yazım biçimi farkı).
- **8. sınıf bölümleri değişti:** Maarif 8 yerine 2026-2027'de yürürlükteki 2018-2019 programları (içerik LGS kataloğuyla aynı).
- **12. sınıf bölümleri değişti:** Maarif 12 yerine yürürlükteki 12. sınıf programları (TTKB 2026 YKS belgesi): Matematik, Fizik, Kimya, Biyoloji, Din Kültürü ve Ahlak Bilgisi (ünite ve konu); Edebiyat (7 ünite), Coğrafya (4 öğrenme alanı), T.C. İnkılap Tarihi (8 ünite), İngilizce (10 tema) (ünite düzeyi).
- 2027-2028'de 8 ve 12. sınıf bölümleri yeniden Maarif programlarıyla değiştirilmelidir (önceki sürüm git geçmişindedir; kaynak tymm.meb.gov.tr).
- Türkçe (5-8) ve Türk Dili ve Edebiyatı (9-12): Maarif programı tema bazlıdır; programdaki "tema dağılımı" tablosu metin türlerini sütun hâlinde verir ama tema-metin türü eşlemesi metin çıkarımında güvenilir ayrıştırılamadı. Konu eklenmedi (yanlış eşleme riski).

## Doğrulanamayan ya da belirsiz kalanlar

1. **2027 TTKB belgesi ve 2027 YKS kılavuzu henüz yok.** 2026 sürümü esas alındı; çıkınca yeniden karşılaştır.
2. **TYT/AYT ayrımı** ÖSYM tarafından ünite düzeyinde yayımlanmıyor. Din (9-10 TYT, 11-12 AYT) ve Tarih için sınıf düzeyine göre ayrım yapıldı; bu ayrım resmî değil.
3. **AYT Edebiyat dönem/tür başlıkları** (Divan, Halk, Tanzimat...) resmî belgede ünite değil (belge türe dayalı ünite verir); ÖSYM soru dağılımına göre gruplandı.
4. **Mantık, Sosyoloji, Psikoloji**: belgenin bu bölümlerinin metin katmanı bozuk (PDF yazı tipi), başlıklar çıkarılamadı; mevcut içerik doğrulanmadan bırakıldı. Elle (görsel) gözden geçirilmeli.
5. **Coğrafya** programı konu değil kazanım listesidir; kataloğun konu adları kazanım gruplarından türetilmiştir, resmî konu başlığı değildir. 12. sınıf okul bölümündeki 4 öğrenme alanı adı 9. sınıf programından alındı, 12. sınıf tablosunda doğrulanmadı.
6. **YDT İngilizce soru türleri** resmî değil (yukarıda).
7. Kazanım kodları bilerek boştur.

## Güvenli kaldırma yolu (yükleyici yalnız ekler)

`mufredat:yukle` yalnız eksik konuları ekler; dosyadan çıkarılan ya da yeniden adlandırılan konuları veritabanından **silmez**. Öğrenci verisi (ödev, plan görevi, deneme konu sonuçları) FK'sız `konu_id` ile eski kimliği taşır; bu yüzden satır silinmez.

- Katalog **henüz yayınlanmadıysa** ve taslak bu dosyalardan önce yüklendiyse: açık taslağı iptal et (`POST /platform/mufredat/kataloglar/:kod/taslak/iptal`, onaylı, `not` zorunlu; satır silinmez, sürüm no yeniden kullanılmaz) ve betiği yeniden çalıştır. Taslak yoksa betik bu dosyalardan yeni taslak açar.
- Katalog **yayınlandıysa**: kaldırılacak konular admin Müfredat editöründe "kaldır" (kullanımdan kaldırma, `yerine_gecen_id` ile halef) ya da "adlandır/birleştir" ile işlenir, ardından yeni taslak yayınlanır; kurumlar atamaları gereği eski sürümde kalabilir ("Kurumları yeni sürüme taşı").
