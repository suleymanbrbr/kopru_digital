#!/usr/bin/env bash
# Guvenlik akisi 2 (denetim S1): gercek api sureci uzerinde curl ile
#  (a) kimliksiz/bozuk/alg=none belirteci 401,
#  (b) CORS: izinsiz origin icin Access-Control-Allow-Origin yok,
#  (c) webhook govde siniri 413,
#  (d) uretimde AUTH_ENABLED=false ile ortam dogrulamasi reddeder (S1-02).
# bash 3.2 uyumlu, tekrar calistirilabilir. Kullanim (kokten):
#   API=http://localhost:41822 services/api/scripts/guvenlik-akisi-2.sh
# On kosul: api ayri veritabaninda calisiyor (bkz. guvenlik-akisi.sh basligi). E-posta giris kilidi adimi kaldirildi:
# tek giris yontemi telefon OTP'dir (ADR 0004, 2026-12-04).
set -euo pipefail

API="${API:-http://localhost:41822}"

adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2 (beklenen $3)"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' "$@"; }
# bash 3.2: $(...) icinde ic ice tirnakli JSON sorunlu oldugundan govde once degiskene alinir.
post_durum() { curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d "$2" "$1"; }

adim "A) Belirtec dogrulama"
sart "belirtecsiz" "$(durum "$API/v1/hesap/ben")" 401
sart "bozuk belirtec" "$(durum "$API/v1/hesap/ben" -H 'authorization: Bearer abc.def.ghi')" 401
B_BASLIK=$(printf '{"alg":"none","typ":"JWT"}' | base64 | tr -d '=' | tr '/+' '_-')
B_YUK=$(printf '{"sub":"x","kurum_id":"x"}' | base64 | tr -d '=' | tr '/+' '_-')
NONE="$B_BASLIK.$B_YUK."
sart "alg=none belirteci" "$(durum "$API/v1/hesap/ben" -H "authorization: Bearer $NONE")" 401
sart "platform ucu kimliksiz" "$(durum "$API/platform/ben")" 401

adim "B) CORS"
BASLIK=$(curl -sS -D - -o /dev/null "$API/health" -H 'origin: https://evil.example.com' | tr -d '\r' | grep -i '^access-control-allow-origin' || true)
sart "izinsiz origin icin ACAO basligi yok" "${BASLIK:-yok}" "yok"

adim "C) Webhook govde siniri"
BUYUK=$(head -c 300000 /dev/zero | tr '\0' 'a')
BUYUK_GOVDE="{\"x\":\"$BUYUK\"}"
sart "300 KB webhook govdesi" "$(post_durum "$API/v1/abonelik/webhook/iyzico" "$BUYUK_GOVDE")" 413

adim "D) Uretimde AUTH_ENABLED=false"
if (cd services/motivasyon && NODE_ENV=production AUTH_ENABLED=false node -e "
  import('@kopru/service-kit').then(({ loadEnv, createEnvSchema }) => {
    loadEnv(createEnvSchema({ defaultPort: 1 }), { source: { NODE_ENV: 'production', AUTH_ENABLED: 'false' } });
  });" >/dev/null 2>&1); then
  echo "BASARISIZ: uretimde AUTH_ENABLED=false kabul edildi"
  exit 1
else
  echo "ok: uretimde AUTH_ENABLED=false reddedildi"
fi

printf '\nTUM ADIMLAR BASARILI\n'
