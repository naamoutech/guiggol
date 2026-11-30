-- Tests des invariants de la migration 0002. Exécution : voir apps/api/db/run-tests.sh
-- Chaque test affiche PASS ; le premier échec arrête le script (ON_ERROR_STOP) et le code de sortie est non nul.

BEGIN;

CREATE FUNCTION pg_temp.expect_fail(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'PASS  %', label;
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL  % (aucune erreur levée)', label;
END;
$$;

CREATE FUNCTION pg_temp.expect_ok(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE NOTICE 'PASS  %', label;
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'FAIL  % : %', label, SQLERRM;
END;
$$;

CREATE FUNCTION pg_temp.expect_true(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL  %', label;
  END IF;
  RAISE NOTICE 'PASS  %', label;
END;
$$;

-- Empreintes de test (32 octets)
CREATE FUNCTION pg_temp.fp(t text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256(convert_to(t, 'UTF8')) $$;

-- A et B : couple récent (dans le délai). « Ancien » : inscrit il y a 11 jours, jamais certifié. Fanta : autre personne.
INSERT INTO users (id, display_name, birth_date, country) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'Awa',    '1995-01-01', 'GN'),
  ('00000000-0000-0000-0000-00000000000b', 'Moussa', '1993-05-10', 'GN'),
  ('00000000-0000-0000-0000-00000000000f', 'Fanta',  '1996-06-06', 'GN');
INSERT INTO users (id, display_name, birth_date, country, created_at) VALUES
  ('00000000-0000-0000-0000-0000000000a0', 'Ancien', '1990-01-01', 'GN', now() - INTERVAL '11 days');
INSERT INTO couples (id) VALUES ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c3');

SELECT pg_temp.expect_true((SELECT verification_due_at = created_at + INTERVAL '10 days' FROM users WHERE id = '00000000-0000-0000-0000-00000000000a'),
  'D-033 : délai de certification fixé à 10 jours après l''inscription');
SELECT pg_temp.expect_ok($$INSERT INTO users (display_name, birth_date, country, locale) VALUES ('Lin', '1994-02-02', 'CN', 'zh')$$,
  'langue chinoise acceptée pour un compte');

SELECT pg_temp.expect_ok($$INSERT INTO couple_memberships (couple_id, user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'creator'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000b', 'partner')$$,
  'dans le délai : couple possible avant la certification');

-- Certification : photo de la pièce seule (D-034)
SELECT pg_temp.expect_fail($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'provider', 'national_id', 'GN', pg_temp.fp('GN|ID|123'), pg_temp.fp('awa|1995-01-01|GN'), 'didit', 's1', 'verified')$$,
  'décision refusée tant que la photo de la pièce n''est pas supprimée');
SELECT pg_temp.expect_fail($$INSERT INTO identity_verifications (user_id, method, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'provider', 'provider', 'national_id', 'GN', pg_temp.fp('GN|ID|123'), pg_temp.fp('awa|1995-01-01|GN'), 'didit', 's1', 'verified', now())$$,
  'aucune méthode avec selfie n''est acceptée');
SELECT pg_temp.expect_ok($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'provider', 'national_id', 'GN', pg_temp.fp('GN|ID|123'), pg_temp.fp('awa|1995-01-01|GN'), 'didit', 's1', 'verified', now())$$,
  'certification par la photo de la pièce, lue automatiquement, photo supprimée');
SELECT pg_temp.expect_ok($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000b', 'team', 'passport', 'GN', pg_temp.fp('GN|PP|777'), pg_temp.fp('moussa|1993-05-10|GN'), 'equipe', 'm1', 'verified', now())$$,
  'pièce vérifiée par l''équipe, photo supprimée');

-- Tricherie : second compte
SELECT pg_temp.expect_fail($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000f', 'provider', 'national_id', 'GN', pg_temp.fp('GN|ID|123'), pg_temp.fp('fanta|1996-06-06|GN'), 'didit', 's2', 'verified', now())$$,
  'la même pièce ne peut pas certifier un second compte');
SELECT pg_temp.expect_fail($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000f', 'provider', 'passport', 'GN', pg_temp.fp('GN|PP|999'), pg_temp.fp('awa|1995-01-01|GN'), 'didit', 's3', 'verified', now())$$,
  'la même personne avec une autre pièce (passeport) est refusée');
SELECT pg_temp.expect_fail($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'provider', 'passport', 'GN', pg_temp.fp('GN|PP|555'), pg_temp.fp('awa|1995-01-01|GN'), 'didit', 's4', 'verified', now())$$,
  'un compte n''a qu''une certification valide à la fois');
SELECT pg_temp.expect_ok($$INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-00000000000f', 'team', 'national_id', 'GN', pg_temp.fp('GN|ID|123'), pg_temp.fp('fanta|1996-06-06|GN'), 'equipe', 'r1', 'rejected', now())$$,
  'une tentative refusée reste enregistrée pour l''examen');

-- Délai dépassé sans certification
SELECT pg_temp.expect_fail($$INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a0', 'creator')$$,
  'après 10 jours sans certification : impossible de rejoindre un couple');
SELECT pg_temp.expect_ok($$INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-00000000000f', 'creator')$$,
  'dans le délai : un nouveau compte peut créer un couple');

-- Messages : certifié oui ; non certifié hors délai non
INSERT INTO conversations (id, couple_id) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1');
SELECT pg_temp.expect_ok($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Bonjour')$$,
  'compte certifié : envoi de message accepté');
-- B perd sa certification (révoquée) et son délai est dépassé
UPDATE identity_verifications SET status = 'revoked' WHERE user_id = '00000000-0000-0000-0000-00000000000b';
UPDATE users SET created_at = now() - INTERVAL '30 days', verification_due_at = now() - INTERVAL '20 days' WHERE id = '00000000-0000-0000-0000-00000000000b';
SELECT pg_temp.expect_fail($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222', 'Salut')$$,
  'non certifié après le délai : envoi de message refusé');
SELECT pg_temp.expect_true((SELECT count(*) = 1 FROM messages), 'les anciens messages restent lisibles (rien n''est supprimé)');

ROLLBACK;
