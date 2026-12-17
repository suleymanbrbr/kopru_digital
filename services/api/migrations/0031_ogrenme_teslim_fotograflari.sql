-- 0031_ogrenme_teslim_fotograflari: odev teslimine isteğe bağlı fotoğraf (şartname: "doğru/yanlış/boş sayısı ve
-- isteğe bağlı fotoğraf"). Dosya baytları `medya` servisindedir (dosya türü `odev_teslim_fotografi`, bağlı tür
-- `odev_teslimi`; medya migration 0002); burada yalnız `ortak.medya_dosya_kopyalari` kimliği tutulur ve
-- `ortak.dosya.baglandi.v1` ile bağlanır. Genişlet-daralt: yalnız yeni tablo. Bir medya dosyası tek teslim
-- satırına bağlanır (`medya_dosya_id` tekil). En çok 5 fotoğraf (sıra 0..4). Yeniden teslimde küme baştan yazılır.

create table ogrenme.odev_teslim_fotograflari (
  id               uuid primary key,
  kurum_id         uuid        not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  ogrenci_odev_id  uuid        not null,
  medya_dosya_id   uuid        not null,
  sira             smallint    not null default 0,
  constraint odev_teslim_fotograflari_kurum_id_fk foreign key (kurum_id) references hesap.kurumlar (id),
  constraint odev_teslim_fotograflari_ogrenci_odev_id_fk foreign key (kurum_id, ogrenci_odev_id) references ogrenme.ogrenci_odevleri (kurum_id, id),
  constraint odev_teslim_fotograflari_medya_dosya_id_uniq unique (medya_dosya_id),
  constraint odev_teslim_fotograflari_ogrenci_odev_id_sira_uniq unique (ogrenci_odev_id, sira),
  constraint odev_teslim_fotograflari_sira_chk check (sira between 0 and 4)
);
create index odev_teslim_fotograflari_kurum_id_ogrenci_odev_id_idx on ogrenme.odev_teslim_fotograflari (kurum_id, ogrenci_odev_id);
select ortak.kiraci_tablosu_koru('ogrenme', 'odev_teslim_fotograflari', false);
