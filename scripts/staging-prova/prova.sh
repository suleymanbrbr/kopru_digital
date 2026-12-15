#!/usr/bin/env bash
# Staging dagitiminin YEREL PROVASI (docs/isletim/dagitim.md "Staging provasi").
#
# "Sunucu" bir Docker konteyneridir (Ubuntu + sshd + Docker Engine); Kamal resmi imajindan (ghcr.io/basecamp/kamal)
# calisir ve sunucuya ssh ile baglanir. Mac'e hicbir sistem yazilimi kurulmaz; her sey kopru-prova-* adli
# konteyner/ag/hacimlerdir ve `temizle` ile tamamen kaldirilir. Gelistirme altyapisina (5432/5433/4222/9000)
# dokunmaz; yalniz 127.0.0.1:15000 (kayit defteri), 18080/18443 (kamal-proxy), 18022 (ssh) portlarini kullanir.
#
#   scripts/staging-prova/prova.sh hazirla            # ag, kayit defteri, sunucu, anahtarlar, sertifika, sirlar
#   scripts/staging-prova/prova.sh kamal <servis> <kamal argumanlari...>     # ornek: kamal api deploy --version s1
#   scripts/staging-prova/prova.sh sunucu <komut...>  # sunucuda (deploy kullanicisiyla) komut
#   scripts/staging-prova/prova.sh curl <alan> <yol> [curl argumanlari]      # kamal-proxy'ye TLS ile istek
#   scripts/staging-prova/prova.sh temizle            # her seyi kaldirir
# Tam senaryo (kanit ciktilariyla): scripts/staging-prova/senaryo.sh
set -euo pipefail

BETIK_DIZINI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPO="$(cd "$BETIK_DIZINI/../.." && pwd)"
DURUM="$BETIK_DIZINI/.durum"

AG=kopru-prova
SUNUCU=kopru-prova-sunucu
KAYIT=kopru-prova-registry
KAYIT_PORT=15000
HTTP_PORT=18080
HTTPS_PORT=18443
SSH_PORT=18022
KAMAL_IMAJ="${KAMAL_IMAJ:-ghcr.io/basecamp/kamal:v2.12.0}"
HEDEF=staging
KAMAL_AG_ALT_AGI=172.30.0.0/16   # sunucuda kamal agi bu alt agla sabitlenir (ADR 0009: TRUST_PROXY)
ISARET="# prova.sh tarafindan uretilir"

gunluk() { printf '\033[1m[prova %s]\033[0m %s\n' "$(date +%H:%M:%S)" "$*"; }

alanlar() { # prova alan adlari (hepsi 127.0.0.1'e cozulur; curl --resolve ile)
  echo api.staging.kopru.test staging.kopru.test admin.staging.kopru.test
}

hazirla() {
  mkdir -p "$DURUM/ssh" "$DURUM/tls"

  docker network inspect "$AG" >/dev/null 2>&1 || docker network create "$AG" >/dev/null

  if ! docker inspect "$KAYIT" >/dev/null 2>&1; then
    gunluk "yerel kayit defteri baslatiliyor (127.0.0.1:$KAYIT_PORT)"
    docker run -d --name "$KAYIT" --network "$AG" -p "127.0.0.1:$KAYIT_PORT:5000" \
      -v kopru-prova-kayit:/var/lib/registry registry:2 >/dev/null
  fi

  if [ ! -f "$DURUM/ssh/id_ed25519" ]; then
    ssh-keygen -q -t ed25519 -N '' -C kopru-prova -f "$DURUM/ssh/id_ed25519"
  fi
  cp "$DURUM/ssh/id_ed25519.pub" "$DURUM/yetkili_anahtarlar"
  printf 'Host *\n  StrictHostKeyChecking no\n  UserKnownHostsFile /dev/null\n  LogLevel ERROR\n  User deploy\n  IdentityFile /root/.ssh/id_ed25519\n' \
    >"$DURUM/ssh/config"

  # Kendinden imzali sertifika: uc alan adini kapsar. Kendi (VM) saatiyle uretilir, bir gun geriden baslar.
  if [ ! -f "$DURUM/tls/sertifika.pem" ]; then
    gunluk "kendinden imzali TLS sertifikasi uretiliyor"
    cat >"$DURUM/tls/openssl.cnf" <<'CNF'
[req]
distinguished_name = dn
x509_extensions = uzanti
prompt = no
[dn]
CN = *.staging.kopru.test
[uzanti]
subjectAltName = DNS:api.staging.kopru.test, DNS:staging.kopru.test, DNS:admin.staging.kopru.test, DNS:s3.staging.kopru.test
CNF
    docker run --rm -v "$DURUM/tls:/tls" alpine/openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
      -keyout /tls/anahtar.pem -out /tls/sertifika.pem -config /tls/openssl.cnf >/dev/null 2>&1
  fi

  sirlari_uret

  if ! docker image inspect kopru-prova/sunucu >/dev/null 2>&1; then
    gunluk "sunucu imaji derleniyor"
    docker build -q -t kopru-prova/sunucu "$BETIK_DIZINI/sunucu" >/dev/null
  fi

  if ! docker inspect "$SUNUCU" >/dev/null 2>&1; then
    gunluk "sunucu konteyneri baslatiliyor (Ubuntu + sshd + Docker)"
    docker run -d --name "$SUNUCU" --hostname sunucu --network "$AG" --network-alias sunucu --privileged --init \
      -v kopru-prova-sunucu-docker:/var/lib/docker \
      -v "$DURUM/yetkili_anahtarlar:/anahtar/yetkili_anahtarlar:ro" \
      -p "127.0.0.1:$HTTP_PORT:80" -p "127.0.0.1:$HTTPS_PORT:443" -p "127.0.0.1:$SSH_PORT:22" \
      kopru-prova/sunucu >/dev/null
  else
    docker start "$SUNUCU" >/dev/null 2>&1 || true
  fi
  for _ in $(seq 1 90); do
    sunucu docker info >/dev/null 2>&1 && break
    sleep 1
  done
  sunucu docker network inspect kamal >/dev/null 2>&1 || sunucu docker network create --subnet "$KAMAL_AG_ALT_AGI" kamal >/dev/null
  sunucu docker info --format 'sunucu Docker {{.ServerVersion}} ({{.Architecture}}, {{.Driver}})'
}

