#!/usr/bin/env bash
# One-time setup of the Kyudo server (Ubuntu 24.04, AWS EC2). Safe to run again.
#
#   sudo KYUDO_DOMAIN=example.de bash infra/scripts/bootstrap-server.sh
#
# What it does: system updates, automatic security updates, 2 GB swap, a `deploy` user
# (SSH keys only), SSH without passwords or root, firewall (22/80/443), fail2ban, Docker with
# log limits, Caddy for HTTPS, /srv folders and the nightly backup. It never touches app data.
set -euo pipefail

DOMAIN="${KYUDO_DOMAIN:?Set KYUDO_DOMAIN, e.g. sudo KYUDO_DOMAIN=example.de bash $0}"
LOGIN_USER="${SUDO_USER:-ubuntu}"
DEPLOY_USER="deploy"
INFRA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGING_PASSWORD=""

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

[[ $EUID -eq 0 ]] || { echo "Please run with sudo."; exit 1; }
# shellcheck disable=SC1091
. /etc/os-release
[[ "$ID" == "ubuntu" && "$VERSION_ID" == "24.04" ]] || { echo "Made for Ubuntu 24.04, found: $PRETTY_NAME"; exit 1; }
[[ -f "$INFRA_DIR/caddy/Caddyfile.server" ]] || { echo "Missing $INFRA_DIR/caddy/Caddyfile.server"; exit 1; }

step "System updates and base tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -yq upgrade
apt-get -yq install ca-certificates curl gnupg git openssl python3 ufw fail2ban python3-systemd \
  unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https

step "Automatic security updates (no automatic reboots)"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF

step "2 GB swap (two stacks share 4 GB RAM)"
if ! swapon --show=NAME --noheadings | grep -qx /swapfile; then
  [[ -f /swapfile ]] || fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=10' > /etc/sysctl.d/90-kyudo.conf
sysctl -q --system

step "User '$DEPLOY_USER' for deployments (SSH keys only, same keys as $LOGIN_USER)"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "Kyudo deploy" "$DEPLOY_USER"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
KEYS="/home/$DEPLOY_USER/.ssh/authorized_keys"
touch "$KEYS"
while IFS= read -r key; do
  [[ -z "$key" ]] || grep -qxF "$key" "$KEYS" || echo "$key" >> "$KEYS"
done < "/home/$LOGIN_USER/.ssh/authorized_keys"
chown "$DEPLOY_USER:$DEPLOY_USER" "$KEYS"
chmod 600 "$KEYS"

step "SSH: keys only, no root login"
cat > /etc/ssh/sshd_config.d/90-kyudo.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
X11Forwarding no
MaxAuthTries 3
EOF
sshd -t
systemctl restart ssh

step "Firewall: only SSH, HTTP and HTTPS"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable

step "fail2ban: block repeated SSH login failures for 1 hour"
cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
EOF
systemctl enable --now fail2ban >/dev/null
systemctl restart fail2ban

step "Docker Engine and Compose"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get -yq install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
cat > /etc/docker/daemon.json <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
EOF
systemctl restart docker
usermod -aG docker "$DEPLOY_USER"

step "Caddy: HTTPS for $DOMAIN and staging.$DOMAIN"
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
    | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get -yq install caddy
fi
if [[ ! -f /etc/caddy/kyudo.env ]]; then
  STAGING_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=')"
  HASH="$(caddy hash-password --plaintext "$STAGING_PASSWORD")"
  printf "KYUDO_DOMAIN=%s\nSTAGING_USER=kyudo\nSTAGING_PASSWORD_HASH='%s'\n" "$DOMAIN" "$HASH" > /etc/caddy/kyudo.env
fi
sed -i "s/^KYUDO_DOMAIN=.*/KYUDO_DOMAIN=$DOMAIN/" /etc/caddy/kyudo.env
chown root:caddy /etc/caddy/kyudo.env
chmod 640 /etc/caddy/kyudo.env
install -m 644 "$INFRA_DIR/caddy/Caddyfile.server" /etc/caddy/Caddyfile
install -d /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironmentFile=/etc/caddy/kyudo.env\n' > /etc/systemd/system/caddy.service.d/kyudo.conf
systemctl daemon-reload
(set -a; . /etc/caddy/kyudo.env; set +a; caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null)
systemctl enable caddy >/dev/null
systemctl restart caddy

step "Folders for both stacks and the backups"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /srv/kyudo-prod /srv/kyudo-staging /srv/backups

step "Nightly backup at 03:15 (keeps 7 days in /srv/backups)"
cat > /etc/cron.d/kyudo-backup <<EOF
15 3 * * * $DEPLOY_USER [ -x /srv/kyudo-prod/kyudo/infra/scripts/backup.sh ] && /srv/kyudo-prod/kyudo/infra/scripts/backup.sh >> /srv/backups/backup.log 2>&1
EOF
chmod 644 /etc/cron.d/kyudo-backup

step "Done"
echo "Server ready. Docker $(docker --version | cut -d' ' -f3 | tr -d ,), Caddy $(caddy version | cut -d' ' -f1)."
echo "Firewall:"; ufw status | sed 's/^/  /'
if [[ -n "$STAGING_PASSWORD" ]]; then
  echo
  echo "Staging login (shown once, save it in your password manager):"
  echo "  user: kyudo   password: $STAGING_PASSWORD"
fi
echo
echo "Next: log in as $DEPLOY_USER and run infra/scripts/setup-checkouts.sh"
