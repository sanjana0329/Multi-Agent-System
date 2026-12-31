#!/usr/bin/env bash
# Run once as `deploy` after bootstrap-server.sh: clone the repo twice (only the kyudo/ folder),
# staging from dev and prod from main, and create each stack's .env with fresh secrets.
#
#   KYUDO_DOMAIN=example.de bash setup-checkouts.sh
#
# Asks for a GitLab deploy token (Settings > Repository > Deploy tokens, scope read_repository).
# Before dev/main contain kyudo/, start both from a pushed branch, e.g.
#   STAGING_BRANCH=cto/p0-foundation PROD_BRANCH=cto/p0-foundation KYUDO_DOMAIN=example.de bash $0
set -euo pipefail

DOMAIN="${KYUDO_DOMAIN:?Set KYUDO_DOMAIN, e.g. KYUDO_DOMAIN=example.de bash $0}"
GITLAB_HOST="gitlab.hrz.tu-chemnitz.de"
REPO_URL="https://$GITLAB_HOST/vsr/edu/planspiel/ws2627/9bow-tech.git"

[[ "$(id -un)" == "deploy" ]] || { echo "Run this as the deploy user: sudo -iu deploy"; exit 1; }

if ! grep -q "@$GITLAB_HOST" ~/.git-credentials 2>/dev/null; then
  read -r -p "GitLab deploy token username: " token_user
  read -r -s -p "GitLab deploy token (hidden): " token
  echo
  # Private file for the token only; the checkout itself keeps the normal umask.
  (umask 077 && printf 'https://%s:%s@%s\n' "$token_user" "$token" "$GITLAB_HOST" > ~/.git-credentials)
  git config --global credential.helper store
fi

checkout() {
  local stack="$1" branch="$2" app_env="$3"
  local dir="/srv/kyudo-$stack"
  if [[ ! -d "$dir/.git" ]]; then
    git clone --quiet --filter=blob:none --sparse --branch "$branch" "$REPO_URL" "$dir"
    git -C "$dir" sparse-checkout set kyudo
  fi
  git -C "$dir" fetch --quiet --prune origin
  git -C "$dir" checkout --quiet --force --detach "origin/$branch"
  python3 "$dir/kyudo/infra/scripts/init_env.py" --server "$app_env" --domain "$DOMAIN"
  echo "$stack: $(git -C "$dir" log -1 --format='%h %s')"
}

checkout staging "${STAGING_BRANCH:-dev}" staging
checkout prod "${PROD_BRANCH:-main}" production

echo
echo "Next: add SAIA_API_KEY (and set LLM_MODE=auto) in each .env, then deploy:"
echo "  nano /srv/kyudo-staging/kyudo/.env"
echo "  /srv/kyudo-staging/kyudo/infra/scripts/deploy.sh staging origin/${STAGING_BRANCH:-dev}"
