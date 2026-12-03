#!/usr/bin/env bash
# Duyuru eksikleri: uctan uca curl senaryosu (gercek api + bildirim + medya + uc worker + AYRI NATS + ortak S3).
#
# Akis: kurum (varsayilan kademeler) + ogretmen (11-A atamali) + ogrenciler (iki ogrenci kademe K1'de, biri
# kademesiz) -> yayin oncesi alici sayisi (kademe, grup, kurum) -> sahip PDF'i medyaya yukler (duyuru_eki) ->
# kademe hedefli duyuruya ek baglar, yayinlar -> yalniz kademedeki ogrenciler gorur (kutu + detay + ek listesi) ->
# api vekilinden imzali adres alir ve dosyayi gercekten indirir (bayt esit) -> kademesiz ogrenci ve atamasiz
# ogretmen adres alamaz (404) -> okuyanlar adlari tek toplu istekle cozulur (ogrenci cagiramaz, ogretmen kapsam
# disini goremez) -> taslaktan ek cikarma ve duyuru silme medyada `birakildi` ile dosyayi siler -> hata kodlari.
#
# bash 3.2 (macOS) uyumlu. Gereken: curl, jq, docker, pnpm, uuidgen, shasum.
#
# On kosul (repo kokunden; portlar bu betigin varsayilanlari; Postgres 5433; AYRI NATS):
#   docker run -d --name g2-nats -p 4242:4222 nats:2 -js
#   P='docker exec kopru-postgres-1 psql -U postgres'
#   $P -c 'create database kopru_api_g2 owner api' ; $P -c 'create database kopru_bildirim_g2' ; $P -c 'create database kopru_medya_g2'
#   export NATS_URL=nats://localhost:4242
#   export API_DATABASE_URL=postgres://api_app:api_app@localhost:5433/kopru_api_g2 \
#          API_DATABASE_SISTEM_URL=postgres://api_sistem:api_sistem@localhost:5433/kopru_api_g2 \
#          API_DATABASE_OWNER_URL=postgres://postgres:postgres@localhost:5433/kopru_api_g2 \
#          API_APP_PASSWORD=api_app API_SISTEM_PASSWORD=api_sistem \
#          API_PORT=4150 API_PUBLIC_URL=http://localhost:4150 \
#          API_MEDYA_URL=http://127.0.0.1:4152 API_BILDIRIM_URL=http://127.0.0.1:4151
#   pnpm --filter @kopru/api db:migrate
#   (pnpm --filter @kopru/api start > /tmp/g2-api.log 2>&1 &) ; (pnpm --filter @kopru/api start:worker > /tmp/g2-api-worker.log 2>&1 &)
#   export BILDIRIM_DATABASE_OWNER_URL=postgres://postgres:postgres@localhost:5433/kopru_bildirim_g2 \
#          BILDIRIM_APP_PASSWORD=bildirim_app BILDIRIM_SISTEM_PASSWORD=bildirim_sistem
#   pnpm --filter @kopru/bildirim db:migrate
#   export BILDIRIM_DATABASE_URL=postgres://bildirim_app:bildirim_app@localhost:5433/kopru_bildirim_g2 \
#          BILDIRIM_DATABASE_SISTEM_URL=postgres://bildirim_sistem:bildirim_sistem@localhost:5433/kopru_bildirim_g2 \
#          BILDIRIM_PORT=4151 BILDIRIM_AUTH_ENABLED=true JWKS_URL=http://localhost:4150/.well-known/jwks.json \
#          JWT_ISSUER=http://localhost:4150 BILDIRIM_PUSH_SAGLAYICI=log
#   (pnpm --filter @kopru/bildirim start > /tmp/g2-bildirim.log 2>&1 &) ; (pnpm --filter @kopru/bildirim start:worker > /tmp/g2-bildirim-worker.log 2>&1 &)
#   export MEDYA_DATABASE_OWNER_URL=postgres://postgres:postgres@localhost:5433/kopru_medya_g2 \
#          MEDYA_APP_PASSWORD=medya_app MEDYA_SISTEM_PASSWORD=medya_sistem
#   pnpm --filter @kopru/medya db:migrate
#   export MEDYA_DATABASE_URL=postgres://medya_app:medya_app@localhost:5433/kopru_medya_g2 \
#          MEDYA_DATABASE_SISTEM_URL=postgres://medya_sistem:medya_sistem@localhost:5433/kopru_medya_g2 \
#          MEDYA_PORT=4152 MEDYA_S3_BUCKET=g2-medya MEDYA_S3_KOVA_YAPILANDIR=true MEDYA_BAKIM_ARALIK_MS=2000 \
#          MEDYA_S3_ENDPOINT=http://localhost:9000 MEDYA_S3_GENEL_ENDPOINT=http://localhost:9000 \
#          MEDYA_S3_ACCESS_KEY_ID=kopru MEDYA_S3_SECRET_ACCESS_KEY=kopru-dev-secret
#   (pnpm --filter @kopru/medya start > /tmp/g2-medya.log 2>&1 &) ; (pnpm --filter @kopru/medya start:worker > /tmp/g2-medya-worker.log 2>&1 &)
# Kullanim (repo kokunden, ayni ortam degiskenleriyle): services/bildirim/scripts/duyuru-ek-akisi.sh
set -euo pipefail

