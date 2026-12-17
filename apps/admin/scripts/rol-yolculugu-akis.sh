#!/usr/bin/env bash
# Rol yolculugu, GERCEK yigin (canliya en yakin hal): kapali kayit + izin listesi zorunlu + SMS_SAGLAYICI=demo,
# e-posta Mailpit (SMTP). Ayaga kalkanlar: api (+worker), motivasyon (+worker), bildirim (+worker), medya (+worker),
# admin, web; kendi konteynerleri: NATS, Mailpit, RustFS (S3). Sonra sirayla:
#   1. admin: kurum olustur (telefon), uye yonetimi, taklit (admin ici)      [kapali-kayit.spec]
#   2. web:   kapali kayit: davet, kabul, davetsiz giris reddi              [kapali-kayit-akisi.spec]
#   3. admin: taklit -> "Web uygulamasinda ac" -> salt okunur serit, yazma reddi, cikis  [taklit-web.spec]
#   4. admin: kurum (e-postayla atanan yonetici); web: e-posta kodu girisi  [eposta-giris*.spec]
#   5. web:   rol yolculugu: yonetici -> ogretmen -> ogrenci, bildirimler (NATS)  [rol-yolculugu-akisi.spec]
# Ortam: PLAYWRIGHT_CHROME_PATH, BEKLE_SN (varsayilan 120), SADECE_YIGIN=1 (yalniz yigini kaldirir, ortam dosyasini
# $ORTAM_DOSYASI'na yazar ve bekler; ctrl-c ile kapanir), ASAMALAR="1 2 3 4 5" (yalniz bu asamalar).
# On kosul: Docker'da kopru-postgres-1 (5433). Konteynerler/surecler yalniz bu betikten; sonunda kaldirilir.
set -euo pipefail

KOK="$(cd "$(dirname "$0")/../../.." && pwd)"
P="${PORT_TABANI:-42010}"
API_PORT=$P MOT_PORT=$((P + 1)) BIL_PORT=$((P + 2)) MEDYA_PORT=$((P + 3)) ADMIN_PORT=$((P + 4)) WEB_PORT=$((P + 5))
NATS_PORT=$((P + 6)) SMTP_PORT=$((P + 7)) MAILPIT_PORT=$((P + 8)) S3_PORT=$((P + 9))
DB_API=kopru_v1_api DB_MOT=kopru_v1_mot DB_BIL=kopru_v1_bil DB_MED=kopru_v1_med
DEMO_KOD="${DEMO_KOD:-482915}"
EKRAN_DIZINI="${GERCEK_EKRAN_DIZINI:-$KOK/docs/ekranlar/rol-yolculugu}"
BEKLE_SN="${BEKLE_SN:-120}"
ASAMALAR="${ASAMALAR:-1 2 3 4 5}"
TMP="$(mktemp -d)"
ORTAM_DOSYASI="${ORTAM_DOSYASI:-$TMP/ortam.env}"
PIDS=""
PG() { docker exec kopru-postgres-1 psql -U postgres "$@"; }
CONTAINERS="kopru-mailpit-v1 kopru-nats-v1 kopru-s3-v1"

temizle() {
  local p
  for p in $PIDS; do kill "$p" 2>/dev/null || true; done
  sleep 1
  for p in $PIDS; do kill -9 "$p" 2>/dev/null || true; done
  for port in $API_PORT $MOT_PORT $BIL_PORT $MEDYA_PORT $ADMIN_PORT $WEB_PORT; do
    lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true
  done
  # shellcheck disable=SC2086
  docker rm -f $CONTAINERS >/dev/null 2>&1 || true
  for db in $DB_API $DB_MOT $DB_BIL $DB_MED; do PG -qc "drop database if exists $db with (force)" >/dev/null 2>&1 || true; done
  echo "kayitlar: $TMP"
}
trap temizle EXIT
adim() { printf '\n== %s\n' "$*"; }
bekle_http() { # $1 ad $2 url $3 log
  local i
  for i in $(seq 1 "$BEKLE_SN"); do curl -fsS "$2" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "$1 acilmadi ($2; log: $3)"; exit 1
}

