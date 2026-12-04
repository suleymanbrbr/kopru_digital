-- 0007_abonelik_kotasi: `abonelik.abonelik.degisti.v1` kopyasi icin ayri siralama sutunu.
-- `son_olay_at` hesap (kurum durumu) olaylarinindir; iki olay turu birbirinin siralamasini bozmasin diye
-- abonelik olaylari kendi zamanini tasir. Kota (`medya_kota_bayt`), `plan_kodu`, `abonelik_durumu` zaten vardi.
alter table medya.kurum_kopyalari add column abonelik_son_olay_at timestamptz;