API="${API:-http://localhost:4150}"
BIL="${BIL:-http://localhost:4151}"
MEDYA="${MEDYA:-http://localhost:4152}"
BIL_DB="${BIL_DB:-kopru_bildirim_g2}"
MEDYA_DB="${MEDYA_DB:-kopru_medya_g2}"
RUN="$RANDOM$RANDOM"
PAROLA="cok-gizli-parola"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2 (beklenen $3)"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$@"; }
yeniAnahtar() { uuidgen | tr 'A-Z' 'a-z'; }
bsql() { docker exec -i kopru-postgres-1 psql -q -t -A -U postgres -d "$BIL_DB" -v ON_ERROR_STOP=1 -c "$1"; }
msql() { docker exec -i kopru-postgres-1 psql -q -t -A -U postgres -d "$MEDYA_DB" -v ON_ERROR_STOP=1 -c "$1"; }
bekle() { # $1 aciklama, $2 komut (stdout), $3 beklenen
  local i v=""
  for i in $(seq 1 90); do v=$(eval "$2"); if [ "$v" = "$3" ]; then echo "ok: $1 -> $v"; return 0; fi; sleep 0.5; done
  echo "BASARISIZ: $1 -> '$v' (beklenen $3); komut: $2"; exit 1
}

kayit() {
  local i o
  for i in 1 2 3 4 5 6; do
    o=$(j -X POST "$API/auth/eposta/kayit" -d "$(jq -nc --arg e "$1" --arg p "$PAROLA" --arg a "$2" '{eposta:$e,parola:$p,gorunen_ad:$a}')" | jq -r '.oturum_belirteci // empty')
    if [ -n "$o" ]; then printf '%s' "$o"; return 0; fi
    sleep 15
  done
  echo "BASARISIZ: kayit ($1)" >&2; exit 1
}
token() { j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d "$(jq -nc --arg k "${2:-}" 'if $k == "" then {} else {kurum_id:$k} end')" | jq -r '.access_token'; }
riza() { local id; for id in $(j "$API/v1/hesap/rizalar/guncel" -H "authorization: Bearer $1" | jq -r '.metinler[] | select(.kabul_edildi == false) | .id'); do j -X POST "$API/v1/hesap/rizalar" -H "authorization: Bearer $1" -d "$(jq -nc --arg i "$id" '{riza_metni_id:$i}')" >/dev/null; done; }
davetle() { # $1 sahip token, $2 rol, $3 eposta, $4 ad, $5 (ops.) kademe_id -> "uyelik_id oturum"
  local belirtec oturum ilk govde
  govde=$(jq -nc --arg r "$2" --arg k "${5:-}" 'if $k == "" then {kanal:"baglanti",rol:$r} else {kanal:"baglanti",rol:$r,kademe_id:$k} end')
  belirtec=$(j -X POST "$API/v1/hesap/kurumlar/$KURUM/davetler" -H "authorization: Bearer $1" -d "$govde" | jq -r '.belirtec')
  oturum=$(kayit "$3" "$4"); ilk=$(token "$oturum"); riza "$ilk"
  j -X POST "$API/v1/hesap/davetler/kabul" -H "authorization: Bearer $ilk" -d "$(jq -nc --arg b "$belirtec" '{belirtec:$b}')" | jq -r '.uyelik_id' | tr -d '\n'
  printf ' %s' "$oturum"
}
D() { echo "$BIL/v1/bildirim/kurumlar/$KURUM/duyurular$1"; }
kutu() { j "$BIL/v1/bildirim/kurumlar/$KURUM/kutu$2" -H "authorization: Bearer $1"; }
sayi() { # $1 token $2 govde -> alici_sayisi
  j -X POST "$(D '/alici-sayisi')" -H "authorization: Bearer $1" -d "$2" | jq -c '[.alici_sayisi,.modul_acik]'
}

