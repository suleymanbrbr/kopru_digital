-- 0035_silme_eposta_dogrulama (ADR 0004, 2026-12-17 notu): KVKK hesap silme yeniden dogrulamasi e-posta koduyla da
-- yapilabilir. `silme_talepleri.dogrulama_yontemi` kontrolune `eposta_otp` eklenir (genislet: eski degerler gecerli).
alter table hesap.silme_talepleri drop constraint silme_talepleri_yontem_chk;
alter table hesap.silme_talepleri
  add constraint silme_talepleri_yontem_chk check (dogrulama_yontemi in ('otp', 'eposta_otp', 'parola'));
