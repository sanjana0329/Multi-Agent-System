#!/usr/bin/env bash
# Forced command for GitLab CI's deploy key (installed by allow-ci-key.sh as ~/bin/kyudo-ci-gate).
# The CI key can only run: "staging <40-char commit sha>" or "prod <40-char commit sha>".
set -euo pipefail

read -r stack ref extra <<< "${SSH_ORIGINAL_COMMAND:-}"
if [[ -n "${extra:-}" || ! "${stack:-}" =~ ^(staging|prod)$ || ! "${ref:-}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Refused: the CI key may only run 'staging <commit-sha>' or 'prod <commit-sha>'." >&2
  exit 1
fi
exec "/srv/kyudo-$stack/kyudo/infra/scripts/deploy.sh" "$stack" "$ref"