yukle() { # $1 token $2 tur $3 mime $4 dosya -> stdout: dosya_id
  local boyut sha govde izin id url put tamam
  boyut=$(wc -c < "$4" | tr -d ' ')
  sha=$(shasum -a 256 "$4" | cut -d' ' -f1)
  govde=$(jq -nc --arg t "$2" --arg m "$3" --argjson b "$boyut" --arg s "$sha" --arg k "$(yeniAnahtar)" \
    '{tur:$t,mime_tipi:$m,boyut_bayt:$b,sha256:$s,istemci_anahtari:$k}')
  izin=$(j -X POST "$MEDYA/v1/dosyalar" -H "authorization: Bearer $1" -d "$govde")
  id=$(echo "$izin" | jq -r '.dosya.id')
  url=$(echo "$izin" | jq -r '.yukleme.url')
  put=$(curl -sS -o /dev/null -w '%{http_code}' -X PUT -H "Content-Type: $3" --data-binary "@$4" "$url")
  tamam=$(durum -X POST "$MEDYA/v1/dosyalar/$id/tamam" -H "authorization: Bearer $1")
  echo "   yukleme $2: PUT $put, tamam $tamam" >&2
  printf '%s' "$id"
}
hazir_bekle() { # $1 token $2 dosya_id: medyada hazir + bildirim kopyasi gelsin
  local d
  bekle "medya dosyasi hazir ($2)" "curl -sS '$MEDYA/v1/dosyalar/$2' -H 'authorization: Bearer $1' | jq -r .durum" hazir
  d=$2
  bekle "bildirim medya kopyasi ($d)" "bsql \"select count(*) from bildirim.medya_dosya_kopyalari where id = '$d' and durum = 'hazir'\"" 1
}

adim "0) Servisler"
sart "bildirim /ready" "$(curl -sS -o /dev/null -w '%{http_code}' "$BIL/ready")" 200
sart "api /ready" "$(curl -sS -o /dev/null -w '%{http_code}' "$API/ready")" 200
sart "medya /ready" "$(curl -sS -o /dev/null -w '%{http_code}' "$MEDYA/ready")" 200

