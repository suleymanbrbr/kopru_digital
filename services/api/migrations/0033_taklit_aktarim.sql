-- 0033_taklit_aktarim: taklit oturumunun web uygulamasina aktarimi (ADR 0013).
-- Admin paneli taklidi baslatinca kisa omurlu (60 sn), tek kullanimlik bir aktarim kodu uretilir; web BFF'si
-- kodu `POST /auth/taklit/degistir` ile taklit belirtecine cevirir. Kodun kendisi saklanmaz, yalniz SHA-256 ozeti.
-- Genislet-daralt: yalniz nullable sutunlar; mevcut satirlar etkilenmez. Tablo yine yalniz `api_sistem`e aciktir.

alter table hesap.taklit_kayitlari
  add column aktarim_ozeti        text,
  add column aktarim_bitis_at     timestamptz,
  add column aktarim_kullanildi_at timestamptz;

create unique index taklit_kayitlari_aktarim_ozeti_uniq
  on hesap.taklit_kayitlari (aktarim_ozeti) where aktarim_ozeti is not null;
