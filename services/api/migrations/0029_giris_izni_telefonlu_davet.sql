-- 0029_giris_izni_telefonlu_davet (ADR 0012, kapali kayit modeli): giris izni uc kaynaktan gelir (platform listesi,
-- etkin uyelik, bekleyen telefonlu davet). Davet kaynagi OTP istegi aninda sorgulanir; o an kiraci baglami yoktur
-- (kullanici henuz giris yapmadi) ve `davetler` RLS'lidir. Bu yuzden dar kapsamli SECURITY DEFINER fonksiyonu
-- (`davet_coz` ile ayni desen, ADR 0003 madde 6): yalniz boolean dondurur, davet icerigi / kurum sizmaz.
-- Genislet-daralt: yeni fonksiyon + yeni kismi indeks; mevcut sema degismez.

create index davetler_hedef_telefon_bekleyen_idx on hesap.davetler (hedef_telefon_e164)
  where durum = 'bekliyor' and hedef_telefon_e164 is not null;

create function hesap.telefona_bekleyen_davet_var_mi(p_telefon text)
  returns boolean
  language sql stable security definer set search_path = hesap, pg_temp
  as $$ select exists (
          select 1 from hesap.davetler d
           where d.hedef_telefon_e164 = p_telefon
             and d.durum = 'bekliyor'
             and d.expires_at > now()
             and d.kullanim_sayisi < d.max_kullanim) $$;

revoke all on function hesap.telefona_bekleyen_davet_var_mi(text) from public;
grant execute on function hesap.telefona_bekleyen_davet_var_mi(text) to api_app, api_sistem;
