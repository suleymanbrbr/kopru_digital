-- 0028_giris_izinleri: giris izin listesi (`GIRIS_IZIN_LISTESI=zorunlu`): yalniz listedeki telefon numaralari OTP
-- isteyip giris/kayit yapabilir. Ilk web demosu icin (SMS saglayicisi yok, `SMS_SAGLAYICI=demo`).
-- Genislet-daralt: yalniz yeni tablo.
--
-- Kiracisiz platform tablosu (RLS yok; `kurum_id` tasimaz): giris kurum baglamindan once olur. Okuma `api_app`
-- (OTP istegi/dogrulamasinda izin sorgusu), yazma yalniz platform yoneticisi araciligiyla `api_sistem`
-- (`/platform/giris-izinleri`, denetim kaydiyla) — `hesap.platform_mesajlari` ile ayni desen.
-- Telefon E.164 duz saklanir (giris karari icin tam eslesme gerekir); platform uclari yalniz maskeli dondurur,
-- denetim kaydi ve olaylar telefonu hic tasimaz.

create table hesap.giris_izinleri (
  id                   uuid primary key,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  telefon_e164         text        not null,
  "not"                text,
  ekleyen_kullanici_id uuid,
  constraint giris_izinleri_telefon_uniq unique (telefon_e164),
  constraint giris_izinleri_telefon_chk check (telefon_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  constraint giris_izinleri_not_chk check ("not" is null or char_length("not") between 1 and 60)
);

create trigger giris_izinleri_updated_at_trg
  before update on hesap.giris_izinleri
  for each row execute function ortak.updated_at_ayarla();

revoke insert, update, delete on hesap.giris_izinleri from api_app;
