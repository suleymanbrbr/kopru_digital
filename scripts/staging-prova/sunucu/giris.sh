#!/bin/bash
# Sunucu konteyneri girisi: yetkili anahtar, kayit defteri iletici, Docker daemon, sshd.
set -euo pipefail

install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
install -m 600 -o deploy -g deploy /anahtar/yetkili_anahtarlar /home/deploy/.ssh/authorized_keys

# Kamal imaj adini "localhost:15000/kopru/<servis>" olarak kullanir; sunucuda localhost:15000 yerel kayit defterine
# (prova aginda "kopru-prova-registry:5000") yonlendirilir. Boylece hem Mac'teki Docker hem sunucudaki Docker ayni
# adla (localhost = varsayilan olarak "guvensiz/http" kabul edilir) itip ceker.
socat TCP-LISTEN:15000,fork,reuseaddr "TCP:${KAYIT_DEFTERI:-kopru-prova-registry:5000}" &

dockerd --host=unix:///var/run/docker.sock --log-level=warn >/var/log/dockerd.log 2>&1 &
for _ in $(seq 1 60); do
  docker info >/dev/null 2>&1 && break
  sleep 1
done
docker info >/dev/null 2>&1 || { echo "dockerd acilmadi" >&2; cat /var/log/dockerd.log >&2; exit 1; }

exec /usr/sbin/sshd -D -e
