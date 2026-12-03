#!/usr/bin/env bash
# Guvenlik akisi 3 (S1-08, S1-11): gercek api sureci uzerinde curl ile
#  (a) oturum belirteci donusumu: her yenilemede yeni belirtec, yenisi calisir (S1-11),
#  (b) toleransta eski belirtec (yanit kaybi) guncel belirteci alir, tolerans sonrasi eski belirtec 401 + oturum iptal,
#  (c) es zamanli yenilemeler ayni belirtece iner, oturum yasar,
#  (d) e-posta kayit numaralandirma: kayitli ve kayitsiz adres ayni durum kodu ve govde, oturum yok (S1-08),
#  (e) OTP gonder: kayitli ve kayitsiz telefon ayni govde.
# bash 3.2 uyumlu, tekrar calistirilabilir. Kullanim (repo kokunden):
#   API=http://localhost:4140 API_LOG=/tmp/api4140.log services/api/scripts/guvenlik-akisi-3.sh
# On kosul: api su ortamla calisiyor (ayri veritabani, NATS acik; OTP kodu log dosyasina yazilir):
#   API_OTURUM_YENILEME_TOLERANS_SN=3 API_EPOSTA_KAYIT_DOGRULAMALI=true
set -euo pipefail

API="${API:-http://localhost:4140}"
API_LOG="${API_LOG:-/tmp/api4140.log}"
TOLERANS_BEKLE="${TOLERANS_BEKLE:-4}"
RUN="$RANDOM$RANDOM"

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2 (beklenen $3)"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' "$@"; }
otp_kodu() { grep '\[DEV SMS\]' "$API_LOG" | grep -F "$1" | tail -1 | jq -r '.dev_kod'; }
giris() { # $1 telefon -> oturum belirteci
  local govde kod
  govde=$(jq -nc --arg t "$1" '{telefon:$t}')
  j -X POST "$API/auth/otp/gonder" -d "$govde" >/dev/null
  sleep 1
  kod=$(otp_kodu "$1")
  govde=$(jq -nc --arg t "$1" --arg k "$kod" '{telefon:$t,kod:$k}')
  j -X POST "$API/auth/otp/dogrula" -d "$govde" | jq -r '.oturum_belirteci'
}
yenile() { # $1 oturum belirteci -> tam yanit
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d '{}'
}
yenile_durum() { durum -X POST "$API/auth/token" -H 'content-type: application/json' -H "authorization: Bearer $1" -d '{}'; }

TEL="+90555$(printf '%07d' $((RANDOM * 10 + RANDOM % 10)))"

adim "A) Belirtec donusumu"
O0=$(giris "$TEL")
Y1=$(yenile "$O0")
O1=$(echo "$Y1" | jq -r '.oturum_belirteci')
A1=$(echo "$Y1" | jq -r '.access_token')
if [ -n "$O1" ] && [ "$O1" != "null" ] && [ "$O1" != "$O0" ]; then echo "ok: yenilemede yeni oturum belirteci dondu"; else echo "BASARISIZ: belirtec donmedi"; exit 1; fi
sart "erisim belirteci calisir" "$(durum "$API/v1/hesap/ben" -H "authorization: Bearer $A1")" 200

adim "B) Tolerans: yanit kaybi (eski belirtec hemen tekrar sunulur) -> guncel belirtec"
O1b=$(yenile "$O0" | jq -r '.oturum_belirteci')
sart "toleransta eski belirtec guncel belirteci alir" "$O1b" "$O1"

adim "C) Es zamanli yenilemeler"
TMP=$(mktemp -d)
for n in 1 2 3 4 5; do (yenile "$O1" | jq -r '.oturum_belirteci' >"$TMP/$n") & done
wait
BENZERSIZ=$(cat "$TMP"/* | sort -u | wc -l | tr -d ' ')
sart "5 es zamanli istek ayni belirteci aldi" "$BENZERSIZ" 1
rm -rf "$TMP"

adim "D) Tolerans bitince eski belirtec = yeniden kullanim: oturum iptal"
sleep "$TOLERANS_BEKLE"
O2=$(yenile "$O1" | jq -r '.oturum_belirteci')
if [ "$O2" != "$O1" ]; then echo "ok: tolerans disinda guncel belirtec yeniden dondu"; else echo "BASARISIZ: yeniden donmedi"; exit 1; fi
sleep "$TOLERANS_BEKLE"
sart "dondurulmus eski belirtec (calinti senaryosu) 401" "$(yenile_durum "$O0")" 401
sart "mesru taraf da dusurulur (aile iptali)" "$(yenile_durum "$O2")" 401
sart "erisim belirteci aninda 401 (sid iptali)" "$(durum "$API/v1/hesap/ben" -H "authorization: Bearer $A1")" 401

adim "E) E-posta kayit numaralandirma"
E="kayitli${RUN}@example.com"
G1=$(jq -nc --arg e "$E" '{eposta:$e,parola:"cok-gizli-parola"}')
G2=$(jq -nc --arg e "$E" '{eposta:$e,parola:"baska-parola-12345"}')
G3=$(jq -nc --arg e "yeni${RUN}@example.com" '{eposta:$e,parola:"cok-gizli-parola"}')
kayit() {
  local cikti
  cikti=$(curl -sS -w ' %{http_code} %{time_total}s' -X POST -H 'content-type: application/json' -d "$1" "$API/auth/eposta/kayit")
  echo "$cikti"
}
echo "ilk kayit  : $(kayit "$G1")"
echo "ayni adres : $(kayit "$G2")"
echo "yeni adres : $(kayit "$G3")"
S2=$(durum -X POST -H 'content-type: application/json' -d "$G2" "$API/auth/eposta/kayit")
S3=$(durum -X POST -H 'content-type: application/json' -d "$(jq -nc --arg e "yeni2${RUN}@example.com" '{eposta:$e,parola:"cok-gizli-parola"}')" "$API/auth/eposta/kayit")
sart "kayitli ve kayitsiz adres ayni durum kodu" "$S2" "$S3"
A=$(curl -sS -X POST -H 'content-type: application/json' -d "$G2" "$API/auth/eposta/kayit")
B=$(curl -sS -X POST -H 'content-type: application/json' -d "$G3" "$API/auth/eposta/kayit")
sart "kayitli ve kayitsiz adres ayni govde" "$A" "$B"
sart "govde" "$A" '{"dogrulama_gerekli":true}'

adim "F) OTP gonder: kayitli ve kayitsiz telefon ayni govde"
YOK="+90556$(printf '%07d' $((RANDOM * 10 + RANDOM % 10)))"
R1=$(j -X POST "$API/auth/otp/gonder" -d "$(jq -nc --arg t "$TEL" '{telefon:$t}')")
R2=$(j -X POST "$API/auth/otp/gonder" -d "$(jq -nc --arg t "$YOK" '{telefon:$t}')")
sart "kayitli/kayitsiz telefon ayni govde" "$R1" "$R2"

echo
echo "TAMAM"
