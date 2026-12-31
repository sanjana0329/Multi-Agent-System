#!/usr/bin/env bash
# Pull-based deploy, run every minute by the kyudo-autodeploy systemd timer as the deploy user
# (installed by install-autodeploy.sh). The TU runners may not open SSH connections to the
# internet, so the server asks GitLab itself: a new commit on dev deploys staging, a new commit on
# main deploys prod. Every commit is tried once; a failed deploy waits for the next commit.
# Logs: journalctl -u kyudo-autodeploy
set -euo pipefail

STATE_DIR="${KYUDO_AUTODEPLOY_STATE:-$HOME/.kyudo-autodeploy}"
SRV="${KYUDO_SRV:-/srv}"

deploy_if_new() {
  local stack="$1" branch="$2"
  local dir="$SRV/kyudo-$stack"
  [[ -d "$dir/.git" ]] || return 0
  git -C "$dir" fetch --quiet --prune origin || { echo "$stack: git fetch failed, trying again next minute"; return 0; }
  local target
  target="$(git -C "$dir" rev-parse --verify --quiet "origin/$branch^{commit}")" || return 0
  # Branches without Kyudo yet (main before the first release) are skipped.
  git -C "$dir" cat-file -e "$target:kyudo/infra/scripts/deploy.sh" 2>/dev/null || return 0
  local last_file="$STATE_DIR/$stack.last"
  [[ "$(cat "$last_file" 2>/dev/null || true)" == "$target" ]] && return 0

  echo "$stack: new commit on $branch: $(git -C "$dir" log -1 --format='%h %s' "$target")"
  echo "$target" > "$last_file"
  # Check out first, so the deploy.sh of the new commit runs (not the one already on disk).
  git -C "$dir" checkout --quiet --force --detach "$target"
  if "$dir/kyudo/infra/scripts/deploy.sh" "$stack" "$target"; then
    echo "$stack: ${target:0:7} is live."
  else
    echo "$stack: deploy of ${target:0:7} failed. Fix it with a new commit, or run deploy.sh by hand."
  fi
}

main() {
  mkdir -p "$STATE_DIR"
  exec 9>"$STATE_DIR/lock"
  flock -n 9 || exit 0
  deploy_if_new staging "${STAGING_BRANCH:-dev}"
  deploy_if_new prod "${PROD_BRANCH:-main}"
}

main "$@"
