#!/usr/bin/env bash
# E-posta kodu girisi (ADR 0004, 2026-12-17) gercek denemesi: api (EPOSTA_SAGLAYICI=smtp -> Mailpit) + admin + web
# ayaga kalkar; admin akisi (e-postayla kurum yoneticisi ata), ardindan web akisi (yonetici e-posta koduyla girer,
# ogretmeni e-postayla, ogrenciyi telefonla davet eder; ogretmen mailden baglantiyi acip girer ve kabul eder;
# yabanci adres reddedilir; telefonlu kullanici Hesabim'dan e-posta ekler, dogrular ve e-postayla ayni hesaba girer).
# Konteynerler ve surecler yalniz bu betiktendir ve sonunda kapatilir/silinir.
# On kosul: Docker'da kopru-postgres-1 (5433) calisir. Portlar (degistirilebilir): API_PORT=41830 ADMIN_PORT=41833
# WEB_PORT=41834 NATS_PORT=4252 SMTP_PORT=41835 MAILPIT_PORT=41836. Ortam: PLAYWRIGHT_CHROME_PATH, BEKLE_SN.
set -euo pipefail

KOK="$(cd "$(dirname "$0")/../../.." && pwd)"
API_PORT="${API_PORT:-41830}"
ADMIN_PORT="${ADMIN_PORT:-41833}"
WEB_PORT="${WEB_PORT:-41834}"
NATS_PORT="${NATS_PORT:-4252}"
SMTP_PORT="${SMTP_PORT:-41835}"
MAILPIT_PORT="${MAILPIT_PORT:-41836}"
DB_API="${DB_API:-kopru_u2_api}"
DEMO_KOD="${DEMO_KOD:-482915}"
EKRAN_DIZINI="${GERCEK_EKRAN_DIZINI:-$KOK/docs/ekranlar/eposta-giris}"
TMP="$(mktemp -d)"
PIDS=""
PG() { docker exec kopru-postgres-1 psql -U postgres "$@"; }

temizle() {
  local p
  for p in $PIDS; do kill "$p" 2>/dev/null || true; done
  sleep 1
  for p in $PIDS; do kill -9 "$p" 2>/dev/null || true; done
  for port in "$API_PORT" "$ADMIN_PORT" "$WEB_PORT"; do
    lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true
  done
  docker rm -f kopru-mailpit-u2 kopru-nats-u2 >/dev/null 2>&1 || true
  PG -qc "drop database if exists $DB_API with (force)" >/dev/null 2>&1 || true
  echo "kayitlar: $TMP"
}
trap temizle EXIT
adim() { printf '\n== %s\n' "$*"; }

adim "Mailpit ve NATS konteynerleri"
docker rm -f kopru-mailpit-u2 kopru-nats-u2 >/dev/null 2>&1 || true
docker run -d --name kopru-mailpit-u2 -p "$SMTP_PORT:1025" -p "$MAILPIT_PORT:8025" axllent/mailpit >/dev/null
docker run -d --name kopru-nats-u2 -p "$NATS_PORT:4222" nats:2 -js >/dev/null

# Platform yoneticisi telefonu (demo kodla girer; izin listesi tohumu).
YONETICI="+905551230042"
export NATS_URL="nats://localhost:$NATS_PORT"
export API_DATABASE_OWNER_URL="postgres://postgres:postgres@localhost:5433/$DB_API"
export API_DATABASE_URL="postgres://api_app:api_app@localhost:5433/$DB_API"
export API_DATABASE_SISTEM_URL="postgres://api_sistem:api_sistem@localhost:5433/$DB_API"
export API_APP_PASSWORD=api_app API_SISTEM_PASSWORD=api_sistem
export API_PORT API_PUBLIC_URL="http://localhost:$API_PORT" WEB_URL="http://localhost:$WEB_PORT"
export API_PLATFORM_IP_IZINLI=127.0.0.1/32,::1/128
export API_TRUST_PROXY=127.0.0.1/32,::1/128
export KURUM_ACMA=platform GIRIS_IZIN_LISTESI=zorunlu SMS_SAGLAYICI=demo DEMO_GIRIS_KODU="$DEMO_KOD"
export GIRIS_IZINLI_TELEFONLAR="$YONETICI"
export EPOSTA_SAGLAYICI=smtp SMTP_HOST=127.0.0.1 SMTP_PORT="$SMTP_PORT" SMTP_SECURE=false
export API_URL="http://localhost:$API_PORT" MOTIVASYON_URL="http://localhost:1" BILDIRIM_URL="http://localhost:1" MEDYA_URL="http://localhost:1"
export JWKS_URL="http://localhost:$API_PORT/.well-known/jwks.json" JWT_ISSUER="http://localhost:$API_PORT"