adim "1) Kurum, kademeler, 11-A, ogretmen (atamali), ogrenciler: O1 ve O2 kademe K1'de, O3 kademesiz"
S_OTURUM=$(kayit "sahip$RUN@example.com" "Sahip Deneme"); S_ILK=$(token "$S_OTURUM"); riza "$S_ILK"
KURUM=$(j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $S_ILK" -d '{"ad":"Duyuru Ek Deneme Kurumu","tur":"kurum"}' | jq -r '.kurum.id')
S=$(token "$S_OTURUM" "$KURUM")
H="$API/v1/hesap/kurumlar/$KURUM"
KADEMELER=$(j "$H/kademeler" -H "authorization: Bearer $S")
K1=$(echo "$KADEMELER" | jq -r '.kademeler[0].id'); K1_AD=$(echo "$KADEMELER" | jq -r '.kademeler[0].ad')
echo "kademe uclari: $(echo "$KADEMELER" | jq '.kademeler | length') kademe, hedef: $K1_AD ($K1)"
GA=$(j -X POST "$H/gruplar" -H "authorization: Bearer $S" -d '{"tur":"grup","ad":"11-A"}' | jq -r '.id')
HOCA_B=$(davetle "$S" ogretmen "hoca$RUN@example.com" "Ayse Hoca"); HOCA_U=${HOCA_B%% *}; HOCA_OTURUM=${HOCA_B##* }
sart "11-A atamasi (201)" "$(durum -X POST "$H/gruplar/$GA/atamalar" -H "authorization: Bearer $S" -d "$(jq -nc --arg o "$HOCA_U" '{ogretmen_id:$o,brans_kodu:"matematik"}')")" 201
O1_B=$(davetle "$S" ogrenci "ogr1-$RUN@example.com" "Ali Ogrenci" "$K1"); O1_U=${O1_B%% *}; O1_OTURUM=${O1_B##* }
O2_B=$(davetle "$S" ogrenci "ogr2-$RUN@example.com" "Veli Ogrenci" "$K1"); O2_U=${O2_B%% *}
O3_B=$(davetle "$S" ogrenci "ogr3-$RUN@example.com" "Kademesiz Ogrenci"); O3_U=${O3_B%% *}
durum -X POST "$H/gruplar/$GA/uyeler" -H "authorization: Bearer $S" -d "$(jq -nc --arg a "$O1_U" '{ogrenci_idleri:[$a]}')" >/dev/null
HOCA=$(token "$HOCA_OTURUM" "$KURUM"); O1=$(token "$O1_OTURUM" "$KURUM"); O2=$(token "${O2_B##* }" "$KURUM"); O3=$(token "${O3_B##* }" "$KURUM")
bekle "uyelik kopyalari (sahip + ogretmen + 3 ogrenci)" "bsql \"select count(*) from bildirim.uyelik_kopyalari where kurum_id = '$KURUM' and durum = 'aktif'\"" 5
bekle "kademe kopyasi (kademe hedefi cozumu icin)" "bsql \"select count(*) from bildirim.uyelik_kopyalari where kurum_id = '$KURUM' and kademe_id = '$K1'\"" 2
bekle "11-A grup uyesi + atama kopyasi" "bsql \"select (select count(*) from bildirim.grup_uyesi_kopyalari where kurum_id = '$KURUM') + (select count(*) from bildirim.atama_kopyalari where kurum_id = '$KURUM')\"" 2

adim "2) Yayin oncesi alici sayisi (hedefe gore)"
sart "kademe K1 -> 2 kisi" "$(sayi "$S" "$(jq -nc --arg k "$K1" '{hedef_turu:"kademe",hedef_id:$k,hedef_roller:["ogrenci"]}')")" '[2,true]'
sart "grup 11-A (ogrenci) -> 1 kisi" "$(sayi "$S" "$(jq -nc --arg g "$GA" '{hedef_turu:"grup",hedef_id:$g,hedef_roller:["ogrenci"]}')")" '[1,true]'
sart "grup 11-A (ogrenci+ogretmen) -> 2 kisi" "$(sayi "$S" "$(jq -nc --arg g "$GA" '{hedef_turu:"grup",hedef_id:$g,hedef_roller:["ogrenci","ogretmen"]}')")" '[2,true]'
sart "tum kurum (ogrenci) -> 3 kisi" "$(sayi "$S" '{"hedef_turu":"kurum","hedef_roller":["ogrenci"]}')" '[3,true]'
sart "ogretmen kendi grubu icin sorabilir" "$(sayi "$HOCA" "$(jq -nc --arg g "$GA" '{hedef_turu:"grup",hedef_id:$g}')")" '[1,true]'
sart "ogretmen kademe icin soramaz (403)" "$(durum -X POST "$(D '/alici-sayisi')" -H "authorization: Bearer $HOCA" -d "$(jq -nc --arg k "$K1" '{hedef_turu:"kademe",hedef_id:$k}')")" 403
sart "ogrenci soramaz (403)" "$(durum -X POST "$(D '/alici-sayisi')" -H "authorization: Bearer $O1" -d '{"hedef_turu":"kurum"}')" 403

adim "3) Sahip PDF'i medyaya yukler (duyuru_eki); ogrenci yukleyemez"
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%%%EOF\n' > "$TMP/program.pdf"
PDF=$(yukle "$S" duyuru_eki application/pdf "$TMP/program.pdf")
hazir_bekle "$S" "$PDF"
GOV=$(jq -nc '{tur:"duyuru_eki",mime_tipi:"application/pdf",boyut_bayt:10,sha256:"0000000000000000000000000000000000000000000000000000000000000000",istemci_anahtari:"'"$(yeniAnahtar)"'"}')
sart "ogrenci duyuru_eki yukleyemez (403)" "$(durum -X POST "$MEDYA/v1/dosyalar" -H "authorization: Bearer $O1" -d "$GOV")" 403

adim "4) Kademe hedefli duyuru + ek: taslak -> yayin"
GOVDE=$(jq -nc --arg k "$K1" --arg f "$PDF" '{baslik:"Deneme programi",govde:"Aralik deneme programi ekte.",hedef_turu:"kademe",hedef_id:$k,hedef_roller:["ogrenci"],ekler:[{medya_dosya_id:$f,ad:"program.pdf"}]}')
R=$(j -X POST "$(D '')" -H "authorization: Bearer $S" -d "$GOVDE")
DID=$(echo "$R" | jq -r .id)
sart "taslak: ek_sayisi 1, kademe hedefi" "$(echo "$R" | jq -c '[.durum,.hedef_turu,.ek_sayisi]')" '["taslak","kademe",1]'
bekle "medyada dosya baglandi (baglandi olayi -> medya.baglama)" "msql \"select baglandi::text || ':' || coalesce(bagli_tur,'') from medya.dosyalar where id = '$PDF'\"" 'true:duyuru_eki'
sart "ayni dosya ikinci kez baglanamaz (409)" "$(durum -X POST "$(D '')" -H "authorization: Bearer $S" -d "$GOVDE")" 409
sart "baskasinin dosyasi baglanamaz (422)" "$(durum -X POST "$(D '')" -H "authorization: Bearer $HOCA" -d "$(jq -nc --arg g "$GA" --arg f "$PDF" '{baslik:"x",govde:"y",hedef_turu:"grup",hedef_id:$g,ekler:[{medya_dosya_id:$f,ad:"a.pdf"}]}')")" 422
sart "taslak alicida yok (404)" "$(durum "$(D "/$DID")" -H "authorization: Bearer $O1")" 404
Y=$(j -X POST "$(D "/$DID/yayinla")" -H "authorization: Bearer $S" -d '{}')
sart "yayinda, alici sayisi 2 (yayin oncesi sayiyla ayni)" "$(echo "$Y" | jq -c '[.durum,.alici_sayisi]')" '["yayinda",2]'
bekle "iki alici satiri" "bsql \"select count(*) from bildirim.duyuru_alicilari where duyuru_id = '$DID'\"" 2
sart "kademe K1 ogrencisi (O1) duyurulari" "$(j "$(D '')" -H "authorization: Bearer $O1" | jq -c '[.toplam,.ogeler[0].baslik,.ogeler[0].ek_sayisi]')" '[1,"Deneme programi",1]'
sart "O2 kutusunda" "$(kutu "$O2" '' | jq '.ogeler | length')" 1
sart "kademesiz O3 gormez (kutu)" "$(kutu "$O3" '' | jq '.ogeler | length')" 0
sart "kademesiz O3 gormez (detay 404)" "$(durum "$(D "/$DID")" -H "authorization: Bearer $O3")" 404
sart "O1 detay: ekler[] (ad, tur, boyut)" "$(j "$(D "/$DID")" -H "authorization: Bearer $O1" | jq -c '[.ekler[0].ad,.ekler[0].mime_tipi,.ekler[0].sira]')" '["program.pdf","application/pdf",0]'
sart "yayindaki duyuruda ek degismez (409)" "$(durum -X PATCH "$(D "/$DID")" -H "authorization: Bearer $S" -d '{"ekler":[]}')" 409

adim "5) Okuma adresi: api vekili (yetki bildirimden sorulur), imzali adresten gercek indirme"
EK="$API/v1/hesap/kurumlar/$KURUM/duyurular/$DID/ek-adresleri"
A=$(j "$EK" -H "authorization: Bearer $O1")
sart "O1 adres alir (1 ek, adresler_alinamadi=false)" "$(echo "$A" | jq -c '[(.ekler|length),.adresler_alinamadi,(.ekler[0].adres != null)]')" '[1,false,true]'
URL=$(echo "$A" | jq -r '.ekler[0].adres.asil_url')
curl -sS -o "$TMP/indirilen.pdf" "$URL"
sart "indirilen dosya bayt olarak esit" "$(shasum -a 256 < "$TMP/indirilen.pdf" | cut -d' ' -f1)" "$(shasum -a 256 < "$TMP/program.pdf" | cut -d' ' -f1)"
sart "yazar/sahip adres alir (200)" "$(durum "$EK" -H "authorization: Bearer $S")" 200
sart "kademesiz O3 adres alamaz (404)" "$(durum "$EK" -H "authorization: Bearer $O3")" 404
sart "atamasiz/yazar olmayan ogretmen alamaz (404)" "$(durum "$EK" -H "authorization: Bearer $HOCA")" 404
sart "kimliksiz (401)" "$(durum "$EK")" 401

adim "6) Okuyanlar: adlar tek toplu istekle (ogrenci cagiramaz, ogretmen kapsam disini goremez)"
sart "O1 okundu" "$(durum -X POST "$(D "/$DID/okundu")" -H "authorization: Bearer $O1" -d '{}')" 200
sart "O2 okundu" "$(durum -X POST "$(D "/$DID/okundu")" -H "authorization: Bearer $O2" -d '{}')" 200
OK_IDLER=$(j "$(D "/$DID/okuyanlar")" -H "authorization: Bearer $S" | jq -c '[.okuyanlar[].alici_id]')
sart "okuyanlar yalniz kimlik (ad yok)" "$(j "$(D "/$DID/okuyanlar")" -H "authorization: Bearer $S" | jq -c '.okuyanlar[0] | keys')" '["alici_id","okundu_at"]'
ADLAR=$(j -X POST "$H/uyelikler/adlar" -H "authorization: Bearer $S" -d "$(jq -nc --argjson i "$OK_IDLER" '{uyelik_idleri:$i}')")
sart "sahip: 2 okuyan adi tek istekte" "$(echo "$ADLAR" | jq -c '[.uyeler[].gorunen_ad] | sort')" '["Ali Ogrenci","Veli Ogrenci"]'
sart "ogrenci toplu ad cozemez (403)" "$(durum -X POST "$H/uyelikler/adlar" -H "authorization: Bearer $O1" -d "$(jq -nc --argjson i "$OK_IDLER" '{uyelik_idleri:$i}')")" 403
HADLAR=$(j -X POST "$H/uyelikler/adlar" -H "authorization: Bearer $HOCA" -d "$(jq -nc --argjson i "$OK_IDLER" '{uyelik_idleri:$i}')")
sart "ogretmen yalniz kendi grubundaki O1'i gorur (O2 kapsam disi)" "$(echo "$HADLAR" | jq -c '[.uyeler[].gorunen_ad]')" '["Ali Ogrenci"]'
sart "500+ kimlik reddedilir (400)" "$(durum -X POST "$H/uyelikler/adlar" -H "authorization: Bearer $S" -d "$(jq -nc '{uyelik_idleri:[range(0;501) | "00000000-0000-7000-8000-\(. + 100000000000 | tostring)"]}')")" 400

adim "7) Taslaktan ek cikarma ve duyuru silme: dosya medyada birakilir (silinecek_at dolar)"
PDF2=$(yukle "$S" duyuru_eki application/pdf "$TMP/program.pdf"); hazir_bekle "$S" "$PDF2"
R2=$(j -X POST "$(D '')" -H "authorization: Bearer $S" -d "$(jq -nc --arg f "$PDF2" '{baslik:"Taslak ek",govde:"Metin",hedef_turu:"kurum",ekler:[{medya_dosya_id:$f,ad:"gecici.pdf"}]}')")
D2=$(echo "$R2" | jq -r .id)
sart "taslakta 1 ek" "$(echo "$R2" | jq .ek_sayisi)" 1
sart "ekler bosaltilir (200)" "$(durum -X PATCH "$(D "/$D2")" -H "authorization: Bearer $S" -d '{"ekler":[]}')" 200
bekle "cikarilan dosya medyada silinmek uzere planlandi" "msql \"select (silinecek_at is not null)::text from medya.dosyalar where id = '$PDF2'\"" true
PDF3=$(yukle "$S" duyuru_eki application/pdf "$TMP/program.pdf"); hazir_bekle "$S" "$PDF3"
D3=$(j -X POST "$(D '')" -H "authorization: Bearer $S" -d "$(jq -nc --arg f "$PDF3" '{baslik:"Silinecek",govde:"Metin",hedef_turu:"kurum",ekler:[{medya_dosya_id:$f,ad:"silinecek.pdf"}]}')" | jq -r .id)
sart "duyuru silinir (200)" "$(durum -X DELETE "$(D "/$D3")" -H "authorization: Bearer $S")" 200
bekle "silinen duyurunun dosyasi medyada silinmek uzere planlandi" "msql \"select (silinecek_at is not null)::text from medya.dosyalar where id = '$PDF3'\"" true
sart "bildirimde ek satiri kalmadi" "$(bsql "select count(*) from bildirim.duyuru_ekleri where duyuru_id = '$D3'")" 0
sart "outbox'ta birakildi olaylari (2: PDF2, PDF3)" "$(bsql "select count(*) from ortak.outbox where kurum_id = '$KURUM' and subject = 'evt.ortak.dosya.birakildi.v1'")" 2
sart "dosya olaylarinda dosya adi yok" "$(bsql "select count(*) from ortak.outbox where kurum_id = '$KURUM' and subject like 'evt.ortak.dosya.%' and payload::text ilike '%pdf%'")" 0

echo
echo "TAMAM: duyuru ek akisi gecti (kurum $KURUM)"
