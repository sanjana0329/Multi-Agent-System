#!/usr/bin/env bash
# Deploy one stack to a git ref, rebuild, wait until it is healthy. Used by autodeploy.sh and by hand:
#
#   /srv/kyudo-staging/kyudo/infra/scripts/deploy.sh staging origin/dev
#   /srv/kyudo-prod/kyudo/infra/scripts/deploy.sh prod <commit-sha>
#
# Migrations run in the `migrate` service on every start. Exits non-zero if the stack is not
# healthy after 5 minutes and prints the last log lines.
set -euo pipefail

main() {
  local stack="${1:?Usage: deploy.sh staging|prod <git-ref>}" ref="${2:?Usage: deploy.sh staging|prod <git-ref>}"
  [[ "$stack" == "staging" || "$stack" == "prod" ]] || { echo "Stack must be staging or prod."; exit 1; }

  cd "/srv/kyudo-$stack"
  git fetch --quiet --prune origin
  git checkout --quiet --force --detach "$ref"
  # The containers run as their own users (not deploy), so the code must be readable for them.
  # Only .env stays private to deploy.
  find kyudo -path kyudo/.env -prune -o -exec chmod go+rX {} +
  cd kyudo
  [[ -f .env ]] || { echo "No .env in $PWD: run setup-checkouts.sh first."; exit 1; }

  local api_port web_port
  api_port="$(grep -E '^KYUDO_API_PORT=' .env | tail -1 | cut -d= -f2)"
  web_port="$(grep -E '^KYUDO_WEB_PORT=' .env | tail -1 | cut -d= -f2)"
  local compose=(docker compose --env-file .env -f infra/docker-compose.yml -f infra/compose.server.yml)

  # Stamped into the API image; /api/health reports it, and the CI deploy job waits for it.
  export KYUDO_COMMIT
  KYUDO_COMMIT="$(git rev-parse HEAD)"
  echo "Deploying $stack at $(git log -1 --format='%h %s')"
  if ! "${compose[@]}" up -d --build --remove-orphans; then
    echo "$stack did not start."
    "${compose[@]}" ps -a
    "${compose[@]}" logs --tail=40 fuseki migrate api web
    exit 1
  fi

  for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$api_port/api/health" \
      && curl -fsS -o /dev/null "http://127.0.0.1:$web_port/goal"; then
      docker image prune -f >/dev/null
      echo "$stack is healthy: API and web answer."
      return 0
    fi
    sleep 5
  done

  echo "$stack did not become healthy in 5 minutes."
  "${compose[@]}" ps
  "${compose[@]}" logs --tail=40 migrate api web
  exit 1
}

# Wrapped in main so a git checkout that rewrites this file cannot change it mid-run.
main "$@"
exit