adim "Veritabani, derleme ve gocler"
PG -qc "drop database if exists $DB_API with (force)" >/dev/null 2>&1 || true
docker exec kopru-postgres-1 createdb -U postgres "$DB_API"
(cd "$KOK" && pnpm --filter @kopru/api... build >"$TMP/build.log" 2>&1)
(cd "$KOK" && pnpm --filter @kopru/api db:migrate 2>&1 | tail -1)

adim "api (watch'siz)"
(cd "$KOK/services/api" && exec node dist/main.js >"$TMP/api.log" 2>&1) &
PIDS="$PIDS $!"
BEKLE_SN="${BEKLE_SN:-90}"
for i in $(seq 1 "$BEKLE_SN"); do
  if curl -fsS "http://localhost:$API_PORT/health" >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "http://localhost:$API_PORT/health" >/dev/null 2>&1 || { echo "api acilmadi (log: $TMP/api.log)"; exit 1; }
echo "yontemler: $(curl -fsS "http://localhost:$API_PORT/auth/yontemler")"
(cd "$KOK" && pnpm --silent --filter @kopru/api platform:yonetici-ekle -- "$YONETICI" --rol yonetici >/dev/null)

adim "Admin ve web (gercek mod) build + start"
(cd "$KOK/apps/admin" && NEXT_PUBLIC_API_MOCK=0 pnpm build >"$TMP/admin-build.log" 2>&1)
(cd "$KOK/apps/admin" && NEXT_PUBLIC_API_MOCK=0 exec pnpm exec next start --port "$ADMIN_PORT" >"$TMP/admin.log" 2>&1) &
PIDS="$PIDS $!"
(cd "$KOK/apps/web" && NEXT_PUBLIC_API_MOCK=0 pnpm build >"$TMP/web-build.log" 2>&1)
(cd "$KOK/apps/web" && NEXT_PUBLIC_API_MOCK=0 exec pnpm exec next start --port "$WEB_PORT" >"$TMP/web.log" 2>&1) &
PIDS="$PIDS $!"
for i in $(seq 1 "$BEKLE_SN"); do
  if curl -fsS "http://localhost:$ADMIN_PORT/giris" >/dev/null 2>&1 && curl -fsS "http://localhost:$WEB_PORT/giris" >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "http://localhost:$ADMIN_PORT/giris" >/dev/null 2>&1 || { echo "admin acilmadi (log: $TMP/admin.log)"; exit 1; }
curl -fsS "http://localhost:$WEB_PORT/giris" >/dev/null 2>&1 || { echo "web acilmadi (log: $TMP/web.log)"; exit 1; }

adim "Playwright: admin, sonra web"
export GERCEK_YONETICI="$YONETICI" GERCEK_DEMO_KOD="$DEMO_KOD" GERCEK_EKRAN_DIZINI="$EKRAN_DIZINI"
export GERCEK_DURUM_DOSYASI="$TMP/durum.json" GERCEK_MAILPIT_URL="http://localhost:$MAILPIT_PORT"
export GERCEK_RUN="$RANDOM$RANDOM"
(cd "$KOK/apps/admin" && E2E_ADMIN_PORT="$ADMIN_PORT" pnpm exec playwright test --config playwright.gercek.config.ts e2e-gercek/eposta-giris.spec.ts)
(cd "$KOK/apps/web" && E2E_WEB_PORT="$WEB_PORT" pnpm exec playwright test --config playwright.gercek.config.ts e2e-gercek/eposta-giris-akisi.spec.ts)
