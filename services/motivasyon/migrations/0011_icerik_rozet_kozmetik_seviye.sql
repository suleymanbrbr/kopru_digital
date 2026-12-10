-- 0011_icerik_rozet_kozmetik_seviye: yer tutucu motivasyon iceriginin gercek icerige cevrilmesi.
-- Proje sahibi icerik kararlarini Claude'a birakti (2026-12-09); degerler tanim tablolarindadir, ileride
-- degistirilebilir (docs/schema/motivasyon.md "Icerik kararlari"). Bu migration yalniz AD, ACIKLAMA, ESIK,
-- NADIRLIK ve ACILMA KOSULU ile seviye esiklerini gunceller; rozet/kozmetik KODLARI, slotlar, kategori, kademe,
-- sayac kodlari ve gizli bayraklari degismez (kazanilmis rozetler ve kuşanilmis kozmetikler bozulmaz).
-- Her degisen satir `yapilandirma_gecmisi`'ne once/sonra ile yazilir.

-- Kozmetik aciklamasi (kostum dolabinda "nasil acilir" metninin yaninda gosterilecek kisa tanim).
alter table motivasyon.kozmetik_tanimlari add column aciklama text;
alter table motivasyon.kozmetik_tanimlari
  add constraint kozmetik_tanimlari_aciklama_chk check (aciklama is null or char_length(aciklama) between 1 and 160);

-- --- Seviye egrisi -------------------------------------------------------------------------------
-- Onceki tohumda (parcali egri) seviye 12'de seviye basi maliyet dusuyordu (470 -> 220 XP). Yeni egri seviye basi
-- maliyeti KESIN ARTAN yapar; uretici services/motivasyon/src/seviye-egrisi.ts (`pnpm --filter @kopru/motivasyon egri`),
-- hedef tablosu docs/schema/motivasyon.md "Seviye egrisi". Mevcut ogrencilerin `ogrenci_durumlari.seviye`
-- degerine dokunulmaz: seviye hicbir zaman dusurulmez (xp-cekirdek.ts seviyeKontrol yalniz yukseltir).
create temp table yeni_seviye (seviye int primary key, gereken_toplam_xp bigint not null) on commit drop;
insert into yeni_seviye (seviye, gereken_toplam_xp) values
  (1, 0), (2, 20), (3, 60), (4, 170), (5, 380), (6, 742), (7, 1106), (8, 1472),
  (9, 1840), (10, 2210), (11, 2582), (12, 2956), (13, 3332), (14, 3710), (15, 4090), (16, 4472),
  (17, 4856), (18, 5242), (19, 5630), (20, 6020), (21, 6412), (22, 6806), (23, 7202), (24, 7600),
  (25, 8000), (26, 8430), (27, 8928), (28, 9494), (29, 10128), (30, 10830), (31, 11600), (32, 12438),
  (33, 13344), (34, 14318), (35, 15360), (36, 16470), (37, 17648), (38, 18894), (39, 20208), (40, 21590),
  (41, 23027), (42, 24521), (43, 26074), (44, 27689), (45, 29368), (46, 31114), (47, 32929), (48, 34816),
  (49, 36778), (50, 38818), (51, 40939), (52, 43144), (53, 45437), (54, 47821), (55, 50300), (56, 52878),
  (57, 55559), (58, 58347), (59, 61246), (60, 64260);

do $$ begin
  if (select count(*) from yeni_seviye) <> (select count(*) from motivasyon.seviyeler)
     or exists (select 1 from motivasyon.seviyeler s left join yeni_seviye y using (seviye) where y.seviye is null) then
    raise exception 'yeni_seviye tohumu seviyeler tablosuyla ayni seviye kumesine sahip degil';
  end if;
end $$;

insert into motivasyon.yapilandirma_gecmisi (id, tablo, anahtar, once, sonra, neden)
select gen_random_uuid(), 'seviyeler', s.seviye::text,
       jsonb_build_object('gereken_toplam_xp', s.gereken_toplam_xp),
       jsonb_build_object('gereken_toplam_xp', y.gereken_toplam_xp),
       'Göç 0011: seviye başı maliyet kesin artan eğri (12. seviyedeki maliyet düşüşü giderildi); proje sahibi kararı Claude''a bıraktı, 2026-12-09'
  from motivasyon.seviyeler s
  join yeni_seviye y using (seviye)
 where s.gereken_toplam_xp <> y.gereken_toplam_xp;

