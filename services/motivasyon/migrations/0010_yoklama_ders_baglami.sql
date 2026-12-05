-- 0010_yoklama_ders_baglami: yoklama XP'sinin hangi derse ait oldugu.
-- Yoklamasi alinmis ders iptal edilince (`ders.ders.degisti`, `iptal_edildi`) o dersin yoklama XP'si geri
-- alinir; ozne (yoklama) ile ders arasindaki baglanti burada tutulur. Eski satirlarda bos kalir (geri alinmaz).
alter table motivasyon.xp_ozne_durumlari add column baglam_id uuid;
create index xp_ozne_durumlari_baglam_idx on motivasyon.xp_ozne_durumlari (kural_kodu, baglam_id)
  where baglam_id is not null and etkin;