# Sirlar .kamal/ altina yazilir (git'e girmez: .gitignore). Degerler prova icin uretilir, gercek sir degildir.
sirlari_uret() {
  local dosya="$DEPO/.kamal/secrets.$HEDEF" ortak="$DEPO/.kamal/secrets-common" f
  for f in "$dosya" "$ortak"; do
    if [ -s "$f" ] && ! grep -q "^$ISARET" "$f"; then
      echo "HATA: $f var ve prova tarafindan uretilmemis; ustune yazmiyorum. Tasiyin ya da silin." >&2
      return 1
    fi
  done
  [ -f "$DURUM/parolalar" ] || {
    {
      for ad in API MOTIVASYON BILDIRIM MEDYA; do
        for rol in "" _APP _SISTEM; do
          printf 'DB_PAROLA_%s%s=%s\n' "$ad" "$rol" "$(openssl rand -hex 12)"
        done
      done
      printf 'DB_PAROLA_IZLEME=%s\n' "$(openssl rand -hex 12)"
      printf 'BETTER_AUTH_SECRET=%s\n' "$(openssl rand -hex 32)"
      printf 'KAYNAK_PAROLA_ANAHTARI=%s\n' "$(openssl rand -base64 32)"
      printf 'S3_ANAHTAR=%s\nS3_GIZLI=%s\n' "prova$(openssl rand -hex 6)" "$(openssl rand -hex 20)"
      printf 'POSTGRES_PAROLA=%s\n' "$(openssl rand -hex 16)"
    } >"$DURUM/parolalar"
  }
  # shellcheck disable=SC1091
  . "$DURUM/parolalar"
  printf '%s\nKAMAL_REGISTRY_PASSWORD=prova\n' "$ISARET" >"$ortak"
  {
    printf '%s (gercek sir degil)\n' "$ISARET"
    cat <<'SIR'
STAGING_TLS_SERTIFIKA=$(cat scripts/staging-prova/.durum/tls/sertifika.pem)
STAGING_TLS_ANAHTAR=$(cat scripts/staging-prova/.durum/tls/anahtar.pem)
SIR
    for ad in API MOTIVASYON BILDIRIM MEDYA; do
      kucuk="$(printf '%s' "$ad" | tr '[:upper:]' '[:lower:]')"
      sahip="DB_PAROLA_$ad" app="DB_PAROLA_${ad}_APP" sistem="DB_PAROLA_${ad}_SISTEM"
      printf '%s_DATABASE_OWNER_URL=postgres://%s:%s@postgres:5432/%s\n' "$ad" "$kucuk" "${!sahip}" "$kucuk"
      printf '%s_DATABASE_URL=postgres://%s_app:%s@postgres:5432/%s\n' "$ad" "$kucuk" "${!app}" "$kucuk"
      printf '%s_DATABASE_SISTEM_URL=postgres://%s_sistem:%s@postgres:5432/%s\n' "$ad" "$kucuk" "${!sistem}" "$kucuk"
    done
    cat <<SIR
API_BETTER_AUTH_SECRET=$BETTER_AUTH_SECRET
API_KAYNAK_PAROLA_ANAHTARI=$KAYNAK_PAROLA_ANAHTARI
API_SMTP_USER=
API_SMTP_PASS=
API_IYZICO_API_KEY=
API_IYZICO_SECRET_KEY=
API_REVENUECAT_WEBHOOK_SIRRI=
BILDIRIM_EXPO_ERISIM_BELIRTECI=
MEDYA_S3_ACCESS_KEY_ID=$S3_ANAHTAR
MEDYA_S3_SECRET_ACCESS_KEY=$S3_GIZLI
VERI_POSTGRES_PAROLA=$POSTGRES_PAROLA
VERI_S3_ANAHTAR=$S3_ANAHTAR
VERI_S3_GIZLI=$S3_GIZLI
VERI_DB_PAROLA_IZLEME=$DB_PAROLA_IZLEME
SIR
    for ad in API MOTIVASYON BILDIRIM MEDYA; do
      for rol in "" _APP _SISTEM; do
        d="DB_PAROLA_$ad$rol"
        printf 'VERI_%s=%s\n' "$d" "${!d}"
      done
    done
  } >"$dosya"
}

