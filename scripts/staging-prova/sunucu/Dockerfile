# Staging provasi icin "sunucu" rolundeki Linux ortami: Ubuntu LTS + sshd + Docker Engine (docker-in-docker).
# Kamal buraya gercek bir VM'e baglandigi gibi ssh ile baglanir (kullanici: deploy, docker grubunda).
# Yalniz yerel prova icindir (scripts/staging-prova/prova.sh); uretim sunucusu bu imajdan olusturulmaz.
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssh-server docker.io iptables sudo socat curl ca-certificates \
       iproute2 procps \
    && update-alternatives --set iptables /usr/sbin/iptables-legacy \
    && update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -s /bin/bash -G docker deploy \
    && usermod -p '*' deploy \
    && mkdir -p /run/sshd /home/deploy/.ssh \
    && printf 'PasswordAuthentication no\nPermitRootLogin no\nKbdInteractiveAuthentication no\nAllowUsers deploy\n' \
       > /etc/ssh/sshd_config.d/10-kopru.conf
COPY --chmod=755 giris.sh /giris.sh
ENTRYPOINT ["/giris.sh"]
