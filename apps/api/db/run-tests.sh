#!/usr/bin/env bash
# Crée une base PostgreSQL jetable, applique les migrations, exécute les tests SQL.
# Usage : ./apps/api/db/run-tests.sh   (nécessite initdb/pg_ctl/psql de PostgreSQL 16+)
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-55432}"
AS=(); if [ "$(id -u)" = 0 ]; then AS=(runuser -u postgres --); chmod 755 "$TMP"; chown postgres "$TMP"; fi # PostgreSQL refuse de tourner en root (CI, conteneurs)
trap '${AS[@]+"${AS[@]}"} "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

"${AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U guiggol -A trust >/dev/null
"${AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null

PSQL=(psql -h "$TMP" -p "$PORT" -U guiggol -d postgres -v ON_ERROR_STOP=1 -q)

for f in "$DIR"/migrations/*.sql; do
  echo "Migration : $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

for f in "$DIR"/tests/*.test.sql; do
  echo "Tests : $(basename "$f")"
  "${PSQL[@]}" -f "$f" 2>&1 | sed -n 's/.*NOTICE:  //p; /ERROR/p'
  # psql renvoie un code non nul au premier échec grâce à ON_ERROR_STOP
  test "${PIPESTATUS[0]}" -eq 0
done
for f in "$DIR"/tests/*.sh; do
  echo "Tests : $(basename "$f")"
  PSQL_CONN="-h $TMP -p $PORT -U guiggol -d postgres" TMPDIR="$TMP" bash "$f"
done
echo "Tous les tests SQL sont passés."
