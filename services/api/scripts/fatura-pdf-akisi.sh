#!/usr/bin/env bash
# Fatura listesi ve PDF indirme adresi: uctan uca curl senaryosu (YALNIZ GELISTIRME; gercek api + medya + medya
# worker + NATS + MinIO). Gercek e-Arsiv entegratoru yokken (`log` saglayici `pdf_dosya_id` doldurmaz) akisi
# yerelde denemek icin: sahip yer tutucu bir PDF'i medyaya yukler (`duyuru_eki`; izin -> presigned PUT -> tamam),
# betik faturanin `pdf_dosya_id`sini api veritabanina dogrudan yazar (uretimde bunu entegrator yapacak).
#
# Senaryo: yeni kurum + sahip -> yer tutucu PDF medyada `hazir` -> kesilmis fatura (PDF'li) + hazirlanan fatura
# (PDF'siz) -> liste (sayfalama imleci dahil) -> PDF adresi 200 ve adresten gercekten `%PDF` iner -> PDF'siz fatura
# 409 fatura_pdf_hazir_degil -> baska kurumun faturasi 404.
#
# Sonunda web'de denemek icin sahip telefonu ve kurum kimligi yazdirilir.
# On kosul: api (API), medya (MEDYA), ikisinin worker'lari ve ayni NATS calismali; api'de `MEDYA_URL` medyayi
# gostermeli. Ornek kurulum `ek-akisi.sh` basinda. Veritabani adlari ortamdan: DB_API.
# Kullanim (repo kokunden):
#   API=http://localhost:4130 MEDYA=http://localhost:4131 DB_API=kopru_s3_api services/api/scripts/fatura-pdf-akisi.sh
set -euo pipefail
. "$(dirname "$0")/otp-giris.sh"

API="${API:-http://localhost:4000}"
MEDYA="${MEDYA:-http://localhost:4003}"
DB_API="${DB_API:-kopru_paket_m}"
PG="${PG:-kopru-postgres-1}"
RUN="$RANDOM$RANDOM"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$@"; }
sqla() { docker exec "$PG" psql -U postgres -d "$DB_API" -v ON_ERROR_STOP=1 -tAc "$1"; }

