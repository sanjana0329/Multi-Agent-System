#!/usr/bin/env bash
# Turn on the pull-based deploy (see autodeploy.sh). Run once on the server as ubuntu:
#
#   sudo bash /srv/kyudo-staging/kyudo/infra/scripts/install-autodeploy.sh
#
# Run it again after autodeploy.sh changes. Off again: sudo systemctl disable --now kyudo-autodeploy.timer
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo."; exit 1; }
DEPLOY_USER="${DEPLOY_USER:-deploy}"
here="$(cd "$(dirname "$0")" && pwd)"

install -m 755 "$here/autodeploy.sh" /usr/local/bin/kyudo-autodeploy

cat > /etc/systemd/system/kyudo-autodeploy.service <<UNIT
[Unit]
Description=Kyudo: deploy new commits on dev (staging) and main (prod)
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
User=$DEPLOY_USER
ExecStart=/usr/local/bin/kyudo-autodeploy
TimeoutStartSec=30min
UNIT

cat > /etc/systemd/system/kyudo-autodeploy.timer <<UNIT
[Unit]
Description=Kyudo: ask GitLab for new commits every minute

[Timer]
OnBootSec=2min
OnUnitInactiveSec=1min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now kyudo-autodeploy.timer
echo "Auto-deploy is on: dev -> staging, main -> prod, checked every minute."
echo "Watch it: journalctl -u kyudo-autodeploy -f"
