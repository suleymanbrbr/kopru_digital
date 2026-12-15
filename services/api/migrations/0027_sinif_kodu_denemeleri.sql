-- 0027_sinif_kodu_denemeleri: sinif kodu basarisiz deneme sayaci (kaba kuvvet siniri) icin kopyalar arasi paylasilan
-- kalici sayac. Onceden her api sureci kendi bellek ici `Map`'ini tutuyordu; N kopya varken sinir N kati gevsiyordu.
-- Genislet-daralt: yalniz yeni tablo.
--
-- Kiracisiz tablo (RLS yok): kod cozme giris oncesi/kurum disi bir akistir (ADR 0003 madde 6); sayac anahtari
-- kullanici/IP'dir, `kurum_id` tasimaz. Kisisel veri yok: anahtar `hmac_sha256(BETTER_AUTH_SECRET, 'ip:<ip>' | 'kullanici:<id>')`
-- ozetidir (duz IP/kullanici kimligi saklanmaz). Erisim yalniz `BasarisizDenemeSiniri` uzerinden; uygulama rolu
-- `hesap` semasindaki varsayilan yetkilerle (select/insert/update/delete) okur ve yazar, temizligi `api_sistem` yapar.
-- Satirlar pencere (15 dk) + engel (15 dk) bittikten sonra gunluk bakimla silinir (`sistem/kimlik-temizlik.ts`).

create table hesap.sinif_kodu_denemeleri (
  id            uuid primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  anahtar_ozeti text        not null,
  pencere_basi  timestamptz not null,
  sayi          integer     not null,
  engel_bitis   timestamptz,
  constraint sinif_kodu_denemeleri_anahtar_uniq unique (anahtar_ozeti),
  constraint sinif_kodu_denemeleri_sayi_chk check (sayi > 0)
);
create index sinif_kodu_denemeleri_updated_at_idx on hesap.sinif_kodu_denemeleri (updated_at);

create trigger sinif_kodu_denemeleri_updated_at_trg
  before update on hesap.sinif_kodu_denemeleri
  for each row execute function ortak.updated_at_ayarla();