kayit() { otp_oturum "$1" "${2:-}"; }
token() { # $1 oturum belirteci, $2 (ops.) kurum_id -> erisim belirteci
  local govde
  govde=$(jq -nc --arg k "${2:-}" 'if $k == "" then {} else {kurum_id:$k} end')
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d "$govde" | jq -r '.access_token'
}
riza() { # $1 erisim belirteci
  local id
  for id in $(j "$API/v1/hesap/rizalar/guncel" -H "authorization: Bearer $1" | jq -r '.metinler[] | select(.kabul_edildi == false) | .id'); do
    j -X POST "$API/v1/hesap/rizalar" -H "authorization: Bearer $1" -d "$(jq -nc --arg i "$id" '{riza_metni_id:$i}')" >/dev/null
  done
}
kurum_ac() { # $1 etiket -> "kurum_id oturum token"
  local oturum ilk kurum t
  oturum=$(kayit "fatura-$1-$RUN@example.com" "Sahip $1"); ilk=$(token "$oturum"); riza "$ilk"
  kurum=$(j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $ilk" -d "$(jq -nc --arg a "Fatura Akisi $1" '{ad:$a,tur:"kurum"}')" | jq -r '.kurum.id')
  t=$(token "$oturum" "$kurum")
  echo "$kurum $oturum $t"
}
fatura_ekle() { # $1 kurum $2 durum (kesildi|bekliyor) $3 pdf_dosya_id|"" -> fatura kimligi
  local odeme fatura ab pdf="NULL" no="NULL" ettn="NULL" kesim="NULL"
  ab=$(sqla "select id from abonelik.abonelikler where kurum_id = '$1' limit 1")
  odeme=$(uuidgen | tr 'A-Z' 'a-z'); fatura=$(uuidgen | tr 'A-Z' 'a-z')
  if [ "$2" = "kesildi" ]; then no="'LOG$RUN$RANDOM'"; ettn="'$fatura'"; kesim="now()"; fi
  if [ -n "$3" ]; then pdf="'$3'"; fi
  sqla "insert into abonelik.abonelik_odemeleri (id, kurum_id, abonelik_id, kaynak, dis_islem_id, durum, tutar_kurus, kdv_kurus, donem_baslangic_at, donem_bitis_at, odeme_at)
        values ('$odeme', '$1', '$ab', 'iyzico', 'islem_$odeme', 'basarili', 599880, 99980, now(), now() + interval '30 days', now())" >/dev/null
  sqla "insert into abonelik.faturalar (id, kurum_id, odeme_id, durum, fatura_no, ettn, kesim_at, pdf_dosya_id, alici_unvan, alici_vergi_no, alici_adres, matrah_kurus, kdv_kurus, toplam_kurus, kdv_orani)
        values ('$fatura', '$1', '$odeme', '$2', $no, $ettn, $kesim, $pdf, 'Ornek Egitim Ltd. Sti.', '1234567890', '{\"satir\":\"a\",\"ilce\":\"b\",\"il\":\"c\"}'::jsonb, 499900, 99980, 599880, 20)" >/dev/null
  printf '%s' "$fatura"
}

adim "0) Kurum ve sahip (A), ikinci kurum (B)"
read -r KURUM OTURUM TOKEN <<<"$(kurum_ac A)"
read -r KURUM_B _ TOKEN_B <<<"$(kurum_ac B)"
echo "kurum A: $KURUM"

adim "1) Yer tutucu PDF'i medyaya yukle (duyuru_eki)"
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 58>>stream\nBT /F1 18 Tf 20 70 Td (Kopru yer tutucu fatura) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > "$TMP/fatura.pdf"
BOYUT=$(wc -c < "$TMP/fatura.pdf" | tr -d ' ')
SHA=$(shasum -a 256 "$TMP/fatura.pdf" | cut -d' ' -f1)
GOVDE=$(jq -nc --argjson b "$BOYUT" --arg s "$SHA" --arg k "$(uuidgen | tr 'A-Z' 'a-z')" \
  '{tur:"duyuru_eki",mime_tipi:"application/pdf",boyut_bayt:$b,sha256:$s,istemci_anahtari:$k}')
IZIN=$(j -X POST "$MEDYA/v1/dosyalar" -H "authorization: Bearer $TOKEN" -d "$GOVDE")
DOSYA=$(echo "$IZIN" | jq -r '.dosya.id'); URL=$(echo "$IZIN" | jq -r '.yukleme.url')
if [ "$DOSYA" = "null" ] || [ -z "$DOSYA" ]; then echo "BASARISIZ: yukleme izni alinamadi: $IZIN"; exit 1; fi
sart "PUT" "$(curl -sS -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/pdf' --data-binary "@$TMP/fatura.pdf" "$URL")" 200
sart "tamam" "$(durum -X POST "$MEDYA/v1/dosyalar/$DOSYA/tamam" -H "authorization: Bearer $TOKEN")" 202
for _ in $(seq 1 60); do
  D=$(j "$MEDYA/v1/dosyalar/$DOSYA" -H "authorization: Bearer $TOKEN" | jq -r '.durum')
  if [ "$D" = "hazir" ] || [ "$D" = "islenemedi" ]; then break; fi
  sleep 0.5
done
sart "medya dosyasi hazir" "$D" hazir

adim "2) Faturalar: A'da 2 kesilmis (biri PDF'li) + 1 hazirlaniyor; B'de 1 PDF'li"
F_PDF=$(fatura_ekle "$KURUM" kesildi "$DOSYA")
F_PDFSIZ=$(fatura_ekle "$KURUM" kesildi "")
F_BEKLIYOR=$(fatura_ekle "$KURUM" bekliyor "")
F_B=$(fatura_ekle "$KURUM_B" kesildi "$DOSYA")

adim "3) Liste (sayfali)"
L=$(j "$API/v1/abonelik/kurumlar/$KURUM/faturalar?limit=2" -H "authorization: Bearer $TOKEN")
echo "$L" | jq -c '{n: (.faturalar|length), sonraki_imlec, ilk: .faturalar[0].durum}'
sart "ilk sayfa 2 kayit" "$(echo "$L" | jq '.faturalar|length')" 2
IMLEC=$(echo "$L" | jq -r '.sonraki_imlec')
L2=$(j "$API/v1/abonelik/kurumlar/$KURUM/faturalar?limit=2&imlec=$IMLEC" -H "authorization: Bearer $TOKEN")
sart "ikinci sayfa 1 kayit" "$(echo "$L2" | jq '.faturalar|length')" 1
sart "ikinci sayfa son" "$(echo "$L2" | jq -r '.sonraki_imlec')" null

adim "4) PDF adresi"
A=$(j "$API/v1/abonelik/kurumlar/$KURUM/faturalar/$F_PDF/pdf-adresi" -H "authorization: Bearer $TOKEN")
echo "$A" | jq -c '{mime_tipi, gecerlilik_bitis_at, url_basi: (.url|split("?")[0])}'
sart "mime" "$(echo "$A" | jq -r '.mime_tipi')" application/pdf
curl -sS "$(echo "$A" | jq -r '.url')" -o "$TMP/inen.pdf"
sart "adresten inen dosya PDF" "$(head -c 4 "$TMP/inen.pdf")" "%PDF"
sart "PDF'siz kesilmis fatura 409" "$(durum "$API/v1/abonelik/kurumlar/$KURUM/faturalar/$F_PDFSIZ/pdf-adresi" -H "authorization: Bearer $TOKEN")" 409
echo "   $(j "$API/v1/abonelik/kurumlar/$KURUM/faturalar/$F_BEKLIYOR/pdf-adresi" -H "authorization: Bearer $TOKEN" | jq -c '.error.code')"
sart "baska kurumun faturasi 404" "$(durum "$API/v1/abonelik/kurumlar/$KURUM/faturalar/$F_B/pdf-adresi" -H "authorization: Bearer $TOKEN")" 404
sart "B faturasi A dosyasina isaret ediyor: medya kurum suzgeci dosyayi vermez, 409" "$(durum "$API/v1/abonelik/kurumlar/$KURUM_B/faturalar/$F_B/pdf-adresi" -H "authorization: Bearer $TOKEN_B")" 409

adim "Tamam. Web'de denemek icin: kurum $KURUM, sahip telefonu $(otp_telefon "fatura-A-$RUN@example.com")"
