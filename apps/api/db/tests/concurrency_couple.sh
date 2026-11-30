#!/usr/bin/env bash
# Test de concurrence : deux personnes acceptent en même temps une place restante dans un couple.
# Attendu : une seule réussit, le couple garde au plus 2 membres actifs.
# Appelé par run-tests.sh avec PSQL_CONN="-h <socket> -p <port> -U guiggol -d postgres".
set -euo pipefail
read -r -a CONN <<< "$PSQL_CONN"
q() { psql "${CONN[@]}" -v ON_ERROR_STOP=1 -qtA -c "$1"; }

q "INSERT INTO users (id, display_name, birth_date, country) VALUES
     ('10000000-0000-0000-0000-000000000001','Creator','1990-01-01','GN'),
     ('10000000-0000-0000-0000-000000000002','Candidat1','1990-01-01','GN'),
     ('10000000-0000-0000-0000-000000000003','Candidat2','1990-01-01','FR');
   INSERT INTO couples (id) VALUES ('10000000-0000-0000-0000-0000000000c9');
   INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('10000000-0000-0000-0000-0000000000c9','10000000-0000-0000-0000-000000000001','creator');"

join() {
  psql "${CONN[@]}" -qtA -c "BEGIN;
    INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('10000000-0000-0000-0000-0000000000c9','$1','partner');
    SELECT pg_sleep(0.5);
    COMMIT;" >/dev/null 2>&1 && echo ok || echo refused
}

join 10000000-0000-0000-0000-000000000002 > "$TMPDIR/j1" &
join 10000000-0000-0000-0000-000000000003 > "$TMPDIR/j2" &
wait

active=$(q "SELECT count(*) FROM couple_memberships WHERE couple_id='10000000-0000-0000-0000-0000000000c9' AND left_at IS NULL")
oks=$(cat "$TMPDIR/j1" "$TMPDIR/j2" | grep -c '^ok$' || true)

q "DELETE FROM couple_memberships WHERE couple_id='10000000-0000-0000-0000-0000000000c9';
   DELETE FROM couples WHERE id='10000000-0000-0000-0000-0000000000c9';
   DELETE FROM users WHERE id::text LIKE '10000000-%';"

if [[ "$active" == "2" && "$oks" == "1" ]]; then
  echo "PASS  acceptations simultanées : une seule réussit, 2 membres actifs"
else
  echo "FAIL  acceptations simultanées : $oks réussite(s), $active membre(s) actif(s)"; exit 1
fi
