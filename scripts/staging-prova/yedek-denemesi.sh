#!/usr/bin/env bash
# Staging provasi: yedek alma ve geri yukleme denemesi (senaryo.sh'den SONRA, ayni sunucuda).
#
#   scripts/staging-prova/yedek-denemesi.sh
#
# 1) Calisan staging PostgreSQL'ine (accessory kopru-postgres) isaretleyici veri yazar.
# 2) infra/scripts/geri-yukleme-tatbikati.sh'yi SUNUCU icinde calistirir (mantiksal: pg_dump/pg_restore; fiziksel:
#    pg_basebackup + kurtarma), geri yuklenen kopyada satir/RLS/rol sayilarini kaynakla karsilastirir.
# 3) Yedek yasi metrigini (alarm girdisi) ve disk/WAL gostergelerini sunucuda okur.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
PROVA=scripts/staging-prova/prova.sh
sunucu() { "$PROVA" sunucu "$@"; }

echo "=== 1. Isaretleyici veri (api veritabani)"
sunucu docker exec kopru-postgres psql -U postgres -d api -X -q -c \
  "create table if not exists public.prova_yedek(id int primary key, ad text); insert into public.prova_yedek values (1,'yedekten-gelmeli') on conflict do nothing;"

echo "=== 2. Geri yukleme tatbikati (sunucu icinde)"
docker cp infra/scripts/geri-yukleme-tatbikati.sh kopru-prova-sunucu:/tmp/tatbikat.sh
docker exec kopru-prova-sunucu chmod 755 /tmp/tatbikat.sh
sunucu env KAYNAK_KONTEYNER=kopru-postgres HEDEF_PORT=41815 /tmp/tatbikat.sh hepsi

echo "=== 3. Alarm girdileri: disk, WAL, arsiv durumu"
sunucu df -h /var/lib/docker | tail -1
sunucu docker exec kopru-postgres psql -U postgres -X -At -c \
  "select 'wal_dizini_boyut', pg_size_pretty(sum(size)) from pg_ls_waldir()"
sunucu docker exec kopru-postgres psql -U postgres -X -At -c \
  "select 'arsiv', archived_count, failed_count, coalesce(last_archived_time::text,'-') from pg_stat_archiver"
