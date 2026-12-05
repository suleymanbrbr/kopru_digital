-- 0026_mufredat_taslak_iptal: platform mufredat editorunde taslak (yayinlanmamis surum) iptali.
-- Genislet-daralt: yalniz yeni nullable sutun ve kismi indeksin yeniden tanimi. Satir silinmez: iptal edilen
-- taslak `iptal_edildi_at` alir (surum_no yeniden kullanilmaz, degisiklik gunlugu denetim izi olarak kalir).

alter table ogrenme.mufredat_surumleri add column iptal_edildi_at timestamptz;
alter table ogrenme.mufredat_surumleri add constraint mufredat_surumleri_iptal_chk
  check (iptal_edildi_at is null or yayinlandi_at is null);

-- Bir katalogta ayni anda en cok bir ACIK taslak (iptal edilenler sayilmaz).
drop index ogrenme.mufredat_surumleri_tek_taslak_idx;
create unique index mufredat_surumleri_tek_taslak_idx
  on ogrenme.mufredat_surumleri (katalog_kodu)
  where yayinlandi_at is null and iptal_edildi_at is null;

-- Platformda "bir surume atanmis kurum sayisi" sorgusu icin.
create index mufredat_atamalari_surum_idx
  on ogrenme.mufredat_atamalari (katalog_kodu, surum_no, kurum_id);