adim "Konteynerler (Mailpit, NATS, S3)"
# shellcheck disable=SC2086
docker rm -f $CONTAINERS >/dev/null 2>&1 || true
docker run -d --name kopru-mailpit-v1 -p "$SMTP_PORT:1025" -p "$MAILPIT_PORT:8025" axllent/mailpit >/dev/null
docker run -d --name kopru-nats-v1 -p "$NATS_PORT:4222" nats:2 -js >/dev/null
docker run -d --name kopru-s3-v1 -p "$S3_PORT:9000" -e RUSTFS_ACCESS_KEY=kopru -e RUSTFS_SECRET_KEY=kopru-dev-secret rustfs/rustfs:latest >/dev/null

YONETICI="+905551230077"   # platform yoneticisi (izin listesi tohumu; demo kodla girer)
YONETICI2="+905551230078"  # taklit asamasi (her platform yoneticisi ilk giriste kendi 2FA kurulumunu yapar)
YONETICI3="+905551230079"  # e-posta asamasi
SAHIP="+905551230101"      # kurum 1 sahibi (admin'den atanir)
UYE="+905551230102"        # kurum 1'e admin'den eklenen ogretmen
OGRETMEN="+905551230103"
OGRENCI="+905551230104"
YANLIS="+905551230105"
YABANCI="+905551230199"    # davetsiz, uyeliksiz: giris reddedilmeli
RUN="$RANDOM$RANDOM"

export NATS_URL="nats://localhost:$NATS_PORT"
export API_DATABASE_OWNER_URL="postgres://postgres:postgres@localhost:5433/$DB_API"
export API_DATABASE_URL="postgres://api_app:api_app@localhost:5433/$DB_API"
export API_DATABASE_SISTEM_URL="postgres://api_sistem:api_sistem@localhost:5433/$DB_API"
export API_APP_PASSWORD=api_app API_SISTEM_PASSWORD=api_sistem
export API_PORT API_PUBLIC_URL="http://localhost:$API_PORT" API_WEB_URL="http://localhost:$WEB_PORT" WEB_URL="http://localhost:$WEB_PORT"
export API_PLATFORM_IP_IZINLI=127.0.0.1/32,::1/128 API_TRUST_PROXY=127.0.0.1/32,::1/128
export API_MEDYA_URL="http://127.0.0.1:$MEDYA_PORT" API_BILDIRIM_URL="http://127.0.0.1:$BIL_PORT" API_MOTIVASYON_URL="http://127.0.0.1:$MOT_PORT"
export KURUM_ACMA=platform GIRIS_IZIN_LISTESI=zorunlu SMS_SAGLAYICI=demo DEMO_GIRIS_KODU="$DEMO_KOD"
export GIRIS_IZINLI_TELEFONLAR="$YONETICI,$YONETICI2,$YONETICI3"
export EPOSTA_SAGLAYICI=smtp SMTP_HOST=127.0.0.1 SMTP_PORT="$SMTP_PORT" SMTP_SECURE=false
export API_KAYNAK_PAROLA_ANAHTARI="$(printf '%032d' 7 | base64)"
export MOTIVASYON_DATABASE_OWNER_URL="postgres://postgres:postgres@localhost:5433/$DB_MOT"
export MOTIVASYON_APP_PASSWORD=motivasyon_app MOTIVASYON_SISTEM_PASSWORD=motivasyon_sistem
export MOTIVASYON_DATABASE_URL="postgres://motivasyon_app:motivasyon_app@localhost:5433/$DB_MOT"
export MOTIVASYON_DATABASE_SISTEM_URL="postgres://motivasyon_sistem:motivasyon_sistem@localhost:5433/$DB_MOT"
export MOTIVASYON_PORT="$MOT_PORT" MOTIVASYON_AUTH_ENABLED=true MOTIVASYON_PLATFORM_IP_IZINLI=127.0.0.1/32,::1/128
export BILDIRIM_DATABASE_OWNER_URL="postgres://postgres:postgres@localhost:5433/$DB_BIL"
export BILDIRIM_APP_PASSWORD=bildirim_app BILDIRIM_SISTEM_PASSWORD=bildirim_sistem
export BILDIRIM_DATABASE_URL="postgres://bildirim_app:bildirim_app@localhost:5433/$DB_BIL"
export BILDIRIM_DATABASE_SISTEM_URL="postgres://bildirim_sistem:bildirim_sistem@localhost:5433/$DB_BIL"
export BILDIRIM_PORT="$BIL_PORT" BILDIRIM_AUTH_ENABLED=true BILDIRIM_PUSH_SAGLAYICI=log
export MEDYA_DATABASE_OWNER_URL="postgres://postgres:postgres@localhost:5433/$DB_MED"
export MEDYA_APP_PASSWORD=medya_app MEDYA_SISTEM_PASSWORD=medya_sistem
export MEDYA_DATABASE_URL="postgres://medya_app:medya_app@localhost:5433/$DB_MED"
export MEDYA_DATABASE_SISTEM_URL="postgres://medya_sistem:medya_sistem@localhost:5433/$DB_MED"
export MEDYA_PORT MEDYA_AUTH_ENABLED=true MEDYA_S3_BUCKET=v1-medya MEDYA_S3_KOVA_YAPILANDIR=true MEDYA_BAKIM_ARALIK_MS=2000
export MEDYA_S3_ENDPOINT="http://localhost:$S3_PORT" MEDYA_S3_GENEL_ENDPOINT="http://localhost:$S3_PORT"
export MEDYA_S3_ACCESS_KEY_ID=kopru MEDYA_S3_SECRET_ACCESS_KEY=kopru-dev-secret MEDYA_CORS_ORIGINS="http://localhost:$WEB_PORT" CORS_ORIGINS="http://localhost:$WEB_PORT"
export JWKS_URL="http://localhost:$API_PORT/.well-known/jwks.json" JWT_ISSUER="http://localhost:$API_PORT"
export API_URL="http://localhost:$API_PORT" MOTIVASYON_URL="http://localhost:$MOT_PORT" BILDIRIM_URL="http://localhost:$BIL_PORT" MEDYA_URL="http://localhost:$MEDYA_PORT"

