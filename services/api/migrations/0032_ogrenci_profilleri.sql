-- 0032_ogrenci_profilleri: ogrenci profili (hedef sinav, ogretmen notlari, 18 yas alti bayragi). Sinif/kademe zaten
-- `hesap.uyelikler.kademe_id`dedir; arsivleme `durum = 'ayrildi'` (+ `ayrildi_at`) ile yapilir, yeni kolon gerekmez.
-- Genislet-daralt: yalniz yeni tablo.
--
-- Kiraci tablosu (RLS + FORCE, `kiraci_izolasyonu`). Kisisel veri: `notlar` serbest metindir ve YALNIZ personele
-- (ogrenci.profil.oku) doner, ogrenciye ya da olaylara/push metinlerine girmez. KVKK silmede satir silinir.
create table hesap.ogrenci_profilleri (
  id           uuid primary key,
  kurum_id     uuid        not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  surum        bigint      not null default 1,
  uyelik_id    uuid        not null,
  hedef_sinav  text,
  notlar       text,
  yas_alti_18  boolean     not null default false,
  constraint ogrenci_profilleri_kurum_id_fk foreign key (kurum_id) references hesap.kurumlar (id),
  constraint ogrenci_profilleri_uyelik_id_fk foreign key (kurum_id, uyelik_id) references hesap.uyelikler (kurum_id, id),
  constraint ogrenci_profilleri_kurum_id_uyelik_id_uniq unique (kurum_id, uyelik_id),
  constraint ogrenci_profilleri_hedef_sinav_chk check (hedef_sinav is null or hedef_sinav in ('lgs', 'tyt', 'ayt', 'ydt', 'diger')),
  constraint ogrenci_profilleri_notlar_chk check (notlar is null or char_length(notlar) between 1 and 4000)
);
select ortak.kiraci_tablosu_koru('hesap', 'ogrenci_profilleri');
create trigger ogrenci_profilleri_uyelik_rol_trg before insert or update on hesap.ogrenci_profilleri
  for each row execute function hesap.uyelik_rolu_denetle('uyelik_id', 'ogrenci');