-- gereken_toplam_xp UNIQUE: eski ve yeni degerler cakisabilir; once gecici olarak uzaga tasi.
update motivasyon.seviyeler set gereken_toplam_xp = gereken_toplam_xp + 1000000000 where seviye > 1;
update motivasyon.seviyeler s set gereken_toplam_xp = y.gereken_toplam_xp
  from yeni_seviye y where s.seviye = y.seviye and s.seviye > 1;


-- --- Rozetler --------------------------------------------------------------------------------
-- Esikler duzenli ogrenci modeline (docs/schema/motivasyon.md "Duzenli ogrenci varsayimlari": haftada 3 ders,
-- 2 odev, 5 gun x 30 dk odak, haftada ~4 soru, 5 gun x 3 gunluk soru kaydi, 2 ders kaydi, iki haftada bir deneme)
-- gore ayarlandi: bronz ~1-3 hafta, gumus ~1-3 ay, altin ~6-12 ay. Hicbir rozet baskasiyla kiyaslamaz.
create temp table yeni_rozet (
  kod text primary key, ad text not null, aciklama text not null, esik bigint not null
) on commit drop;
insert into yeni_rozet (kod, ad, aciklama, esik) values
  ('seri_bronz',          'Bir Hafta Üst Üste',    '7 gün üst üste çalıştın. Düzenin oturmaya başladı.',                          7),
  ('seri_gumus',          'Bir Ay Üst Üste',       '30 gün üst üste çalıştın. Artık bu bir alışkanlık.',                          30),
  ('seri_altin',          'Yüz Günlük Yolculuk',   '100 gün üst üste çalıştın. Bu kararlılık takdire değer.',                     100),
  ('aktif_gun_bronz',     'On Çalışma Günü',       'Toplam 10 gün çalıştın. Ara verdiğin günler bu sayıyı azaltmaz.',             10),
  ('aktif_gun_gumus',     'Elli Çalışma Günü',     'Toplam 50 gün çalıştın. Emeğin birikiyor.',                                   50),
  ('aktif_gun_altin',     'Bir Okul Yılı Emeği',   'Toplam 180 gün çalıştın; bir okul yılı kadar emek verdin.',                   180),
  ('odev_bronz',          'İlk Ödevler',           '5 ödev teslim ettin. Güzel bir başlangıç.',                                   5),
  ('odev_gumus',          'Ödev Düzeni',           '25 ödev teslim ettin. Düzenli çalışıyorsun.',                                 25),
  ('odev_altin',          'Ödev Ustası',           '75 ödev teslim ettin. Sorumluluk almayı biliyorsun.',                         75),
  ('odak_bronz',          'Beş Saat Odak',         'Toplam 5 saat odaklandın. İlk adım atıldı.',                                  300),
  ('odak_gumus',          'Yirmi Beş Saat Odak',   'Toplam 25 saat odaklandın. Dikkatin güçleniyor.',                             1500),
  ('odak_altin',          'Yüz Saat Odak',         'Toplam 100 saat odaklandın. Sabrın ve emeğin gerçekten etkileyici.',          6000),
  ('soru_cozum_bronz',    'İki Yüz Soru',          '200 soru çözdün. Pratik yaptıkça güçleniyorsun.',                             200),
  ('soru_cozum_gumus',    'Bin Soru',              '1.000 soru çözdün. Bol pratik, sağlam temel.',                                1000),
  ('soru_cozum_altin',    'Dört Bin Soru',         '4.000 soru çözdün. Gerçek bir soru çözücüsün.',                               4000),
  ('net_bronz',           'İlk Adım Yukarı',       'Bir denemende önceki denemelerinden daha iyi yaptın.',                        1),
  ('net_gumus',           'Gelişen Denemeler',     '4 denemede önceki denemelerinden daha iyi yaptın.',                           4),
  ('net_altin',           'Sürekli Gelişim',       '10 denemede önceki denemelerinden daha iyi yaptın.',                          10),
  ('net_toplam_bronz',    'On Net Yukarı',         'Denemelerinde toplam 10 net artırdın.',                                       10),
  ('net_toplam_gumus',    'Otuz Net Yukarı',       'Denemelerinde toplam 30 net artırdın.',                                       30),
  ('net_toplam_altin',    'Altmış Net Yukarı',     'Denemelerinde toplam 60 net artırdın. Emeğin sayıya dönüştü.',                60),
  ('merak_soru_bronz',    'Meraklı',               '3 soru sordun. Soru sormak öğrenmenin başlangıcıdır.',                        3),
  ('merak_soru_gumus',    'Soru Avcısı',           '20 soru sordun. Merakın seni ileri taşıyor.',                                 20),
  ('merak_soru_altin',    'Soru Ustası',           '60 soru sordun. Merak ettikçe öğreniyorsun.',                                 60),
  ('merak_anladim_bronz', 'Anladım!',              '3 soruyu "anladım" diyerek tamamladın.',                                      3),
  ('merak_anladim_gumus', 'Bir Şey Öğrendim',      '20 soruyu "anladım" diyerek tamamladın.',                                     20),
  ('merak_anladim_altin', 'Taşlar Yerine Oturdu',  '60 soruyu "anladım" diyerek tamamladın.',                                     60),
  ('merak_kayit_bronz',   'Tekrar İzleyen',        '3 ders kaydını izledin.',                                                     3),
  ('merak_kayit_gumus',   'Kayıt Takipçisi',       '15 ders kaydını izledin.',                                                    15),
  ('merak_kayit_altin',   'Tekrar Ustası',         '50 ders kaydını izledin. Tekrar, öğrenmenin anahtarı.',                       50),
  ('yildiz_bronz',        'Haftanın Yıldızı',      'Öğretmenin seni haftanın yıldızı seçti.',                                     1),
  ('yildiz_gumus',        'Üç Kez Yıldız',         'Öğretmenin seni 3 kez haftanın yıldızı seçti.',                               3),
  ('yildiz_altin',        'Parlayan Yıldız',       'Öğretmenin seni 10 kez haftanın yıldızı seçti.',                              10);

