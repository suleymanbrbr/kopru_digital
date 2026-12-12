#!/bin/bash
# Staging PostgreSQL accessory'si ilk acilista (bos veri dizini) calisir: docker-entrypoint-initdb.d.
# Roller ve veritabanlari GELISTIRME betiginden (infra/docker/postgres/init/01-roles-and-databases.sql) gelir:
# tek kaynak. Tek fark: o betikteki gelistirme parolalari (parola = rol adi) yerine sirdan gelen parolalar
# konur. Her "create role <ad> login ... password '...'" satiri icin DB_PAROLA_<AD> ortam degiskeni zorunludur
# (accessory ortamina .kamal/secrets.staging'deki VERI_DB_PAROLA_<AD> sirlarindan gelir).
# Bu dosya `source` edilebilir de calistirilabilir de olmalidir (dosya modu Kamal'a baglidir): exit kullanilmaz.
(
  set -euo pipefail
  kaynak=/seed/roller.sql
  [ -f "$kaynak" ] || { echo "roller: $kaynak yok" >&2; exit 1; }
  while IFS= read -r satir; do
    if [[ "$satir" =~ ^create\ role\ ([a-z_]+)\ .*password\ \'[^\']*\' ]]; then
      rol="${BASH_REMATCH[1]}"
      degisken="DB_PAROLA_${rol^^}"
      parola="${!degisken:-}"
      [ -n "$parola" ] || { echo "roller: $degisken tanimli degil" >&2; exit 1; }
      case "$parola" in *\'* | *\\* | *\&*) echo "roller: $degisken kesme/ters bolu/& iceremez" >&2; exit 1 ;; esac
      satir="$(printf '%s' "$satir" | sed -E "s/password '[^']*'/password '${parola}'/")"
    fi
    printf '%s\n' "$satir"
  done <"$kaynak" | psql -v ON_ERROR_STOP=1 -U postgres -X -q
  echo "roller: roller ve veritabanlari olusturuldu"
)