sunucu() { # sunucuda deploy kullanicisiyla komut
  docker exec -u deploy "$SUNUCU" "$@"
}

kamal() { # kamal <servis> <kamal argumanlari...>  (-d yerel otomatik eklenir)
  local servis="$1"
  shift
  # Is agaci (worktree) ise .git bir dosyadir ve ortak dizine mutlak yolla isaret eder: ayni yola salt okunur baglanir.
  local surum_ek=(-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e 'GIT_CONFIG_VALUE_0=*')
  if [ -f "$DEPO/.git" ]; then
    local ortak_dizin
    ortak_dizin="$(cd "$DEPO" && git rev-parse --path-format=absolute --git-common-dir)"
    surum_ek+=(-v "$ortak_dizin:$ortak_dizin:ro")
  fi
  docker run --rm -i --network "$AG" "${surum_ek[@]}" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$DEPO:/workdir" -w /workdir \
    -v "$DURUM/ssh:/root/.ssh:ro" \
    -e KOPRU_SERVIS="$servis" \
    -e STAGING_VM_IP=sunucu -e STAGING_ALAN_ADI=kopru.test -e STAGING_TLS=ozel -e STAGING_KAMAL_AG="$KAMAL_AG_ALT_AGI" \
    -e STAGING_SMTP_ADRESI=smtp.kopru.test -e STAGING_PLATFORM_IP=10.0.0.0/8 -e STAGING_OTEL_URL= -e STAGING_OZEL_IP=127.0.0.1 \
    -e KAYIT_DEFTERI_ADRESI="127.0.0.1:$KAYIT_PORT" -e KAYIT_DEFTERI_KULLANICI=prova \
    -e KOPRU_BUILD_ARCH="$(docker info --format '{{.Architecture}}' | sed 's/x86_64/amd64/;s/aarch64/arm64/')" \
    -e KOPRU_BUILD_DRIVER=docker \
    "$KAMAL_IMAJ" "$@" -d "$HEDEF"
}

curl_tls() { # curl_tls <alan> <yol> [curl argumanlari]  -> kamal-proxy'ye (TLS) istek
  local alan="$1" yol="$2"
  shift 2
  curl -sS --cacert "$DURUM/tls/sertifika.pem" --resolve "$alan:$HTTPS_PORT:127.0.0.1" "https://$alan:$HTTPS_PORT$yol" "$@"
}

temizle() {
  gunluk "prova kaynaklari kaldiriliyor"
  docker rm -f "$SUNUCU" "$KAYIT" >/dev/null 2>&1 || true
  docker volume rm -f kopru-prova-sunucu-docker kopru-prova-kayit >/dev/null 2>&1 || true
  docker network rm "$AG" >/dev/null 2>&1 || true
  docker rmi -f kopru-prova/sunucu >/dev/null 2>&1 || true
  rm -rf "$DURUM"
  local f
  for f in "$DEPO/.kamal/secrets.$HEDEF" "$DEPO/.kamal/secrets-common"; do
    if [ -f "$f" ] && grep -q "^$ISARET" "$f"; then rm -f "$f"; fi
  done
}

komut="${1:-}"
[ "$#" -gt 0 ] && shift
case "$komut" in
  hazirla) hazirla ;;
  kamal) kamal "$@" ;;
  sunucu) sunucu "$@" ;;
  curl) curl_tls "$@" ;;
  temizle) temizle ;;
  "") sed -n '2,15p' "${BASH_SOURCE[0]}" ;;
  *) echo "bilinmeyen komut: $komut" >&2; exit 2 ;;
esac