do $$ begin
  if (select count(*) from yeni_rozet) <> (select count(*) from motivasyon.rozet_tanimlari)
     or exists (select 1 from motivasyon.rozet_tanimlari r left join yeni_rozet y using (kod) where y.kod is null) then
    raise exception 'yeni_rozet tohumu rozet_tanimlari ile ayni kod kumesine sahip degil';
  end if;
end $$;

insert into motivasyon.yapilandirma_gecmisi (id, tablo, anahtar, once, sonra, neden)
select gen_random_uuid(), 'rozet_tanimlari', r.kod,
       jsonb_build_object('ad', r.ad, 'aciklama', r.aciklama, 'esik', r.esik),
       jsonb_build_object('ad', y.ad, 'aciklama', y.aciklama, 'esik', y.esik),
       'Göç 0011: rozet adı, açıklama ve eşikleri gerçek içerik (proje sahibi kararı Claude''a bıraktı, 2026-12-09)'
  from motivasyon.rozet_tanimlari r
  join yeni_rozet y using (kod)
 where (r.ad, r.aciklama, r.esik) is distinct from (y.ad, y.aciklama, y.esik);

update motivasyon.rozet_tanimlari r set ad = y.ad, aciklama = y.aciklama, esik = y.esik
  from yeni_rozet y where r.kod = y.kod;

