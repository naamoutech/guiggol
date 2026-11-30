#!/usr/bin/env bash
# Intégration : les empreintes calculées par le serveur (apps/api/src/core/identity-fingerprint.ts)
# respectent la base : 32 octets, et la même pièce saisie autrement est refusée pour un second compte.
set -euo pipefail
read -r -a CONN <<< "$PSQL_CONN"
q() { psql "${CONN[@]}" -v ON_ERROR_STOP=1 -qtA -c "$1"; }
DIR="$(cd "$(dirname "$0")/../.." && pwd)"
fp() { (cd "$DIR" && tsx -e "import {documentFingerprint as d, personFingerprint as p} from './src/core/identity-fingerprint.ts'; const s='t'.repeat(40); console.log($1.toString('hex'))"); }
D1=$(fp "d(s,'GN','national_id','GN 123-456')"); D2=$(fp "d(s,'gn','national_id','gn123456')")
P1=$(fp "p(s,'Awa Camara','1995-01-01','GN')"); P2=$(fp "p(s,'Fanta Sylla','1996-06-06','GN')")
q "INSERT INTO users (id, display_name, birth_date, country) VALUES
   ('20000000-0000-0000-0000-000000000001','Awa','1995-01-01','GN'),('20000000-0000-0000-0000-000000000002','Fanta','1996-06-06','GN');"
q "INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
   VALUES ('20000000-0000-0000-0000-000000000001','provider','national_id','GN',decode('$D1','hex'),decode('$P1','hex'),'didit','a1','verified',now());"
echo "PASS  empreinte serveur acceptée par la base (32 octets)"
if psql "${CONN[@]}" -qtA -c "INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
   VALUES ('20000000-0000-0000-0000-000000000002','provider','national_id','GN',decode('$D2','hex'),decode('$P2','hex'),'didit','a2','verified',now());" >/dev/null 2>&1; then
  echo "FAIL  la même pièce écrite autrement a certifié un second compte"; exit 1
fi
echo "PASS  même pièce écrite autrement (« GN 123-456 » / « gn123456 ») : second compte refusé"
