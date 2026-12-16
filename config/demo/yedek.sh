#!/usr/bin/env bash
# DEMO (tek makine) gunluk yedek: mantiksal PostgreSQL dokumu + (istege bagli) S3 hacmi. pgBackRest YOK.
# Sunucuda `deploy` kullanicisiyla, cron'dan calisir (docs/isletim/demo-kurulumu.md "Yedek"):
#   30 3 * * *  /opt/kopru/yedek.sh >>/var/log/kopru-yedek.log 2>&1
#
# Yapar: pg_dumpall --globals-only (roller) + her veritabani icin pg_dump -Fc (api, motivasyon, bildirim, medya)
# -> $YEDEK_DIZINI/<tarih>/ ; basarili olunca eski gunleri siler ve Prometheus textfile metrigi yazar
# (kopru_demo_pgdump_son_basarili_zaman). Bu yedek AYNI makinededir: makine/disk kaybina karsi KORUMAZ; saglayici
# snapshot'i ve makine disina kopya (YEDEK_UZAK_KOMUT) sarttir. Geri yukleme: infra/scripts/geri-yukleme-tatbikati.sh
# mantigi (pg_restore -d <db> --no-owner), ayrinti demo-kurulumu.md.
#
# Ortam degiskenleri (hepsi istege bagli):
#   PG_KONTEYNER        varsayilan kopru-postgres (Kamal accessory adi)
#   YEDEK_DIZINI        varsayilan /var/backups/kopru
#   SAKLAMA_GUN         varsayilan 14
#   YEDEK_S3            evet (varsayilan) | hayir: kopru_s3data hacmini tar.gz olarak da alir (medya dosyalari)
#   S3_HACMI            varsayilan kopru_s3data
#   YEDEK_UZAK_KOMUT    basarili yedekten sonra calisir; $YEDEK_GUN_DIZINI verilir
#                       ornek: 'rclone copy "$YEDEK_GUN_DIZINI" uzak:kopru-demo/$(basename "$YEDEK_GUN_DIZINI")'
#   METRIK_DIZINI       varsayilan /var/lib/node_exporter/textfile_collector (yoksa metrik atlanir)
set -euo pipefail

PG="${PG_KONTEYNER:-kopru-postgres}"
KOK="${YEDEK_DIZINI:-/var/backups/kopru}"
SAKLAMA="${SAKLAMA_GUN:-14}"
METRIK_DIZINI="${METRIK_DIZINI:-/var/lib/node_exporter/textfile_collector}"
VERITABANLARI="${VERITABANLARI:-api motivasyon bildirim medya}"
GUN="$(date +%Y-%m-%d)"
export YEDEK_GUN_DIZINI="$KOK/$GUN"

gunluk() { printf '[yedek %s] %s\n' "$(date +%H:%M:%S)" "$*"; }

mkdir -p "$YEDEK_GUN_DIZINI"
chmod 700 "$KOK" "$YEDEK_GUN_DIZINI"

gunluk "roller (globals)"
docker exec "$PG" pg_dumpall -U postgres --globals-only >"$YEDEK_GUN_DIZINI/globals.sql.tmp"
mv "$YEDEK_GUN_DIZINI/globals.sql.tmp" "$YEDEK_GUN_DIZINI/globals.sql"

for db in $VERITABANLARI; do
  gunluk "pg_dump $db"
  docker exec "$PG" pg_dump -U postgres -Fc "$db" >"$YEDEK_GUN_DIZINI/$db.dump.tmp"
  mv "$YEDEK_GUN_DIZINI/$db.dump.tmp" "$YEDEK_GUN_DIZINI/$db.dump"
done

if [ "${YEDEK_S3:-evet}" = evet ]; then
  gunluk "S3 hacmi (kopru_s3data) -> s3.tar.gz"
  docker run --rm -v "${S3_HACMI:-kopru_s3data}:/veri:ro" -v "$YEDEK_GUN_DIZINI:/yedek" alpine:3 \
    tar czf /yedek/s3.tar.gz.tmp -C /veri .
  mv "$YEDEK_GUN_DIZINI/s3.tar.gz.tmp" "$YEDEK_GUN_DIZINI/s3.tar.gz"
fi

# Dump dosyalari bos/bozuk degil mi: pg_restore --list ozeti okuyabilmeli.
for db in $VERITABANLARI; do
  docker exec -i "$PG" pg_restore --list <"$YEDEK_GUN_DIZINI/$db.dump" >/dev/null
done
gunluk "dump'lar okunabilir"

if [ -n "${YEDEK_UZAK_KOMUT:-}" ]; then
  gunluk "makine disina kopya"
  sh -c "$YEDEK_UZAK_KOMUT"
fi

# Eski gunleri sil (yalniz YYYY-MM-DD adli dizinler).
find "$KOK" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' -mtime "+$SAKLAMA" -exec rm -rf {} +

if [ -d "$METRIK_DIZINI" ]; then
  {
    echo "# HELP kopru_demo_pgdump_son_basarili_zaman Son basarili demo mantiksal yedeginin unix zamani (saniye)."
    echo "# TYPE kopru_demo_pgdump_son_basarili_zaman gauge"
    echo "kopru_demo_pgdump_son_basarili_zaman $(date +%s)"
  } >"$METRIK_DIZINI/kopru_demo_pgdump.prom.tmp" && mv "$METRIK_DIZINI/kopru_demo_pgdump.prom.tmp" "$METRIK_DIZINI/kopru_demo_pgdump.prom"
fi
gunluk "tamam: $YEDEK_GUN_DIZINI"
