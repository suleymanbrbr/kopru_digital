#!/usr/bin/env bash
# Kayit/soru/rapor eksikleri akisi: uctan uca curl senaryosu.
#  1) Brans listesi kuruma gore suzulur (`GET /v1/hesap/bransler?kurum_id=`): yalniz atanmis branslar; baska kurum 403.
#  2) Ogrenci kendi geri bildirimlerini listeler (`GET /geri-bildirimlerim`), degistirilebilirlik bayragi.
#  3) Kayitlarim `izlenmemis_sayisi` sayfa bagimsizdir (limit=1 iken de gercek sayi), izledikce azalir.
#  4) Kaynak PATCH: eski `surum` 409 surum_cakismasi, olmayan konu 422 kaynak_konu_gecersiz.
#  5) Grup duzeyinde `yoklama` kapaninca panel ozetinde grup gostergesi null, alt liste suzgeci 403.
# Tekrar calistirilabilir (her calistirmada yeni kullanici/kurum). bash 3.2 (macOS) uyumlu.
#
# On kosul: kayit-akisi.sh ile ayni (api, veritabani, NATS). Dersi bitmis saymak icin `docker exec kopru-postgres-1 psql`
# ile dersin saati degistirilir (DB adi: $DB). Bu gorevde: API=http://localhost:4160 DB=kopru_g3, NATS 4243.
# Kullanim (repo kokunden): API=http://localhost:4160 DB=kopru_g3 services/api/scripts/kayit-soru-akisi.sh
set -euo pipefail

API="${API:-http://localhost:4260}"
DB="${DB:-kopru_paket_a}"
RUN="$RANDOM$RANDOM"
PAROLA="cok-gizli-parola"

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2 (beklenen $3)"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$@"; }
simdi() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
yeniAnahtar() { uuidgen | tr 'A-Z' 'a-z'; }
yarin() { date -u -v+1d +%F 2>/dev/null || date -u -d 'tomorrow' +%F; }
sql() { docker exec kopru-postgres-1 psql -U postgres -d "$DB" -tAc "$1"; }

kayit() { # $1 eposta $2 ad -> oturum belirteci
  local govde
  govde=$(jq -nc --arg e "$1" --arg p "$PAROLA" --arg a "$2" '{eposta:$e,parola:$p,gorunen_ad:$a}')
  j -X POST "$API/auth/eposta/kayit" -d "$govde" | jq -r '.oturum_belirteci'
}
token() { # $1 oturum belirteci, $2 (ops.) kurum_id -> erisim belirteci
  local govde
  govde=$(jq -nc --arg k "${2:-}" 'if $k == "" then {} else {kurum_id:$k} end')
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d "$govde" | jq -r '.access_token'
}
riza() { # $1 erisim belirteci: guncel KVKK metinlerini kabul eder
  local id govde
  for id in $(j "$API/v1/hesap/rizalar/guncel" -H "authorization: Bearer $1" | jq -r '.metinler[] | select(.kabul_edildi == false) | .id'); do
    govde=$(jq -nc --arg i "$id" '{riza_metni_id:$i}')
    j -X POST "$API/v1/hesap/rizalar" -H "authorization: Bearer $1" -d "$govde" >/dev/null
  done
}
davetle() { # $1 sahip token, $2 rol, $3 eposta, $4 ad -> "uyelik_id oturum" ; $KURUM kullanilir
  local davet belirtec oturum ilk kabul uyelik
  davet=$(jq -nc --arg r "$2" '{kanal:"baglanti",rol:$r}')
  belirtec=$(j -X POST "$API/v1/hesap/kurumlar/$KURUM/davetler" -H "authorization: Bearer $1" -d "$davet" | jq -r '.belirtec')
  oturum=$(kayit "$3" "$4"); ilk=$(token "$oturum"); riza "$ilk"
  kabul=$(jq -nc --arg b "$belirtec" '{belirtec:$b}')
  uyelik=$(j -X POST "$API/v1/hesap/davetler/kabul" -H "authorization: Bearer $ilk" -d "$kabul" | jq -r '.uyelik_id')
  printf '%s %s' "$uyelik" "$oturum"
}

