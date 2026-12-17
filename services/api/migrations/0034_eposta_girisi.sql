-- 0034_eposta_girisi (ADR 0004 "e-posta kodu ikinci giris yontemi", ADR 0012 davet hedefi): telefon OTP'nin yanina
-- 6 haneli e-posta kodu. Genislet-daralt: yalniz nullable sutun, yeni kismi indeks ve yeni fonksiyon.
--
-- 1) `kullanicilar.eposta_atandi_at`: adres PLATFORM (admin) tarafindan, sahibi dogrulamadan atanmissa atama
--    ani. Admin "kuruma uye ekle" ile e-posta girince hesap bu adresle, dogrulanmamis olarak acilir; ilk e-posta
--    kodu girisinde adres dogrulanir ve sutun bosalir. Kullanicinin kendi yazdigi (profilden) dogrulanmamis adres
--    bu isareti TASIMAZ: bu fark, bir baskasinin yanlis/kotu niyetle yazdigi adresin gercek sahibine hesap
--    devretmesini onler (kod: `eposta-otp-yollari.ts`, ADR 0004 notu).
-- 2) Davet hedef e-postasi icin bekleyen davet indeksi ve `hesap.epostaya_bekleyen_davet_var_mi`: telefondaki
--    `telefona_bekleyen_davet_var_mi` (0029) ile ayni desen. Giris oncesi kiraci baglami yoktur ve `davetler`
--    RLS'lidir; dar kapsamli SECURITY DEFINER, yalniz boolean.

alter table hesap.kullanicilar add column eposta_atandi_at timestamptz;

create index davetler_hedef_eposta_bekleyen_idx on hesap.davetler (hedef_eposta)
  where durum = 'bekliyor' and hedef_eposta is not null;

create function hesap.epostaya_bekleyen_davet_var_mi(p_eposta citext)
  returns boolean
  language sql stable security definer set search_path = hesap, pg_temp
  as $$ select exists (
          select 1 from hesap.davetler d
           where d.hedef_eposta = p_eposta
             and d.durum = 'bekliyor'
             and d.expires_at > now()
             and d.kullanim_sayisi < d.max_kullanim) $$;

revoke all on function hesap.epostaya_bekleyen_davet_var_mi(citext) from public;
grant execute on function hesap.epostaya_bekleyen_davet_var_mi(citext) to api_app, api_sistem;
