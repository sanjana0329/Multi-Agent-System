#!/bin/sh
# Start Fuseki with Kyudo's dataset only. The password comes from FUSEKI_ADMIN_PASSWORD.
set -eu
if [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo "FUSEKI_ADMIN_PASSWORD is empty: refusing to start an open knowledge graph." >&2
  exit 1
fi
rm -f /fuseki-base/configuration/*.ttl          # drop the image's demo dataset /ds
printf 'admin: %s\n' "$ADMIN_PASSWORD" > /fuseki-base/passwd
chmod 600 /fuseki-base/passwd
cd /jena-fuseki
exec java -Xmx${FUSEKI_HEAP:-1g} -cp "*:/javalibs/*" org.apache.jena.fuseki.main.cmds.FusekiServerCmd --config=/fuseki-base/kyudo.ttl
