-- 0005_duyuru_ekleri: duyuru ek dosyalari (docs/schema/bildirim.md "Ek dosya"). Dosya baytlari `medya`
-- servisindedir (dosya turu `duyuru_eki`, medya migration 0006); burada yalniz medya dosya kimligi ve gorunen ad
-- tutulur, `ortak.dosya.baglandi.v1` ile baglanir. `medya_dosya_kopyalari`: medya olaylarindan (`medya.dosya.*`)
-- beslenen yerel okuma kopyasi (sahip, tur, durum, mime, boyut); dosya sahipligi ve hazir olma denetimi icin.
-- Genislet-daralt: yalniz yeni tablolar. Bir medya dosyasi tek duyuruya baglanir. En cok 5 ek (sira 0..4).

create table bildirim.medya_dosya_kopyalari (
  id                  uuid        primary key,
  kurum_id            uuid        not null,
  sahip_kullanici_id  uuid        not null,
  tur                 text        not null,
  durum               text        not null,
  mime_tipi           text        not null,
  boyut_bayt          bigint      not null,
  kaynak_olay_id      uuid        not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint medya_dosya_kopyalari_durum_chk check (durum in ('hazir', 'islenemedi', 'silindi'))
);
create index medya_dosya_kopyalari_kurum_id_sahip_idx
  on bildirim.medya_dosya_kopyalari (kurum_id, sahip_kullanici_id);
select ortak.kiraci_tablosu_koru('bildirim', 'medya_dosya_kopyalari', false);

create table bildirim.duyuru_ekleri (
  id              uuid        primary key,
  kurum_id        uuid        not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  duyuru_id       uuid        not null,
  medya_dosya_id  uuid        not null,
  sira            smallint    not null default 0,
  ad              text        not null,
  constraint duyuru_ekleri_duyuru_fk foreign key (kurum_id, duyuru_id)
    references bildirim.duyurular (kurum_id, id) on delete cascade,
  constraint duyuru_ekleri_medya_dosya_id_uniq unique (medya_dosya_id),
  constraint duyuru_ekleri_duyuru_id_sira_uniq unique (duyuru_id, sira),
  constraint duyuru_ekleri_sira_chk check (sira between 0 and 4),
  constraint duyuru_ekleri_ad_chk check (char_length(ad) between 1 and 120)
);
create index duyuru_ekleri_kurum_id_duyuru_id_idx on bildirim.duyuru_ekleri (kurum_id, duyuru_id);
select ortak.kiraci_tablosu_koru('bildirim', 'duyuru_ekleri', false);
