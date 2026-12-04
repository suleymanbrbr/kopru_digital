#!/usr/bin/env bash
# Platform paneli gercek denemesi icin tohum: iki okul sahibi + kurum, bir platform yoneticisi ve bir destek
# kullanicisi (hepsi telefon OTP; ortak yardimci: services/api/scripts/otp-giris.sh). Cikti: `GERCEK_*=deger` satirlari (e2e:gercek bunlari ortamdan okur).
#
# On kosul (repo kokunden): api ayakta (API_URL, varsayilan http://localhost:41720) ve `API_DATABASE_SISTEM_URL`
# ortamda (platform:yonetici-ekle betigi icin) ve `API_LOG` (api'nin log dosyasi; OTP kodu oradan okunur). Servis kurulumu icin bkz. `apps/admin/scripts/gercek-akis.sh`.
# bash 3.2 (macOS) uyumlu; JSON `jq -nc --arg` ile kurulur.
set -euo pipefail
. "$(dirname "$0")/../../../services/api/scripts/otp-giris.sh"

API="${API_URL:-http://localhost:41720}"
RUN="$RANDOM$RANDOM"

j() { curl -sS -H 'content-type: application/json' "$@"; }

kayit() { # $1 anahtar (e-posta bicimli; yalniz telefon uretmek icin) $2 ad -> oturum belirteci (telefon OTP, otp-giris.sh)
  otp_oturum "$1" "${2:-}"
}
token() { # $1 oturum belirteci -> erisim belirteci
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d '{}' | jq -r '.access_token'
}
riza() { # $1 erisim belirteci: guncel KVKK metinlerini kabul eder
  local id
  for id in $(j "$API/v1/hesap/rizalar/guncel" -H "authorization: Bearer $1" | jq -r '.metinler[] | select(.kabul_edildi == false) | .id'); do
    j -X POST "$API/v1/hesap/rizalar" -H "authorization: Bearer $1" -d "$(jq -nc --arg i "$id" '{riza_metni_id:$i}')" >/dev/null
  done
}
kurum_ac() { # $1 sahip eposta $2 kurum adi -> kurum id
  local oturum erisim
  oturum=$(kayit "$1" "Okul Sahibi")
  erisim=$(token "$oturum")
  riza "$erisim"
  j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $erisim" -d "$(jq -nc --arg a "$2" '{ad:$a,tur:"kurum"}')" | jq -r '.kurum.id'
}

K1="Ege Işık Dershanesi $RUN"
K2="Bornova Fen Kursu $RUN"
ID1=$(kurum_ac "sahip1-$RUN@example.com" "$K1")
ID2=$(kurum_ac "sahip2-$RUN@example.com" "$K2")

YONETICI="yonetici-$RUN@example.com"
DESTEK="destek-$RUN@example.com"
BELIRTEC="belirtec-$RUN@example.com"
pnpm --silent --filter @kopru/api platform:yonetici-ekle -- "$(otp_telefon "$YONETICI")" --rol yonetici >/dev/null
pnpm --silent --filter @kopru/api platform:yonetici-ekle -- "$(otp_telefon "$DESTEK")" --rol destek >/dev/null
pnpm --silent --filter @kopru/api platform:yonetici-ekle -- "$(otp_telefon "$BELIRTEC")" --rol yonetici >/dev/null

cikti() { printf '%s=%q\n' "$1" "$2"; }
cikti GERCEK_RUN "$RUN"
cikti GERCEK_YONETICI "$(otp_telefon "$YONETICI")"
cikti GERCEK_DESTEK "$(otp_telefon "$DESTEK")"
cikti GERCEK_BELIRTEC "$(otp_telefon "$BELIRTEC")"
cikti GERCEK_SAHIP1 "$(otp_telefon "sahip1-$RUN@example.com")"
cikti GERCEK_KURUM1 "$K1"
cikti GERCEK_KURUM1_ID "$ID1"
cikti GERCEK_KURUM2 "$K2"
cikti GERCEK_KURUM2_ID "$ID2"
