-- 0012_kozmetik_aciklama_sadelestir: kozmetik aciklamasi yalniz tanitim cumlesi olur.
-- Goc 0011 aciklamalarinda acilma kosulunu da yaziyordu ("... 100 gun ust uste calisinca acilir."); istemci kosulu
-- `acilma_kosulu`'ndan ayri bir satir olarak zaten gosterdigi icin metin tekrar ediyor ve kural degisirse yalan
-- soyleyebilirdi. Yalniz `aciklama` degisir; kod, slot, ad, nadirlik ve acilma kosulu aynidir.
-- Her degisen satir `yapilandirma_gecmisi`'ne once/sonra ile yazilir.

create temp table yeni_kozmetik_aciklama (kod text primary key, aciklama text not null) on commit drop;
insert into yeni_kozmetik_aciklama (kod, aciklama) values
  ('arka_plan_orman',  'Sakin, yemyeşil bir orman manzarası.'),
  ('sapka_kasket',     'Her gün takabileceğin rahat bir kasket.'),
  ('gozluk_yuvarlak',  'Yuvarlak çerçeveli, sevimli bir gözlük.'),
  ('aksesuar_kitap',   'Koltuğunun altında taşıdığı kalın bir kitap.'),
  ('aksesuar_atki',    'Soğuk günlerde sarınacak yumuşak bir atkı.'),
  ('arka_plan_gece',   'Yıldızlarla dolu sakin bir gece gökyüzü.'),
  ('gozluk_bilgin',    'Her şeyi merak eden birinin gözlüğü.'),
  ('cerceve_gumus',    'Karakterini çevreleyen parlak gümüş bir çerçeve.'),
  ('sapka_mezuniyet',  'Emeğin karşılığı bir mezuniyet şapkası.'),
  ('sapka_tac',        'Yüz günlük kararlılığın tacı.'),
  ('arka_plan_yildiz', 'Işıl ışıl, yıldızlarla dolu bir gökyüzü.'),
  ('cerceve_altin',    'Bir yıl boyunca vazgeçmeyenlerin altın çerçevesi.');

do $$ begin
  if (select count(*) from yeni_kozmetik_aciklama) <> (select count(*) from motivasyon.kozmetik_tanimlari)
     or exists (select 1 from motivasyon.kozmetik_tanimlari k left join yeni_kozmetik_aciklama y using (kod) where y.kod is null) then
    raise exception 'yeni_kozmetik_aciklama tohumu kozmetik_tanimlari ile ayni kod kumesine sahip degil';
  end if;
end $$;

insert into motivasyon.yapilandirma_gecmisi (id, tablo, anahtar, once, sonra, neden)
select gen_random_uuid(), 'kozmetik_tanimlari', k.kod,
       jsonb_build_object('aciklama', k.aciklama),
       jsonb_build_object('aciklama', y.aciklama),
       'Göç 0012: açıklama yalnız tanıtım cümlesi; açılma koşulu istemcideki koşul satırından gelir'
  from motivasyon.kozmetik_tanimlari k
  join yeni_kozmetik_aciklama y using (kod)
 where k.aciklama is distinct from y.aciklama;

update motivasyon.kozmetik_tanimlari k set aciklama = y.aciklama
  from yeni_kozmetik_aciklama y where k.kod = y.kod;
