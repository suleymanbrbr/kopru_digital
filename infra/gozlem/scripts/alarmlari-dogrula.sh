#!/usr/bin/env bash
# Alarm kurallarini yerel otel-lgtm konteynerindeki promtool ile dogrular:
#   1. `promtool check rules`  : soz dizimi
#   2. `promtool test rules`   : alarmlar.test.yaml birim testleri (sentetik serilerle tetiklenme/susma:
#                                disk, WAL, replikasyon yuvasi, yedek yasi, exporter yok, iptal kontrolu atlandi)
# Kullanim: infra/gozlem/scripts/alarmlari-dogrula.sh   (once: pnpm infra:up)
set -euo pipefail
KONTEYNER="${LGTM_KONTEYNER:-kopru-otel-lgtm-1}"
DIZIN="$(cd "$(dirname "$0")/.." && pwd)/alarmlar"
PROMTOOL=/otel-lgtm/prometheus/promtool
docker exec "$KONTEYNER" rm -rf /tmp/alarmlar
docker exec "$KONTEYNER" mkdir -p /tmp/alarmlar
docker cp "$DIZIN/alarmlar.yaml" "$KONTEYNER:/tmp/alarmlar/alarmlar.yaml"
docker cp "$DIZIN/alarmlar.test.yaml" "$KONTEYNER:/tmp/alarmlar/alarmlar.test.yaml"
docker exec "$KONTEYNER" "$PROMTOOL" check rules /tmp/alarmlar/alarmlar.yaml
docker exec -w /tmp/alarmlar "$KONTEYNER" "$PROMTOOL" test rules alarmlar.test.yaml
