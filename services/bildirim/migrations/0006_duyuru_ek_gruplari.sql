-- 0006_duyuru_ek_gruplari: tek duyurunun birden cok gruba gitmesi (ogretmen "gruplarimdan birkacini sec").
-- `duyurular.hedef_turu='grup'` ve `hedef_id` ilk (birincil) grup olarak kalir; ek gruplar burada tutulur.
-- Genislet-daralt: yalniz yeni tablo. Tek duyuruya en cok 19 ek grup (toplam 20) uygulama katmaninda sinirlanir.

create table bildirim.duyuru_ek_gruplari (
  id          uuid        primary key,
  kurum_id    uuid        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  duyuru_id   uuid        not null,
  grup_id     uuid        not null,
  constraint duyuru_ek_gruplari_duyuru_fk foreign key (kurum_id, duyuru_id)
    references bildirim.duyurular (kurum_id, id) on delete cascade,
  constraint duyuru_ek_gruplari_duyuru_grup_uniq unique (duyuru_id, grup_id)
);
create index duyuru_ek_gruplari_kurum_id_duyuru_id_idx on bildirim.duyuru_ek_gruplari (kurum_id, duyuru_id);
create index duyuru_ek_gruplari_kurum_id_grup_id_idx on bildirim.duyuru_ek_gruplari (kurum_id, grup_id);
select ortak.kiraci_tablosu_koru('bildirim', 'duyuru_ek_gruplari', false);
