#!/usr/bin/env bash
# Takvim aralik sorgusu olcumu (gercek api): bir haftada 200 ders tohumlar, `GET /dersler?baslangic&bitis`
# yanit suresini (curl) ve sorgu planini (`EXPLAIN (ANALYZE, BUFFERS)`, RLS acik, uygulama rolu) yazar.
# Sartname hedefi: takvim 200 dersle acilista 300 ms icinde (api payi kucuk olmali: p95 < 100 ms hedeflenir).
# Tekrar calistirilabilir (her calistirmada yeni kullanici/kurum). bash 3.2 (macOS) uyumlu.
#
# On kosul: ayri veritabaninda api (varsayilan 4311) ve NATS (4222). Api logu `/tmp/api4311.log` olmali
# (OTP kodu icin, bkz. otp-giris.sh):
#   docker exec kopru-postgres-1 createdb -U postgres kopru_perf_takvim
#   export API_DATABASE_URL=postgres://api_app:api_app@localhost:5433/kopru_perf_takvim \
#          API_DATABASE_SISTEM_URL=postgres://api_sistem:api_sistem@localhost:5433/kopru_perf_takvim \
#          API_DATABASE_OWNER_URL=postgres://postgres:postgres@localhost:5433/kopru_perf_takvim \
#          API_PORT=4311 API_PUBLIC_URL=http://localhost:4311 NATS_URL=nats://localhost:4222 \
#          API_TRUST_PROXY=127.0.0.1,::1
#   pnpm --filter @kopru/api db:migrate && pnpm --filter @kopru/api dev > /tmp/api4311.log 2>&1 &
# Kullanim (repo kokunden): services/api/scripts/takvim-performans.sh
# Ortam: API, PG_KONTEYNER (varsayilan kopru-postgres-1), PG_VERITABANI (varsayilan kopru_perf_takvim),
#        TEKRAR (olcum sayisi, varsayilan 30), DERS (hafta basina ders sayisi, varsayilan 200).
set -euo pipefail
. "$(dirname "$0")/otp-giris.sh"

API="${API:-http://localhost:4311}"
PG_KONTEYNER="${PG_KONTEYNER:-kopru-postgres-1}"
PG_VERITABANI="${PG_VERITABANI:-kopru_perf_takvim}"
TEKRAR="${TEKRAR:-30}"
DERS="${DERS:-200}"
RUN="$RANDOM$RANDOM"

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$@"; }

kayit() { otp_oturum "$1" "${2:-}"; }
token() { # $1 oturum belirteci, $2 (ops.) kurum_id -> erisim belirteci
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d "$(jq -nc --arg k "${2:-}" 'if $k == "" then {} else {kurum_id:$k} end')" | jq -r '.access_token'
}
riza() {
  local id
  for id in $(j "$API/v1/hesap/rizalar/guncel" -H "authorization: Bearer $1" | jq -r '.metinler[] | select(.kabul_edildi == false) | .id'); do
    j -X POST "$API/v1/hesap/rizalar" -H "authorization: Bearer $1" -d "$(jq -nc --arg i "$id" '{riza_metni_id:$i}')" >/dev/null
  done
}
davetle() { # $1 sahip token, $2 rol, $3 anahtar, $4 ad -> "uyelik_id oturum" ; $KURUM kullanilir
  local belirtec oturum ilk uyelik
  belirtec=$(j -X POST "$API/v1/hesap/kurumlar/$KURUM/davetler" -H "authorization: Bearer $1" -d "$(jq -nc --arg r "$2" '{kanal:"baglanti",rol:$r}')" | jq -r '.belirtec')
  oturum=$(kayit "$3" "$4"); ilk=$(token "$oturum"); riza "$ilk"
  uyelik=$(j -X POST "$API/v1/hesap/davetler/kabul" -H "authorization: Bearer $ilk" -d "$(jq -nc --arg b "$belirtec" '{belirtec:$b}')" | jq -r '.uyelik_id')
  printf '%s %s' "$uyelik" "$oturum"
}
psql_calistir() { docker exec -i "$PG_KONTEYNER" psql -U postgres -d "$PG_VERITABANI" -v ON_ERROR_STOP=1 "$@"; }

