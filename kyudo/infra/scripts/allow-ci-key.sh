#!/usr/bin/env bash
# Run once as `deploy`: let GitLab CI log in with its own key, which can only start a deploy.
#
#   bash allow-ci-key.sh "ssh-ed25519 AAAA... kyudo-ci"
set -euo pipefail

[[ "$(id -un)" == "deploy" ]] || { echo "Run this as the deploy user: sudo -iu deploy"; exit 1; }
key="${1:?Pass the CI public key in quotes: \"ssh-ed25519 AAAA... kyudo-ci\"}"
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || { echo "Expected one ssh-ed25519 public key."; exit 1; }

install -d -m 700 ~/bin
install -m 755 "$(dirname "${BASH_SOURCE[0]}")/ci-deploy-gate.sh" ~/bin/kyudo-ci-gate
line="restrict,command=\"$HOME/bin/kyudo-ci-gate\" $key"
grep -qxF "$line" ~/.ssh/authorized_keys || echo "$line" >> ~/.ssh/authorized_keys
echo "CI key allowed. It can only run deploy.sh for staging or prod."
