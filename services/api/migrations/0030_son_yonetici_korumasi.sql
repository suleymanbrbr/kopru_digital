-- 0030_son_yonetici_korumasi (ADR 0012): kurumun "en az bir etkin sahibi olmali" degismezi, "en az bir etkin sahip
-- ya da yonetici" olarak gevsetilir. Platform yoneticisi kurumu yonetici atayarak (sahipsiz) acabilir ve son
-- sahibi yonetici rolune dusurebilir; kurum yine de sahip-duzeyi bir yonetimle kalir (abonelik ve odeme isleri
-- platformdan yurur). Tetikleyici ayni (sahip satirinin guncellenmesi/silinmesinde, islem sonunda); yalniz
-- islevin saydigi roller genisler. Genislet-daralt: yalniz islev govdesi degisir.
create or replace function hesap.son_sahip_korumasi() returns trigger
  language plpgsql as $$
begin
  if exists (select 1 from hesap.kurumlar k where k.id = old.kurum_id)
     and not exists (
       select 1 from hesap.uyelikler u
       where u.kurum_id = old.kurum_id and u.rol in ('sahip', 'yonetici') and u.durum = 'aktif') then
    raise exception 'son_sahip_ayrilamaz' using errcode = 'integrity_constraint_violation';
  end if;
  return null;
end $$;

-- Tetikleyici kosulu da genisler: yalniz yoneticisi olan (sahipsiz) kurumda son etkin yoneticinin ayrilmasi da
-- veritabani duzeyinde engellenir (uygulama kontrolu `son_yonetici_engeli` tek savunma kalmasin).
drop trigger uyelikler_sahip_var_trg on hesap.uyelikler;
create constraint trigger uyelikler_sahip_var_trg
  after update or delete on hesap.uyelikler
  deferrable initially deferred
  for each row when (old.rol in ('sahip', 'yonetici') and old.durum = 'aktif')
  execute function hesap.son_sahip_korumasi();
