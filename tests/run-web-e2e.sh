#!/usr/bin/env bash
# Démarre une base PostgreSQL jetable, l'API NestJS et l'interface Next.js, puis lance tests/web.e2e.cjs.
# Prérequis : npm install dans apps/api et apps/web, puis « npx next build » dans apps/web.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
TMP="$(mktemp -d)"; PORT=55450
AS=(); if [ "$(id -u)" = 0 ]; then AS=(runuser -u postgres --); chmod 755 "$TMP"; chown postgres "$TMP"; fi
cleanup() { pkill -f "tsx src/nest/main.ts" 2>/dev/null || true; pkill -f "next start -p 3000" 2>/dev/null || true; pkill -f next-server 2>/dev/null || true; ${AS[@]+"${AS[@]}"} "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"${AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U guiggol -A trust >/dev/null
"${AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null
for f in "$ROOT"/apps/api/db/migrations/*.sql; do psql -h "$TMP" -p "$PORT" -U guiggol -d postgres -q -v ON_ERROR_STOP=1 -f "$f"; done

if curl -s -o /dev/null http://127.0.0.1:4000 || curl -s -o /dev/null http://127.0.0.1:3000; then echo "Ports 3000 ou 4000 déjà utilisés : arrêtez les serveurs en cours."; exit 1; fi
export API_LOG="$TMP/api.log"
(cd "$ROOT/apps/api" && DATABASE_URL="postgresql://guiggol@/postgres?host=$TMP&port=$PORT" APP_ORIGIN=http://localhost:3000 LOCAL_STORE_DIR="$TMP/media" CERTIFICATION_OPEN=1 PORT=4000 npx tsx src/nest/main.ts >"$API_LOG" 2>&1) & API_PID=$!
(cd "$ROOT/apps/web" && API_URL=http://127.0.0.1:4000 npx next start -p 3000 >"$TMP/web.log" 2>&1) & WEB_PID=$!
for i in $(seq 1 60); do curl -sf http://localhost:3000/api/health >/dev/null && break; sleep 1; done
curl -sf http://localhost:3000/api/health >/dev/null || { cat "$API_LOG" "$TMP/web.log"; exit 1; }
WEB_URL=http://localhost:3000 node "${E2E_SCRIPT:-$ROOT/tests/web.e2e.cjs}"
