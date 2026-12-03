#!/usr/bin/env bash
# Base PostgreSQL jetable + migrations, puis tests de bout en bout du serveur HTTP sur la vraie base.
# Usage : ./apps/api/db/run-api-tests.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
TMP="$(mktemp -d)"; PORT="${PGPORT_TEST:-55433}"
trap '${AS[@]+"${AS[@]}"} "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
AS=(); if [ "$(id -u)" = 0 ]; then AS=(runuser -u postgres --); chmod 755 "$TMP"; chown postgres "$TMP"; fi
"${AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U guiggol -A trust >/dev/null
"${AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
for f in "$DIR"/migrations/*.sql; do psql -h "$TMP" -p "$PORT" -U guiggol -d postgres -v ON_ERROR_STOP=1 -q -f "$f"; done
cd "$DIR/.."
export PG_TEST_URL="postgresql://guiggol@/postgres?host=$TMP&port=$PORT"
TSX="$(command -v tsx || echo npx tsx)"
reset() { psql -h "$TMP" -p "$PORT" -U guiggol -d postgres -q -c "TRUNCATE users, couples, otp_message_spend_monthly, rate_limit_counters, audit_events, sync_events, billing_events CASCADE"; }
echo "== API NestJS ==";    API_IMPL=nest $TSX --test test/pg-http.test.ts test/pg-memories.test.ts
reset; API_IMPL=nest $TSX --test test/pg-billing.test.ts
reset
echo "== API node:http =="; API_IMPL=http $TSX --test test/pg-http.test.ts test/pg-memories.test.ts
reset; API_IMPL=http $TSX --test test/pg-billing.test.ts