adim "Veritabanlari, derleme, gocler"
for db in $DB_API $DB_MOT $DB_BIL $DB_MED; do
  PG -qc "drop database if exists $db with (force)" >/dev/null 2>&1 || true
  docker exec kopru-postgres-1 createdb -U postgres "$db"
done
(cd "$KOK" && pnpm --filter '@kopru/api...' --filter '@kopru/motivasyon...' --filter '@kopru/bildirim...' --filter '@kopru/medya...' --filter '@kopru/web^...' --filter '@kopru/admin^...' build >"$TMP/build.log" 2>&1)
for s in api motivasyon bildirim medya; do (cd "$KOK" && pnpm --filter "@kopru/$s" db:migrate 2>&1 | tail -1); done

adim "Servisler ve worker'lar (watch'siz)"
for s in api motivasyon bildirim medya; do
  (cd "$KOK/services/$s" && exec node dist/main.js >"$TMP/$s.log" 2>&1) &
  PIDS="$PIDS $!"
  (cd "$KOK/services/$s" && exec node dist/worker.js >"$TMP/$s-worker.log" 2>&1) &
  PIDS="$PIDS $!"
done
bekle_http api "http://localhost:$API_PORT/health" "$TMP/api.log"
bekle_http motivasyon "http://localhost:$MOT_PORT/health" "$TMP/motivasyon.log"
bekle_http bildirim "http://localhost:$BIL_PORT/health" "$TMP/bildirim.log"
bekle_http medya "http://localhost:$MEDYA_PORT/health" "$TMP/medya.log"
for y in "$YONETICI" "$YONETICI2" "$YONETICI3"; do (cd "$KOK" && pnpm --silent --filter @kopru/api platform:yonetici-ekle -- "$y" --rol yonetici >/dev/null); done