adim "1) Kurum, grup, hoca (matematik atamasi), ogrenci; ders bitmis + yoklama geldi"
S_OTURUM=$(kayit "sahip$RUN@example.com" "Sahip Deneme"); S_ILK=$(token "$S_OTURUM"); riza "$S_ILK"
KURUM_GOVDE=$(jq -nc '{ad:"Kayit Soru Deneme Kurumu",tur:"kurum"}')
KURUM=$(j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $S_ILK" -d "$KURUM_GOVDE" | jq -r '.kurum.id')
S=$(token "$S_OTURUM" "$KURUM")
H="$API/v1/hesap/kurumlar/$KURUM"
D="$API/v1/ders/kurumlar/$KURUM"
GRUP_GOVDE=$(jq -nc '{tur:"grup",ad:"8-A Matematik"}')
GRUP=$(j -X POST "$H/gruplar" -H "authorization: Bearer $S" -d "$GRUP_GOVDE" | jq -r '.id')
HOCA_BILGI=$(davetle "$S" ogretmen "hoca$RUN@example.com" "Ayse Hoca")
HOCA_UYELIK=${HOCA_BILGI%% *}; HOCA_OTURUM=${HOCA_BILGI##* }
ATAMA_GOVDE=$(jq -nc --arg o "$HOCA_UYELIK" '{ogretmen_id:$o,brans_kodu:"matematik"}')
sart "ogretmen atamasi (201)" "$(durum -X POST "$H/gruplar/$GRUP/atamalar" -H "authorization: Bearer $S" -d "$ATAMA_GOVDE")" 201
O1_BILGI=$(davetle "$S" ogrenci "ogr1$RUN@example.com" "Ali Ogrenci")
O1=${O1_BILGI%% *}; O1_OTURUM=${O1_BILGI##* }
UYE_GOVDE=$(jq -nc --arg a "$O1" '{ogrenci_idleri:[$a]}')
sart "ogrenci gruba (201)" "$(durum -X POST "$H/gruplar/$GRUP/uyeler" -H "authorization: Bearer $S" -d "$UYE_GOVDE")" 201
HOCA=$(token "$HOCA_OTURUM" "$KURUM")
T1=$(token "$O1_OTURUM" "$KURUM")
DERS_GOVDE=$(jq -nc --arg g "$GRUP" --arg t "$(yarin)" '{grup_id:$g,tarih:$t,baslangic_saati:"23:00",sure_dk:60}')
DERS=$(j -X POST "$D/dersler" -H "authorization: Bearer $HOCA" -d "$DERS_GOVDE" | jq -r '.ders.id')
sql "update ders.dersler set baslangic_at = now() - interval '2 hours', bitis_at = now() - interval '1 hour', ilk_baslangic_at = now() - interval '2 hours' where id = '$DERS'" >/dev/null
YOKLAMA=$(jq -nc --arg a "$O1" --arg t "$(simdi)" '{yoklamalar:[{ogrenci_id:$a,durum:"geldi",isaretlenme_at:$t}]}')
sart "yoklama (200)" "$(durum -X PUT "$D/dersler/$DERS/yoklamalar" -H "authorization: Bearer $HOCA" -H "idempotency-key: $(yeniAnahtar)" -d "$YOKLAMA")" 200
echo "kurum: $KURUM  ders: $DERS"

adim "2) Brans listesi kuruma gore: yalniz atanmis brans; baska kurum 403"
sart "kurumsuz liste (tum branslar >= 17)" "$(j "$API/v1/hesap/bransler" -H "authorization: Bearer $S" | jq -r '(.bransler | length) >= 17')" true
sart "kurumlu liste" "$(j "$API/v1/hesap/bransler?kurum_id=$KURUM" -H "authorization: Bearer $S" | jq -r '[.bransler[].kod] | join(",")')" matematik
sart "ogrenci de okur" "$(j "$API/v1/hesap/bransler?kurum_id=$KURUM" -H "authorization: Bearer $T1" | jq -r '[.bransler[].kod] | join(",")')" matematik
sart "baska kurum kimligi (403)" "$(durum "$API/v1/hesap/bransler?kurum_id=$(uuidgen | tr 'A-Z' 'a-z')" -H "authorization: Bearer $S")" 403

adim "3) Ogrenci kendi geri bildirimlerini listeler"
sart "onceden bos" "$(j "$D/geri-bildirimlerim" -H "authorization: Bearer $T1" | jq -r '.geri_bildirimler | length')" 0
GB_GOVDE=$(jq -nc '{deger:"kismen",not:"Limit zor"}')
sart "geri bildirim ver (200)" "$(durum -X PUT "$D/dersler/$DERS/geri-bildirim" -H "authorization: Bearer $T1" -d "$GB_GOVDE")" 200
GB=$(j "$D/geri-bildirimlerim" -H "authorization: Bearer $T1")
sart "satir sayisi" "$(echo "$GB" | jq -r '.geri_bildirimler | length')" 1
sart "deger ve not" "$(echo "$GB" | jq -r '.geri_bildirimler[0] | [.deger, .not] | join(",")')" "kismen,Limit zor"
sart "degistirilebilir" "$(echo "$GB" | jq -r '.geri_bildirimler[0].degistirilebilir')" true
sart "sadece_degistirilebilir=true" "$(j "$D/geri-bildirimlerim?sadece_degistirilebilir=true" -H "authorization: Bearer $T1" | jq -r '.geri_bildirimler | length')" 1
sart "ogretmen goremez (403)" "$(durum "$D/geri-bildirimlerim" -H "authorization: Bearer $HOCA")" 403

adim "4) Kayitlarim: izlenmemis_sayisi sayfa bagimsiz"
LINKLER=$(jq -nc '{linkler:[{baslik:"K1",url:"https://zoom.us/rec/share/a"},{baslik:"K2",url:"https://zoom.us/rec/share/b"},{baslik:"K3",url:"https://zoom.us/rec/share/c"}]}')
EKLE=$(j -X POST "$D/dersler/$DERS/kaynaklar" -H "authorization: Bearer $HOCA" -d "$LINKLER")
K1=$(echo "$EKLE" | jq -r '.kaynaklar[0].id')
sart "kaynak surum 1" "$(echo "$EKLE" | jq -r '.kaynaklar[0].surum')" 1
KL=$(j "$D/kayitlarim?limit=1" -H "authorization: Bearer $T1")
sart "sayfada tek satir" "$(echo "$KL" | jq -r '.kayitlar | length')" 1
sart "izlenmemis_sayisi (limit=1 iken 3)" "$(echo "$KL" | jq -r '.izlenmemis_sayisi')" 3
j -X POST "$D/kayitlarim/$K1/izledim" -H "authorization: Bearer $T1" -d '{}' >/dev/null
sart "izledikten sonra 2" "$(j "$D/kayitlarim?limit=1" -H "authorization: Bearer $T1" | jq -r '.izlenmemis_sayisi')" 2

adim "5) Kaynak PATCH: iyimser kilit ve konu dogrulamasi"
P1=$(j -X PATCH "$D/kaynaklar/$K1" -H "authorization: Bearer $HOCA" -d "$(jq -nc '{baslik:"Yeni",surum:1}')")
sart "guncel surumle (surum 2)" "$(echo "$P1" | jq -r '.surum')" 2
ESKI=$(jq -nc '{baslik:"Eski",surum:1}')
sart "eski surum (409)" "$(durum -X PATCH "$D/kaynaklar/$K1" -H "authorization: Bearer $HOCA" -d "$ESKI")" 409
sart "eski surum kodu" "$(j -X PATCH "$D/kaynaklar/$K1" -H "authorization: Bearer $HOCA" -d "$ESKI" | jq -r '.error.code')" surum_cakismasi
KONU_YOK="01990000-0000-7000-8000-0000000000aa"
KONU_GOVDE=$(jq -nc --arg k "$KONU_YOK" '{konu_id:$k}')
sart "olmayan konu (422)" "$(durum -X PATCH "$D/kaynaklar/$K1" -H "authorization: Bearer $HOCA" -d "$KONU_GOVDE")" 422
sart "olmayan konu kodu" "$(j -X PATCH "$D/kaynaklar/$K1" -H "authorization: Bearer $HOCA" -d "$KONU_GOVDE" | jq -r '.error.code')" kaynak_konu_gecersiz

adim "6) Panel: grup duzeyinde yoklama kapaninca grup gostergesi null"
Z=$(j "$D/rapor/ozet?donem=7" -H "authorization: Bearer $S")
sart "kapatmadan once grup devam orani" "$(echo "$Z" | jq -r --arg g "$GRUP" '.gruplar[] | select(.grup_id == $g) | .devam.oran')" 1
KAPAT=$(jq -nc --arg g "$GRUP" '{modul_kodu:"yoklama",kapsam:"grup",kapsam_id:$g,acik:false}')
sart "modul grup duzeyinde kapatildi (200)" "$(durum -X PUT "$H/modul-ayarlari" -H "authorization: Bearer $S" -d "$KAPAT")" 200
Z2=$(j "$D/rapor/ozet?donem=7" -H "authorization: Bearer $S")
sart "grup devam gostergesi null" "$(echo "$Z2" | jq -r --arg g "$GRUP" '[.gruplar[] | select(.grup_id == $g) | .devam] | map(. == null) | all')" true
sart "kurum devam toplami bos (payda 0)" "$(echo "$Z2" | jq -r '.kurum.devam.payda')" 0
sart "alt liste suzgeci 403" "$(durum "$D/rapor/devam?donem=7&grup_id=$GRUP" -H "authorization: Bearer $S")" 403

echo
echo "TAMAM: kayit/soru/rapor eksikleri akisi basarili"
