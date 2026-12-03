-- 0025_oturum_belirteci_donusumu: oturum (yenileme) belirtecinin donusumu ve yeniden kullanim tespiti (S1-11,
-- ADR 0004 degisiklik notu 2026-11-27). `POST /auth/token` her yenilemede opak oturum belirtecini yeni bir
-- nesille degistirir; eski belirtec tekrar sunulursa oturum (belirtec ailesi) iptal edilir.
-- Genislet-daralt: yalniz yeni sutunlar; mevcut oturumlar nesil 0'dir ve ilk yenilemede donusur.
--
-- Donusumden sonraki belirtec `<oturum_id>~<nesil>~<hmac>` bicimindedir (HMAC sunucu sirriyla); eski nesiller bu
-- sayede TABLO BUYUMEDEN dogrulanir. Nesil 0 (Better Auth'un rastgele belirteci) donusurken yalniz SHA-256'si
-- `ilk_belirtec_sha256`'ya yazilir (duz metin saklanmaz).
alter table hesap.oturumlar
  add column belirtec_nesil       integer     not null default 0,
  add column belirtec_degisti_at  timestamptz,
  add column ilk_belirtec_sha256  bytea;

create index oturumlar_ilk_belirtec_sha256_idx on hesap.oturumlar (ilk_belirtec_sha256)
  where ilk_belirtec_sha256 is not null;
