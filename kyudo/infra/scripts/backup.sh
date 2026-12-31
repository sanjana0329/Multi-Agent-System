#!/usr/bin/env bash
# Nightly backup (cron, as deploy): for each stack a Postgres dump and the knowledge graph
# as N-Quads, gzipped into /srv/backups/<stack>/. Keeps 7 days.
#
# Restore Postgres: gunzip -c <file> | docker compose ... exec -T postgres psql -U kyudo -d kyudo
# Restore the graph: POST the N-Quads to http://fuseki:3030/kyudo/data (admin login).
set -euo pipefail

KEEP_DAYS=7
DAY="$(date -u +%F)"

dump_graph() {
  python - <<'PY'
import base64, os, sys, urllib.request

url = f"{os.environ.get('FUSEKI_URL', 'http://fuseki:3030')}/{os.environ.get('FUSEKI_DATASET', 'kyudo')}/data"
request = urllib.request.Request(url, headers={"Accept": "application/n-quads"})
login = base64.b64encode(f"admin:{os.environ['FUSEKI_ADMIN_PASSWORD']}".encode()).decode()
request.add_header("Authorization", f"Basic {login}")
with urllib.request.urlopen(request, timeout=300) as response:
    sys.stdout.buffer.write(response.read())
PY
}

for stack in prod staging; do
  dir="/srv/kyudo-$stack/kyudo"
  [[ -f "$dir/.env" ]] || continue
  out="/srv/backups/$stack"
  install -d -m 700 "$out"
  cd "$dir"
  compose=(docker compose --env-file .env -f infra/docker-compose.yml -f infra/compose.server.yml)

  "${compose[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' \
    | gzip > "$out/$DAY-postgres.sql.gz.part"
  mv "$out/$DAY-postgres.sql.gz.part" "$out/$DAY-postgres.sql.gz"

  "${compose[@]}" exec -T api bash -c "$(declare -f dump_graph); dump_graph" \
    | gzip > "$out/$DAY-graph.nq.gz.part"
  mv "$out/$DAY-graph.nq.gz.part" "$out/$DAY-graph.nq.gz"

  find "$out" -type f -mtime +"$KEEP_DAYS" -delete
  echo "$(date -u +%FT%TZ) $stack backup ok ($(du -sh "$out" | cut -f1) kept)"
done
