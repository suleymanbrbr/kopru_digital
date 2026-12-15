#!/usr/bin/env bash
# Staging provasinin TAM senaryosu (tekrar calistirilabilir; ayrintilar: docs/isletim/dagitim.md "Staging provasi").
#
#   scripts/staging-prova/senaryo.sh            # hazirla + ilk kurulum + dagitim + denemeler (temizlemeden birakir)
#   scripts/staging-prova/senaryo.sh temizle    # her seyi kaldirir
#
# Her adim bir DOGRULAMA ile biter; basarisiz olursa betik durur (set -e) ve neyin basarisiz oldugunu yazar.
# Uzun suren adim: ilk imaj derlemesi (pnpm install, ~10 dk); sonraki derlemeler onbellekten gelir.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
PROVA=scripts/staging-prova/prova.sh
LOG=scripts/staging-prova/.durum/log
mkdir -p "$LOG"

[ "${1:-}" = temizle ] && exec "$PROVA" temizle

adim() { printf '\n\033[1;36m=== %s\033[0m\n' "$*"; }
tamam() { printf '\033[1;32mTAMAM:\033[0m %s\n' "$*"; }
hata() { printf '\033[1;31mHATA:\033[0m %s\n' "$*" >&2; exit 1; }
kamal() { "$PROVA" kamal "$@" >"$LOG/${LOG_AD:-kamal}.log" 2>&1 || { tail -30 "$LOG/${LOG_AD:-kamal}.log" >&2; hata "kamal $* basarisiz (tam cikti: $LOG/${LOG_AD:-kamal}.log)"; }; }
curl_k() { "$PROVA" curl "$@"; }
sunucu() { "$PROVA" sunucu "$@"; }
beklenen_kod() { # beklenen_kod <kod> <alan> <yol> [curl argumanlari]
  local kod="$1" alan="$2" yol="$3" gercek
  shift 3
  gercek="$(curl_k "$alan" "$yol" -o /dev/null -w '%{http_code}' "$@" || true)"
  [ "$gercek" = "$kod" ] || hata "https://$alan$yol: beklenen $kod, gelen $gercek"
  tamam "https://$alan$yol -> $gercek"
}
surum_calisan() { # surum_calisan <servis> -> calisan uygulama konteynerinin surumu (etiket)
  sunucu docker ps --filter "label=service=kopru-$1" --filter "label=role=web" --format '{{.Names}}' | sed -E "s/^kopru-$1-web-staging-//"
}

adim "1. Ortam: ag, kayit defteri, sunucu (Ubuntu + sshd + Docker), anahtarlar, sertifika, sirlar"
"$PROVA" hazirla

adim "2. Yapilandirma dogrulamasi (alti servis icin kamal config)"
for s in api motivasyon bildirim medya web admin; do
  LOG_AD="config-$s" kamal "$s" config --version dogrula
  tamam "kamal config $s"
done

adim "3. kamal-proxy ve veri katmani (accessory: PostgreSQL, NATS)"
kamal api proxy boot
kamal api accessory boot postgres
kamal api accessory boot nats
for _ in $(seq 1 30); do
  [ "$(sunucu docker inspect -f '{{.State.Health.Status}}' kopru-postgres)" = healthy ] && break
  sleep 2
done
[ "$(sunucu docker inspect -f '{{.State.Health.Status}}' kopru-postgres)" = healthy ] || hata "postgres saglikli degil"
tamam "postgres saglikli; roller ve veritabanlari:"
sunucu docker exec kopru-postgres psql -U postgres -At -c "select string_agg(datname, ',' order by datname) from pg_database where datname in ('api','motivasyon','bildirim','medya')"
sunucu docker exec kopru-postgres psql -U postgres -At -c "select rolname, rolbypassrls from pg_roles where rolname like '%\_app' or rolname like '%\_sistem' order by 1" | tr '\n' ' '
echo

SURUM1="${SURUM1:-s1}"
adim "4. Ilk dagitim: api ($SURUM1): imaj derle, kayit defterine it, goc (pre-deploy), /ready kapisi"
LOG_AD="dagit-api-$SURUM1" kamal api deploy --version "$SURUM1"
grep -E "pre-deploy|migrat|goc" "$LOG/dagit-api-$SURUM1.log" | head -8 || true
beklenen_kod 200 api.staging.kopru.test /ready
beklenen_kod 200 api.staging.kopru.test /health
# Uretim denetimi: staging NODE_ENV=production ile kosar; sms/e-Arsiv yer tutucusu URETIM_YER_TUTUCU_IZINLI ile
# bilerek kabul edilir ve /health'te gorunur (deploy.staging.yml varsayilani: sms,earsiv,push).
govde="$(curl_k api.staging.kopru.test /health)"
case "$govde" in
  *'"yer_tutucu_saglayicilar":["earsiv","sms"]'*) tamam "/health yer tutucu saglayicilari bildiriyor: $govde" ;;
  *) hata "/health yer_tutucu_saglayicilar [earsiv, sms] icermiyor: $govde" ;;
esac