-- --- Kozmetikler -----------------------------------------------------------------------------
-- Kod, slot ve ad (cizimlerle eslesir) ayni; aciklama eklenir, nadirlik ve acilma kosulu ilerlemeye gore dengelenir.
-- Duzenli ogrencide yaklasik acilis: seviye 3 (1. gun) -> seri 3 -> seri 7 -> odev_bronz (~3. hafta) -> seri 14 ->
-- seri 30 / merak_soru_gumus (~5. hafta) -> seri 60 -> seviye 20 (~100. gun) -> seri 100 -> seri 365;
-- `arka_plan_yildiz` yalniz ogretmenin sectigi "haftanin yildizi" ile (ozel).
create temp table yeni_kozmetik (
  kod text primary key, aciklama text not null, nadirlik text not null, acilma_kosulu jsonb not null
) on commit drop;
insert into yeni_kozmetik (kod, aciklama, nadirlik, acilma_kosulu) values
  ('arka_plan_orman',  'Sakin, yemyeşil bir orman manzarası. İlk seviyelerde seni karşılar.',          'yaygin',   '{"seviye": 3}'),
  ('sapka_kasket',     'Her gün takabileceğin rahat bir kasket. 3 gün üst üste çalışınca açılır.',      'yaygin',   '{"seri": 3}'),
  ('gozluk_yuvarlak',  'Yuvarlak çerçeveli, sevimli bir gözlük. 7 gün üst üste çalışınca açılır.',      'yaygin',   '{"seri": 7}'),
  ('aksesuar_kitap',   'Koltuğunun altında taşıdığı kalın bir kitap. İlk ödevlerini teslim edince açılır.', 'yaygin', '{"rozet": "odev_bronz"}'),
  ('aksesuar_atki',    'Soğuk günlerde sarınacak yumuşak bir atkı. 14 gün üst üste çalışınca açılır.',   'nadir',    '{"seri": 14}'),
  ('arka_plan_gece',   'Yıldızlarla dolu sakin bir gece gökyüzü. 30 gün üst üste çalışınca açılır.',    'nadir',    '{"seri": 30}'),
  ('gozluk_bilgin',    'Her şeyi merak eden birinin gözlüğü. Sorular sordukça açılır.',                 'nadir',    '{"rozet": "merak_soru_gumus"}'),
  ('cerceve_gumus',    'Karakterini çevreleyen parlak gümüş bir çerçeve. 60 gün üst üste çalışınca açılır.', 'nadir', '{"seri": 60}'),
  ('sapka_mezuniyet',  'Emeğin karşılığı bir mezuniyet şapkası. Seviye 20''ye ulaşınca açılır.',         'nadir',    '{"seviye": 20}'),
  ('sapka_tac',        'Yüz günlük kararlılığın tacı. 100 gün üst üste çalışınca açılır.',              'efsanevi', '{"seri": 100}'),
  ('arka_plan_yildiz', 'Öğretmenin seni haftanın yıldızı seçince açılan, ışıl ışıl bir gökyüzü.',        'efsanevi', '{"rozet": "yildiz_bronz"}'),
  ('cerceve_altin',    'Bir yıl boyunca vazgeçmeyenlerin altın çerçevesi. 365 gün üst üste çalışınca açılır.', 'efsanevi', '{"seri": 365}');

do $$ begin
  if (select count(*) from yeni_kozmetik) <> (select count(*) from motivasyon.kozmetik_tanimlari)
     or exists (select 1 from motivasyon.kozmetik_tanimlari k left join yeni_kozmetik y using (kod) where y.kod is null) then
    raise exception 'yeni_kozmetik tohumu kozmetik_tanimlari ile ayni kod kumesine sahip degil';
  end if;
end $$;

insert into motivasyon.yapilandirma_gecmisi (id, tablo, anahtar, once, sonra, neden)
select gen_random_uuid(), 'kozmetik_tanimlari', k.kod,
       jsonb_build_object('aciklama', k.aciklama, 'nadirlik', k.nadirlik, 'acilma_kosulu', k.acilma_kosulu),
       jsonb_build_object('aciklama', y.aciklama, 'nadirlik', y.nadirlik, 'acilma_kosulu', y.acilma_kosulu),
       'Göç 0011: kozmetik açıklaması, nadirlik ve açılma koşulu (proje sahibi kararı Claude''a bıraktı, 2026-12-09)'
  from motivasyon.kozmetik_tanimlari k
  join yeni_kozmetik y using (kod);

update motivasyon.kozmetik_tanimlari k
   set aciklama = y.aciklama, nadirlik = y.nadirlik, acilma_kosulu = y.acilma_kosulu
  from yeni_kozmetik y where k.kod = y.kod;

alter table motivasyon.kozmetik_tanimlari alter column aciklama set not null;