adim "1) Sahip, kurum, grup, ogretmen ve ogrenci"
S_OTURUM=$(kayit "perf$RUN@example.com" "Perf Sahip"); S_ILK=$(token "$S_OTURUM"); riza "$S_ILK"
KURUM=$(j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $S_ILK" -d '{"ad":"Takvim Performans Kurumu","tur":"kurum"}' | jq -r '.kurum.id')
S=$(token "$S_OTURUM" "$KURUM")
H="$API/v1/hesap/kurumlar/$KURUM"
D="$API/v1/ders/kurumlar/$KURUM"
GRUP=$(j -X POST "$H/gruplar" -H "authorization: Bearer $S" -d '{"tur":"grup","ad":"Performans Grubu"}' | jq -r '.id')
HOCA_BILGI=$(davetle "$S" ogretmen "perfhoca$RUN@example.com" "Perf Hoca")
HOCA_UYELIK=${HOCA_BILGI%% *}; HOCA_OTURUM=${HOCA_BILGI##* }
sart "ogretmen atamasi (201)" "$(durum -X POST "$H/gruplar/$GRUP/atamalar" -H "authorization: Bearer $S" -d "$(jq -nc --arg o "$HOCA_UYELIK" '{ogretmen_id:$o,brans_kodu:"matematik"}')")" 201
O1_BILGI=$(davetle "$S" ogrenci "perfogr$RUN@example.com" "Perf Ogrenci")
O1_UYELIK=${O1_BILGI%% *}; O1_OTURUM=${O1_BILGI##* }
sart "ogrenci gruba eklendi (201)" "$(durum -X POST "$H/gruplar/$GRUP/uyeler" -H "authorization: Bearer $S" -d "$(jq -nc --arg a "$O1_UYELIK" '{ogrenci_idleri:[$a]}')")" 201
HOCA=$(token "$HOCA_OTURUM" "$KURUM")
O1=$(token "$O1_OTURUM" "$KURUM")
echo "kurum: $KURUM grup: $GRUP"

adim "2) $DERS ders tohumla (yarim saatlik dilimler, 7 gun x 07:00-21:30)"
# 2030-01-07 Pazartesi. Her ders ayri bir gun/dilim (ogretmen cakismasi yok).
GUN0="2030-01-07"
baslangic=$(date +%s)
i=0
while [ "$i" -lt "$DERS" ]; do
  gun=$((i % 7)); dilim=$((i / 7))
  tarih=$(date -u -j -v+"${gun}"d -f %F "$GUN0" +%F 2>/dev/null || date -u -d "$GUN0 +${gun} day" +%F)
  saat=$(printf '%02d:%02d' $((7 + dilim / 2)) $(((dilim % 2) * 30)))
  yanit=$(j -w '\n%{http_code}' -X POST "$D/dersler" -H "authorization: Bearer $HOCA" \
    -d "$(jq -nc --arg g "$GRUP" --arg t "$tarih" --arg s "$saat" --arg b "Yogun ders $i" '{grup_id:$g,tarih:$t,baslangic_saati:$s,sure_dk:30,baslik:$b}')")
  if [ "${yanit##*$'\n'}" != "201" ]; then echo "BASARISIZ: ders $i ($tarih $saat) -> $yanit"; exit 1; fi
  i=$((i + 1))
done
echo "tohumlama: $DERS ders, $(( $(date +%s) - baslangic )) sn"

ARALIK="baslangic=2030-01-06T21:00:00Z&bitis=2030-01-13T21:00:00Z"
sart "haftadaki ders sayisi (limit 200)" "$(j "$D/dersler?$ARALIK&limit=200" -H "authorization: Bearer $HOCA" | jq '.dersler | length')" "$DERS"

adim "3) Api yanit suresi: GET /dersler (hafta, limit 200) x $TEKRAR (ms)"
olc() { # $1 etiket, $2 token
  local i t dosya
  dosya="/tmp/takvim-perf-$$.txt"
  : > "$dosya"
  # Isinma (plan onbellegi, baglanti havuzu).
  for i in 1 2 3; do curl -sS -o /dev/null -H "authorization: Bearer $2" "$D/dersler?$ARALIK&limit=200"; done
  for i in $(seq 1 "$TEKRAR"); do
    t=$(curl -sS -o /dev/null -w '%{time_total}' -H "authorization: Bearer $2" "$D/dersler?$ARALIK&limit=200")
    awk -v t="$t" 'BEGIN { printf "%.1f\n", t * 1000 }' >> "$dosya"
  done
  sort -n "$dosya" | awk -v e="$1" '{ a[NR] = $1 } END { printf "%s: p50=%s p95=%s maks=%s ms (n=%d)\n", e, a[int(NR * 0.5) + 1], a[int(NR * 0.95) + 1], a[NR], NR }'
  rm -f "$dosya"
}
olc "sahip (kurum kapsami)" "$S"
olc "ogretmen (grup kapsami)" "$HOCA"
olc "ogrenci (kendi dersleri, exists)" "$O1"

adim "4) Sorgu plani (uygulama rolu api_app, RLS acik): aralik sorgusu ve katilimci sayilari"
psql_calistir <<SQL
begin;
set local role api_app;
select set_config('app.kurum_id', '$KURUM', true), set_config('app.kullanici_id', '', true), set_config('app.roller', 'sahip', true);
explain (analyze, buffers, costs off, timing on)
select * from ders.dersler
where kurum_id = '$KURUM'::uuid
  and baslangic_at < '2030-01-13T21:00:00Z'::timestamptz
  and bitis_at > '2030-01-06T21:00:00Z'::timestamptz
  and baslangic_at >= '2030-01-06T13:00:00Z'::timestamptz
order by baslangic_at, id
limit 201;
explain (analyze, buffers, costs off, timing on)
select ders_id, count(*)::int from ders.ders_katilimcilari
where ders_id in (select id from ders.dersler where kurum_id = '$KURUM'::uuid limit 200)
group by ders_id;
rollback;
SQL

printf '\nTAMAM\n'
