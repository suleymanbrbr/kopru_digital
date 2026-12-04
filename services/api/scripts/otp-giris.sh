# Betiklerin ortak telefon OTP girisi (source edilir; tek giris yontemi telefon OTP'dir, ADR 0004).
# Gerektirir: $API (api adresi), curl, jq. bash 3.2 uyumlu.
#
# Gelistirmede OTP kodu api'nin log dosyasina yazilir (`[DEV SMS]`, alan `dev_kod`). Betik log dosyasini
# `$API_LOG` ile (varsayilan `/tmp/api<port>.log`) okur: api'yi `> /tmp/api<port>.log 2>&1 &` ile baslatin.
# OTP hiz siniri (IP basina saatte 20) icin api'yi `API_TRUST_PROXY=127.0.0.1,::1` ile baslatin; betik her
# istekte rastgele bir `X-Forwarded-For` gonderir. Aksi halde 20'den fazla giris 429 doner.
#
# Kullanim:
#   otp_oturum <anahtar> [gorunen_ad]   -> oturum belirteci
# Ayni anahtar ayni telefon (ayni kullanici) demektir; her cagri yeni bir oturum acar. Telefon basina
# saatte 5 kod siniri vardir: bir anahtar icin 5'ten fazla giris yapmayin.

otp_api_log() { printf '%s' "${API_LOG:-/tmp/api${API##*:}.log}"; }

otp_telefon() { # $1 anahtar -> +9055XXXXXXXX (anahtardan deterministik)
  local h
  h=$(printf '%s' "$1" | cksum | cut -d' ' -f1)
  printf '+9055%08d' $((h % 90000000 + 10000000))
}

otp_kod_bekle() { # $1 telefon (+90...) -> api logundaki son OTP kodu (gonderimden sonra cagrilir)
  local i kod=""
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kod=$(grep -F '[DEV SMS]' "$(otp_api_log)" 2>/dev/null | grep -F "$1" | tail -1 | jq -r '.dev_kod // empty' 2>/dev/null || true)
    if [ -n "$kod" ]; then printf '%s' "$kod"; return 0; fi
    sleep 0.5
  done
  echo "BASARISIZ: OTP kodu $(otp_api_log) icinde bulunamadi (API_LOG?)" >&2
  return 1
}

otp_oturum() { # $1 anahtar, $2 (ops.) gorunen ad
  local telefon xff govde kod oturum yanit tok yeni
  telefon=$(otp_telefon "$1")
  xff="10.$((RANDOM % 250)).$((RANDOM % 250)).$((RANDOM % 250 + 1))"
  govde=$(jq -nc --arg t "$telefon" '{telefon:$t}')
  yanit=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$API/auth/otp/gonder" -H 'content-type: application/json' -H "x-forwarded-for: $xff" -d "$govde")
  if [ "$yanit" != "200" ]; then
    echo "BASARISIZ: otp/gonder $yanit (429 ise api'yi API_TRUST_PROXY=127.0.0.1,::1 ile baslatin)" >&2
    return 1
  fi
  kod=$(otp_kod_bekle "$telefon") || return 1
  govde=$(jq -nc --arg t "$telefon" --arg k "$kod" '{telefon:$t,kod:$k}')
  oturum=$(curl -sS -X POST "$API/auth/otp/dogrula" -H 'content-type: application/json' -H "x-forwarded-for: $xff" -d "$govde" | jq -r '.oturum_belirteci')
  if [ -n "${2:-}" ] && [ "$oturum" != "null" ]; then
    # /auth/token Bearer ile cagrilinca oturum belirteci doner (S1-11): yenisini kullan.
    tok=$(curl -sS -X POST "$API/auth/token" -H 'content-type: application/json' -H "authorization: Bearer $oturum" -d '{}')
    yeni=$(printf '%s' "$tok" | jq -r '.oturum_belirteci // empty')
    curl -sS -o /dev/null -X PATCH "$API/v1/hesap/ben" -H 'content-type: application/json' -H "authorization: Bearer $(printf '%s' "$tok" | jq -r '.access_token')" -d "$(jq -nc --arg a "$2" '{gorunen_ad:$a}')"
    if [ -n "$yeni" ]; then oturum="$yeni"; fi
  fi
  printf '%s' "$oturum"
}