adim "Admin ve web (gercek mod) build + start"
(cd "$KOK/apps/admin" && NEXT_PUBLIC_API_MOCK=0 pnpm build >"$TMP/admin-build.log" 2>&1)
(cd "$KOK/apps/admin" && NEXT_PUBLIC_API_MOCK=0 exec pnpm exec next start --port "$ADMIN_PORT" >"$TMP/admin.log" 2>&1) &
PIDS="$PIDS $!"
(cd "$KOK/apps/web" && NEXT_PUBLIC_API_MOCK=0 pnpm build >"$TMP/web-build.log" 2>&1)
(cd "$KOK/apps/web" && NEXT_PUBLIC_API_MOCK=0 WEB_GUVENILEN_PROXY_SAYISI=1 WEB_CSP_EK_KAYNAKLAR="http://localhost:$S3_PORT" exec pnpm exec next start --port "$WEB_PORT" >"$TMP/web.log" 2>&1) &
PIDS="$PIDS $!"
bekle_http admin "http://localhost:$ADMIN_PORT/giris" "$TMP/admin.log"
bekle_http web "http://localhost:$WEB_PORT/giris" "$TMP/web.log"

cat >"$ORTAM_DOSYASI" <<ENV
export API_URL=$API_URL MEDYA_URL=$MEDYA_URL BILDIRIM_URL=$BILDIRIM_URL MOTIVASYON_URL=$MOTIVASYON_URL
export E2E_ADMIN_PORT=$ADMIN_PORT E2E_WEB_PORT=$WEB_PORT GERCEK_API_URL=$API_URL GERCEK_MAILPIT_URL=http://localhost:$MAILPIT_PORT MAILPIT_URL=http://localhost:$MAILPIT_PORT
export API_ADMIN_DATABASE_URL=postgres://postgres:postgres@localhost:5433/$DB_API BILDIRIM_ADMIN_DATABASE_URL=postgres://postgres:postgres@localhost:5433/$DB_BIL
export GERCEK_DEMO_KOD=$DEMO_KOD GERCEK_YONETICI=$YONETICI GERCEK_SAHIP=$SAHIP GERCEK_UYE=$UYE GERCEK_OGRETMEN=$OGRETMEN GERCEK_OGRENCI=$OGRENCI GERCEK_YANLIS=$YANLIS GERCEK_YABANCI=$YABANCI GERCEK_RUN=$RUN
export GERCEK_MOTIVASYON_URL=$MOTIVASYON_URL GERCEK_API_LOG=$TMP/api.log
ENV
echo "ortam: $ORTAM_DOSYASI (loglar: $TMP)"
if [ "${SADECE_YIGIN:-0}" = "1" ]; then echo "yigin hazir; bekleniyor"; while true; do sleep 3600; done; fi

set -a
# shellcheck disable=SC1090
. "$ORTAM_DOSYASI"
set +a
D1="$TMP/durum1.json"; D2="$TMP/durum2.json"
export GERCEK_EKRAN_DIZINI="$EKRAN_DIZINI"
yonetici() { (cd "$KOK/apps/admin" && pnpm exec playwright test --config playwright.gercek.config.ts "$@"); }
web() { (cd "$KOK/apps/web" && pnpm exec playwright test --config playwright.gercek.config.ts "$@"); }
for a in $ASAMALAR; do
  case "$a" in
    1) adim "Asama 1: admin kurum olusturma/uye/taklit"; GERCEK_DURUM_DOSYASI="$D1" yonetici e2e-gercek/kapali-kayit.spec.ts ;;
    2) adim "Asama 2: web kapali kayit"; GERCEK_DURUM_DOSYASI="$D1" web e2e-gercek/kapali-kayit-akisi.spec.ts ;;
    3) adim "Asama 3: taklit web"
       GERCEK_YONETICI="$YONETICI2" GERCEK_KURUM1="$(jq -r .kurumAdi "$D1")" GERCEK_KURUM1_ID="$(jq -r .kurumId "$D1")" yonetici e2e-gercek/taklit-web.spec.ts ;;
    4) adim "Asama 4: e-posta girisi"
       GERCEK_YONETICI="$YONETICI3" GERCEK_DURUM_DOSYASI="$D2" yonetici e2e-gercek/eposta-giris.spec.ts
       GERCEK_DURUM_DOSYASI="$D2" web e2e-gercek/eposta-giris-akisi.spec.ts ;;
    5) adim "Asama 5: rol yolculugu"; GERCEK_DURUM_DOSYASI="$D1" web e2e-gercek/rol-yolculugu-akisi.spec.ts ;;
  esac
done
