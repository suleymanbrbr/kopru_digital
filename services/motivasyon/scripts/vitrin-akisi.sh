#!/usr/bin/env bash
# motivasyon rozet vitrini + yazma izinleri + panel Excel denetimi: uctan uca curl senaryosu (gercek api +
# motivasyon API + iki worker + NATS). Kurum + ogretmen + yonetici + 2 ogrenci kurar; ogrenci "haftanin
# yildizi" ile `yildiz_bronz` rozetini kazanir (ikinci rozet dogrudan veritabanina yazilir) -> vitrini ayarlar
# (en cok 3, kazanilmamis 422, tekrar 400, bos dizi vitrini bosaltir) -> `benim` ve ogretmen ozetinde gorunur;
# baska ogrenci etkilenmez; ogretmen/yonetici/sahip vitrin ve odak yazamaz (izin sozlugu 13: oyunlastirma.yaz).
# Sonra panel Excel indirmesi `hesap.denetim_kayitlari`na `rapor.disa_aktar` olarak dusuyor (kisisel veri yok)
# ve kademe bazli modul ayari (api) calisiyor.
# On kosullar `odak-karakter-akisi.sh` basligindaki gibidir (veritabani adlari kopru_api_g4 /
# kopru_motivasyon_g4, NATS `g4-nats` 4244, api 4170, motivasyon 4171; hepsi ortam degiskeniyle degisir).
# Kullanim (repo kokunden):
#   API=http://localhost:4170 MOT=http://localhost:4171 MOT_DB=kopru_motivasyon_g4 API_DB=kopru_api_g4 \
#     services/motivasyon/scripts/vitrin-akisi.sh
# bash 3.2 (macOS) uyumlu. Gereken: curl, jq, docker, uuidgen.
set -euo pipefail

API="${API:-http://localhost:4170}"
MOT="${MOT:-http://localhost:4171}"
MOT_DB="${MOT_DB:-kopru_motivasyon_g4}"
API_DB="${API_DB:-kopru_api_g4}"
RUN="$RANDOM$RANDOM"
PAROLA="cok-gizli-parola"

