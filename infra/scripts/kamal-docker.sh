#!/usr/bin/env bash
# Kamal 2.12'yi resmi imajindan calistirir (Mac'e Ruby/gem kurmadan). Repo kokunden:
#   KOPRU_SERVIS=api infra/scripts/kamal-docker.sh config -d demo
#   KAMAL=infra/scripts/kamal-docker.sh infra/scripts/dagit.sh demo
#
# - SSH: makinenin ssh-agent'i (macOS Docker Desktop: /run/host-services/ssh-auth.sock) ve ~/.ssh/known_hosts
#   konteynere verilir; anahtar dosyasi verilmez. Once: ssh-add ~/.ssh/<anahtar> ve sunucuya bir kez ssh.
# - Ortam: KOPRU_*, DEMO_*, STAGING_*, PRODUCTION_*, KAYIT_DEFTERI_* degiskenleri aynen aktarilir.
# - Kayit defteri parolasi: KAMAL_REGISTRY_PASSWORD ortamdaysa o, degilse macOS anahtar zincirinden
#   (servis adi $KAYIT_DEFTERI_ANAHTAR_ZINCIRI, varsayilan kopru-kayit-defteri) okunur. Deger komut satirina yazilmaz
#   (docker run -e AD); .kamal/secrets-common icinde: KAMAL_REGISTRY_PASSWORD=$KAMAL_REGISTRY_PASSWORD
set -euo pipefail

KAMAL_IMAJ="${KAMAL_IMAJ:-ghcr.io/basecamp/kamal:v2.12.0}"
depo="$(git rev-parse --show-toplevel)"

if [ -z "${KAMAL_REGISTRY_PASSWORD:-}" ] && command -v security >/dev/null 2>&1; then
  KAMAL_REGISTRY_PASSWORD="$(security find-generic-password -s "${KAYIT_DEFTERI_ANAHTAR_ZINCIRI:-kopru-kayit-defteri}" -w 2>/dev/null || true)"
fi
export KAMAL_REGISTRY_PASSWORD

ek=(-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e 'GIT_CONFIG_VALUE_0=*' -e KAMAL_REGISTRY_PASSWORD)
# Is agaci (worktree) ise .git bir dosyadir: ortak git dizini ayni yola salt okunur baglanir.
if [ -f "$depo/.git" ]; then
  ortak="$(git -C "$depo" rev-parse --path-format=absolute --git-common-dir)"
  ek+=(-v "$ortak:$ortak:ro")
fi
while IFS='=' read -r ad _; do
  case "$ad" in KOPRU_* | DEMO_* | STAGING_* | PRODUCTION_* | KAYIT_DEFTERI_*) ek+=(-e "$ad") ;; esac
done < <(env)
if [ -n "${SSH_AUTH_SOCK:-}" ]; then
  if [ "$(uname)" = Darwin ]; then
    ek+=(-v /run/host-services/ssh-auth.sock:/run/host-services/ssh-auth.sock -e SSH_AUTH_SOCK=/run/host-services/ssh-auth.sock)
  else
    ek+=(-v "$SSH_AUTH_SOCK:/ssh-agent" -e SSH_AUTH_SOCK=/ssh-agent)
  fi
fi
[ -f "$HOME/.ssh/known_hosts" ] && ek+=(-v "$HOME/.ssh/known_hosts:/root/.ssh/known_hosts:ro")
tty=()
[ -t 0 ] && [ -t 1 ] && tty=(-t)

# Kamal 2.12 `deploy` imaji itmeden once yerel istemcide kayit defterine giris yapmaz; uzak derleyici (buildx) itme
# yetkisini istemcinin girisinden alir. Giris bu gecici konteynerin icinde yapilir (parola stdin'den), konteynerle silinir.
giris='if [ -n "${KAMAL_REGISTRY_PASSWORD:-}" ] && [ -n "${KAYIT_DEFTERI_ADRESI:-}" ] && [ -n "${KAYIT_DEFTERI_KULLANICI:-}" ]; then
  printf %s "$KAMAL_REGISTRY_PASSWORD" | docker login "$KAYIT_DEFTERI_ADRESI" -u "$KAYIT_DEFTERI_KULLANICI" --password-stdin >/dev/null || exit 1
fi
exec kamal "$@"'

exec docker run --rm -i ${tty[@]+"${tty[@]}"} \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$depo:/workdir" -w /workdir \
  "${ek[@]}" \
  --entrypoint sh "$KAMAL_IMAJ" -c "$giris" kamal "$@"