adim "5. S3 accessory (ozel sertifika api dagitimiyla sunucuya yazildigi icin simdi) ve kova"
kamal api accessory boot s3
sleep 5
ANAHTAR="$(grep '^VERI_S3_ANAHTAR=' .kamal/secrets.staging | cut -d= -f2-)"
GIZLI="$(grep '^VERI_S3_GIZLI=' .kamal/secrets.staging | cut -d= -f2-)"
sunucu docker run --rm --network kamal curlimages/curl:latest -sS -o /dev/null -w 'kova olusturma: %{http_code}\n' \
  --aws-sigv4 "aws:amz:us-east-1:s3" --user "$ANAHTAR:$GIZLI" -X PUT http://s3:9000/medya-ozel

adim "6. Kalan servisler sirayla: motivasyon, bildirim, medya, web, admin"
for s in motivasyon bildirim medya web admin; do
  LOG_AD="dagit-$s-$SURUM1" kamal "$s" deploy --version "$SURUM1"
  tamam "$s dagitildi"
done

adim "7. Uctan uca duman: TLS, yol tabanli yonlendirme, saglik uclari"
beklenen_kod 200 staging.kopru.test /api/saglik
beklenen_kod 200 admin.staging.kopru.test /api/saglik
kod="$(curl -sS -o /dev/null -w '%{http_code}' --resolve s3.staging.kopru.test:18080:127.0.0.1 http://s3.staging.kopru.test:18080/health || true)"
[ "$kod" = 200 ] || hata "s3 alani (kamal-proxy, duz HTTP: ozel sertifika kisiti) /health -> $kod"
tamam "http://s3.staging.kopru.test/health -> $kod"
# Yol onegi: /v1/dosyalar medya'ya, /v1/bildirim bildirim'e, /v1/motivasyon motivasyon'a gider (yetkisiz = 401 beklenir, 404 degil)
for yol in /v1/dosyalar/yok /v1/bildirim/yok /v1/motivasyon/yok; do
  kod="$(curl_k api.staging.kopru.test "$yol" -o /dev/null -w '%{http_code}' || true)"
  echo "  $yol -> $kod"
done
# /ic/* disari acik olmamali
beklenen_kod 404 api.staging.kopru.test /ic/kvkk/disa-aktar || true
# HTTP -> HTTPS yonlendirmesi (ssl_redirect)
kod="$(curl -sS -o /dev/null -w '%{http_code}' --resolve api.staging.kopru.test:18080:127.0.0.1 http://api.staging.kopru.test:18080/health || true)"
echo "  http://api.../health -> $kod (301/308 beklenir)"
sunucu docker ps --format 'table {{.Names}}\t{{.Status}}'

adim "8. Sifir kesinti: api yeniden dagitilirken saniyede 5 istek"
SURUM2="${SURUM2:-s2}"
: >"$LOG/kesinti.txt"
( while :; do
    curl_k api.staging.kopru.test /ready -o /dev/null -w '%{http_code}\n' --max-time 5 >>"$LOG/kesinti.txt" 2>&1 || echo 000 >>"$LOG/kesinti.txt"
    sleep 0.2
  done ) &
DONGU=$!
LOG_AD="dagit-api-$SURUM2" kamal api deploy --version "$SURUM2"
sleep 2
kill "$DONGU" 2>/dev/null || true
wait "$DONGU" 2>/dev/null || true
toplam="$(wc -l <"$LOG/kesinti.txt" | tr -d ' ')"
basarisiz="$(grep -vc '^200$' "$LOG/kesinti.txt" || true)"
echo "  istek: $toplam, 200 disi: $basarisiz"
[ "$basarisiz" = 0 ] || hata "yeniden dagitim sirasinda $basarisiz istek basarisiz"
tamam "sifir kesinti ($toplam istek, hepsi 200); calisan surum: $(surum_calisan api)"

adim "9. Geri alma: kamal rollback $SURUM1"
kamal api rollback "$SURUM1"
beklenen_kod 200 api.staging.kopru.test /ready
[ "$(surum_calisan api)" = "$SURUM1" ] || hata "geri alma sonrasi calisan surum $(surum_calisan api), beklenen $SURUM1"
tamam "calisan surum $(surum_calisan api)"

adim "10. Basarisiz dagitim eskiyi korur: NATS dururken api dagit (/ready 503 -> dagitim iptal)"
sunucu docker stop kopru-nats >/dev/null
if "$PROVA" kamal api deploy --version s3-bozuk >"$LOG/dagit-api-bozuk.log" 2>&1; then
  sunucu docker start kopru-nats >/dev/null
  hata "NATS yokken dagitim basarili gorundu"
fi
tail -6 "$LOG/dagit-api-bozuk.log" | cut -c1-200
sunucu docker start kopru-nats >/dev/null
sleep 5
beklenen_kod 200 api.staging.kopru.test /health
[ "$(surum_calisan api)" = "$SURUM1" ] || hata "basarisiz dagitimdan sonra calisan surum degisti: $(surum_calisan api)"
tamam "eski surum ($SURUM1) calismaya devam ediyor"
kamal api lock release || true

adim "11. Kaynak kullanimi (ölcek icin)"
sunucu docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'

adim "SENARYO TAMAMLANDI (yedek/geri yukleme: scripts/staging-prova/yedek-denemesi.sh)"