j() { curl -sS -H 'content-type: application/json' "$@"; }
adim() { printf '\n== %s\n' "$*"; }
sart() { if [ "$#" -ne 3 ]; then echo "BASARISIZ: sart 3 arguman ister, $# geldi ($1)"; exit 2; fi; if [ "$2" != "$3" ]; then echo "BASARISIZ: $1 (beklenen $3, gelen $2)"; exit 1; fi; echo "ok: $1 -> $2 (beklenen $3)"; }
durum() { curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$@"; }
yeniAnahtar() { uuidgen | tr 'A-Z' 'a-z'; }
msql() { docker exec kopru-postgres-1 psql -U postgres -d "$MOT_DB" -tAc "$1"; }
asql() { docker exec kopru-postgres-1 psql -U postgres -d "$API_DB" -tAc "$1"; }

kayit() { # $1 eposta $2 ad -> oturum belirteci
  local govde
  govde=$(jq -nc --arg e "$1" --arg p "$PAROLA" --arg a "$2" '{eposta:$e,parola:$p,gorunen_ad:$a}')
  local t i # kayit ucu dakikada sinirli (429): bekleyip yeniden dener
  for i in $(seq 1 12); do
    t=$(j -X POST "$API/auth/eposta/kayit" -d "$govde" | jq -r '.oturum_belirteci // empty')
    if [ -n "$t" ]; then printf '%s' "$t"; return 0; fi
    sleep 6
  done
  echo "BASARISIZ: kayit olmadi ($1)" >&2; exit 1
}
token() { # $1 oturum belirteci, $2 (ops.) kurum_id -> erisim belirteci
  local govde
  govde=$(jq -nc --arg k "${2:-}" 'if $k == "" then {} else {kurum_id:$k} end')
  j -X POST "$API/auth/token" -H "authorization: Bearer $1" -d "$govde" | jq -r '.access_token'
}
riza() { # $1 erisim belirteci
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
satir() { # $1 sql sayisi icin sorgu, $2 beklenen (tuketici gecikmesi icin bekler)
  local i v
  for i in $(seq 1 60); do v=$(msql "$1"); if [ "$v" = "$2" ]; then return 0; fi; sleep 0.5; done
  echo "BASARISIZ: '$1' -> $v (beklenen $2)"; exit 1
}
benim() { j "$MOT/v1/motivasyon/kurumlar/$KURUM/benim" -H "authorization: Bearer $O"; }
mot() { # $1 yontem $2 yol $3 belirtec $4 (ops.) govde
  if [ -n "${4:-}" ]; then j -X "$1" "$MOT/v1/motivasyon/kurumlar/$KURUM$2" -H "authorization: Bearer $3" -d "$4"
  else curl -sS -X "$1" "$MOT/v1/motivasyon/kurumlar/$KURUM$2" -H "authorization: Bearer $3"; fi
}
motd() { # durum kodu
  if [ -n "${4:-}" ]; then durum -X "$1" "$MOT/v1/motivasyon/kurumlar/$KURUM$2" -H "authorization: Bearer $3" -d "$4"
  else curl -sS -o /dev/null -w '%{http_code}' -X "$1" "$MOT/v1/motivasyon/kurumlar/$KURUM$2" -H "authorization: Bearer $3"; fi
}
yarin() { date -u -v+1d +%Y-%m-%d 2>/dev/null || date -u -d tomorrow +%Y-%m-%d; }

adim "0) Kurum, grup, ogretmen, yonetici ve 2 ogrenci"
S_OTURUM=$(kayit "sahip$RUN@example.com" "Sahip Deneme"); S_ILK=$(token "$S_OTURUM"); riza "$S_ILK"
KURUM=$(j -X POST "$API/v1/hesap/kurumlar" -H "authorization: Bearer $S_ILK" -d "$(jq -nc '{ad:"Vitrin Deneme Kurumu",tur:"kurum"}')" | jq -r '.kurum.id')
S=$(token "$S_OTURUM" "$KURUM")
H="$API/v1/hesap/kurumlar/$KURUM"
GRUP=$(j -X POST "$H/gruplar" -H "authorization: Bearer $S" -d "$(jq -nc '{tur:"grup",ad:"8-A Matematik"}')" | jq -r '.id')
HOCA_BILGI=$(davetle "$S" ogretmen "hoca$RUN@example.com" "Ayse Hoca"); HOCA_UYELIK=${HOCA_BILGI%% *}; HOCA_OTURUM=${HOCA_BILGI##* }
sart "ogretmen atamasi (201)" "$(durum -X POST "$H/gruplar/$GRUP/atamalar" -H "authorization: Bearer $S" -d "$(jq -nc --arg o "$HOCA_UYELIK" '{ogretmen_id:$o,brans_kodu:"matematik"}')")" 201
YON_BILGI=$(davetle "$S" yonetici "yon$RUN@example.com" "Yonetici Deneme"); YON_OTURUM=${YON_BILGI##* }
OGRS=""; OTURUMLAR=""
for i in 1 2; do
  B=$(davetle "$S" ogrenci "ogr$i-$RUN@example.com" "Ogrenci $i"); U=${B%% *}
  sart "ogrenci $i gruba (201)" "$(durum -X POST "$H/gruplar/$GRUP/uyeler" -H "authorization: Bearer $S" -d "$(jq -nc --arg a "$U" '{ogrenci_idleri:[$a]}')")" 201
  OGRS="$OGRS $U"; OTURUMLAR="$OTURUMLAR ${B##* }"
done
set -- $OGRS; OGR1=$1; OGR2=$2
set -- $OTURUMLAR; O1=$1; O2=$2
HOCA=$(token "$HOCA_OTURUM" "$KURUM"); YON=$(token "$YON_OTURUM" "$KURUM"); O=$(token "$O1" "$KURUM"); OT2=$(token "$O2" "$KURUM")
sart "motivasyon /ready" "$(curl -sS -o /dev/null -w '%{http_code}' "$MOT/ready")" 200
satir "select count(*) from motivasyon.grup_uyesi_kopyalari where kurum_id = '$KURUM'" 2
satir "select count(*) from motivasyon.atama_kopyalari where kurum_id = '$KURUM' and ogretmen_id = '$HOCA_UYELIK'" 1

adim "1) Rozet kazanma: haftanin yildizi -> yildiz_bronz; ikinci rozet dogrudan veritabanina"
sart "yildiz verildi (50 XP + rozet)" "$(mot POST /haftanin-yildizlari "$HOCA" "$(jq -nc --arg o "$OGR1" --arg g "$GRUP" '{ogrenci_id:$o,grup_id:$g}')" | jq -c '[.xp,.yeni_rozetler]')" '[50,["yildiz_bronz"]]'
msql "insert into motivasyon.ogrenci_rozetleri (id, kurum_id, ogrenci_id, rozet_kodu, kaynak_olay_id) values (gen_random_uuid(), '$KURUM', '$OGR1', 'odev_bronz', gen_random_uuid())" >/dev/null
sart "baslangicta vitrin bos" "$(benim | jq -c '.rozetler.vitrin')" '[]'

adim "2) Vitrin: ayarla, sirayi koru, sinirlar"
vit() { mot PUT /benim/rozet-vitrini "$1" "$2"; }
vitd() { motd PUT /benim/rozet-vitrini "$1" "$2"; }
sart "iki rozet vitrine (200, sirayla)" "$(vit "$O" '{"rozet_kodlari":["odev_bronz","yildiz_bronz"]}' | jq -c '.vitrin')" '["odev_bronz","yildiz_bronz"]'
sart "benim.rozetler.vitrin" "$(benim | jq -c '.rozetler.vitrin')" '["odev_bronz","yildiz_bronz"]'
sart "ayni yazim idempotent" "$(vitd "$O" '{"rozet_kodlari":["odev_bronz","yildiz_bronz"]}')" 200
sart "kazanilmamis rozet (422)" "$(vitd "$O" '{"rozet_kodlari":["odev_bronz","odak_altin"]}')" 422
sart "kazanilmamis rozet kodu" "$(vit "$O" '{"rozet_kodlari":["odak_altin"]}' | jq -r '.error.code')" rozet_kazanilmamis
sart "tekrar eden kod (400)" "$(vitd "$O" '{"rozet_kodlari":["odev_bronz","odev_bronz"]}')" 400
sart "4 rozet (400)" "$(vitd "$O" '{"rozet_kodlari":["a","b","c","d"]}')" 400
sart "basarisiz istekler vitrini bozmadi" "$(benim | jq -c '.rozetler.vitrin')" '["odev_bronz","yildiz_bronz"]'
sart "sirayi degistir" "$(vit "$O" '{"rozet_kodlari":["yildiz_bronz","odev_bronz"]}' | jq -c '.vitrin')" '["yildiz_bronz","odev_bronz"]'
sart "veritabani: kurum_id ve sira" "$(msql "select string_agg(sira || ':' || rozet_kodu, ',' order by sira) from motivasyon.rozet_vitrini where kurum_id = '$KURUM' and ogrenci_id = '$OGR1'")" "1:yildiz_bronz,2:odev_bronz"
sart "baska ogrencinin vitrini etkilenmedi" "$(j "$MOT/v1/motivasyon/kurumlar/$KURUM/benim" -H "authorization: Bearer $OT2" | jq -c '.rozetler.vitrin')" '[]'
sart "baska ogrenci o rozeti secemez (422)" "$(motd PUT /benim/rozet-vitrini "$OT2" '{"rozet_kodlari":["yildiz_bronz"]}')" 422
sart "ogretmen ozetinde vitrin gorunur" "$(mot GET "/ogrenciler/$OGR1/ozet" "$HOCA" | jq -c '.rozetler.vitrin')" '["yildiz_bronz","odev_bronz"]'
sart "bosalt" "$(vit "$O" '{"rozet_kodlari":[]}' | jq -c '.vitrin')" '[]'
sart "kimliksiz (401)" "$(durum -X PUT "$MOT/v1/motivasyon/kurumlar/$KURUM/benim/rozet-vitrini" -d '{"rozet_kodlari":[]}')" 401
sart "baska kurum yolu (403)" "$(durum -X PUT "$MOT/v1/motivasyon/kurumlar/$(yeniAnahtar)/benim/rozet-vitrini" -H "authorization: Bearer $O" -d '{"rozet_kodlari":[]}')" 403

adim "3) Yazma izinleri (sozluk 13): kim neyi yapabiliyor degismedi"
sart "ogretmen vitrin yazamaz (403)" "$(vitd "$HOCA" '{"rozet_kodlari":[]}')" 403
sart "yonetici vitrin yazamaz (403)" "$(vitd "$YON" '{"rozet_kodlari":[]}')" 403
sart "sahip vitrin yazamaz (403)" "$(vitd "$S" '{"rozet_kodlari":[]}')" 403
sart "ogretmen karakter secemez (403)" "$(motd POST /karakter "$HOCA" '{"tur_kodu":"kivilcim","ad":"Piril"}')" 403
sart "yonetici odak baslatamaz (403)" "$(motd POST /odak-oturumlari "$YON" "$(jq -nc --arg i "$(yeniAnahtar)" '{istemci_id:$i,mod:"25_5"}')")" 403
sart "ogrenci yildiz veremez (403)" "$(motd POST /haftanin-yildizlari "$O" "$(jq -nc --arg o "$OGR2" --arg g "$GRUP" '{ogrenci_id:$o,grup_id:$g}')")" 403
sart "ogrenci seri duraklatamaz (403)" "$(motd POST "/gruplar/$GRUP/seri-duraklatmalari" "$O" "$(jq -nc --arg b "$(yarin)" '{baslangic_gun:$b,bitis_gun:$b}')")" 403
sart "ogretmen seri duraklatabilir (201)" "$(motd POST "/gruplar/$GRUP/seri-duraklatmalari" "$HOCA" "$(jq -nc --arg b "$(yarin)" '{baslangic_gun:$b,bitis_gun:$b}')")" 201
sart "yonetici yildiz verebilir (201)" "$(motd POST /haftanin-yildizlari "$YON" "$(jq -nc --arg o "$OGR2" --arg g "$GRUP" '{ogrenci_id:$o,grup_id:$g}')")" 201

adim "4) Panel Excel indirmesi denetim kaydina duser (kisisel veri yok)"
sart "baslangicta kayit yok" "$(asql "select count(*) from hesap.denetim_kayitlari where kurum_id = '$KURUM' and eylem = 'rapor.disa_aktar'")" 0
sart "sahip Excel indirir (200)" "$(curl -sS -o /tmp/g4-vitrin-panel.xlsx -w '%{http_code}' "$API/v1/ogrenme/kurumlar/$KURUM/rapor/disa-aktar?donem=30" -H "authorization: Bearer $S")" 200
sart "ogretmen Excel indirir (200)" "$(curl -sS -o /dev/null -w '%{http_code}' "$API/v1/ogrenme/kurumlar/$KURUM/rapor/disa-aktar" -H "authorization: Bearer $HOCA")" 200
sart "ogrenci Excel indiremez (403, kayit yok)" "$(curl -sS -o /dev/null -w '%{http_code}' "$API/v1/ogrenme/kurumlar/$KURUM/rapor/disa-aktar" -H "authorization: Bearer $O")" 403
sart "2 denetim kaydi" "$(asql "select count(*) from hesap.denetim_kayitlari where kurum_id = '$KURUM' and eylem = 'rapor.disa_aktar'")" 2
asql "select aktor_uyelik_id, hedef_turu, sonra::text, created_at from hesap.denetim_kayitlari where kurum_id = '$KURUM' and eylem = 'rapor.disa_aktar' order by created_at"
sart "kayitta ad/eposta yok" "$(asql "select count(*) from hesap.denetim_kayitlari where kurum_id = '$KURUM' and eylem = 'rapor.disa_aktar' and (sonra::text ilike '%@%' or sonra::text ilike '%Ogrenci%')")" 0

adim "5) Kademe bazli modul ayari (api)"
KADEME=$(j "$H/kademeler" -H "authorization: Bearer $S" | jq -r '.kademeler[0].id')
sart "kademe var" "$([ -n "$KADEME" ] && [ "$KADEME" != null ] && echo evet || echo hayir)" evet
sart "kademede oyunlastirma kapat (200)" "$(durum -X PUT "$H/modul-ayarlari" -H "authorization: Bearer $S" -d "$(jq -nc --arg k "$KADEME" '{modul_kodu:"oyunlastirma",kapsam:"kademe",kapsam_id:$k,acik:false}')")" 200
sart "ayar listede (kapsam kademe)" "$(j "$H/modul-ayarlari" -H "authorization: Bearer $S" | jq -c '[.ayarlar[] | select(.kapsam=="kademe") | [.modul_kodu,.acik]]')" '[["oyunlastirma",false]]'
sart "mirasa don (200)" "$(durum -X PUT "$H/modul-ayarlari" -H "authorization: Bearer $S" -d "$(jq -nc --arg k "$KADEME" '{modul_kodu:"oyunlastirma",kapsam:"kademe",kapsam_id:$k,acik:null}')")" 200
sart "ogretmen modul ayari yazamaz (403)" "$(durum -X PUT "$H/modul-ayarlari" -H "authorization: Bearer $HOCA" -d "$(jq -nc --arg k "$KADEME" '{modul_kodu:"oyunlastirma",kapsam:"kademe",kapsam_id:$k,acik:false}')")" 403

printf '\nTUM ADIMLAR GECTI\n'
