-- 0009_rozet_vitrini: ogrencinin profilde sectigi en cok 3 rozet (sartname: "profilde secilen 3 rozet vitrinde").
-- Onceden yalniz mobilde cihazda tutuluyordu; simdi sunucuda kalici (cihaz degisince tasinir, web de gosterir).
-- Yalniz kazanilmis rozet secilebilir: bilesik FK `(ogrenci_id, rozet_kodu)` -> `ogrenci_rozetleri`.
-- Kisisel veri icermez (yalniz rozet kodu ve sira).
create table motivasyon.rozet_vitrini (
  ogrenci_id   uuid        not null,
  sira         smallint    not null,
  kurum_id     uuid        not null,
  rozet_kodu   text        not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (ogrenci_id, sira),
  constraint rozet_vitrini_sira_chk check (sira between 1 and 3),
  constraint rozet_vitrini_ogrenci_id_rozet_kodu_uniq unique (ogrenci_id, rozet_kodu),
  constraint rozet_vitrini_kazanilmis_fk foreign key (ogrenci_id, rozet_kodu)
    references motivasyon.ogrenci_rozetleri (ogrenci_id, rozet_kodu),
  constraint rozet_vitrini_ogrenci_fk foreign key (kurum_id, ogrenci_id)
    references motivasyon.ogrenci_durumlari (kurum_id, ogrenci_id)
);
create index rozet_vitrini_kurum_id_ogrenci_id_idx on motivasyon.rozet_vitrini (kurum_id, ogrenci_id);
select ortak.kiraci_tablosu_koru('motivasyon', 'rozet_vitrini', false);
