-- Tests de la migration 0006 (B-11 : changement de canal). Exécution : voir apps/api/db/run-tests.sh
BEGIN;
CREATE FUNCTION pg_temp.expect_fail(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS  %', label; RETURN; END;
  RAISE EXCEPTION 'FAIL  % (aucune erreur levée)', label;
END; $$;
CREATE FUNCTION pg_temp.expect_ok(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN EXECUTE stmt; RAISE NOTICE 'PASS  %', label;
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'FAIL  % : %', label, SQLERRM; END; $$;

INSERT INTO users (id, display_name, birth_date, country) VALUES
  ('00000000-0000-4000-8000-0000000060a1', 'Six', '1990-01-01', 'GN'),
  ('00000000-0000-4000-8000-0000000060a2', 'Sept', '1990-01-01', 'FR');
INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ('00000000-0000-4000-8000-0000000060a1', 'email', 'six.ancien@example.com', now());

SELECT pg_temp.expect_ok($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-4000-8000-0000000060a1', 'email', 'six.nouveau@example.com')$$,
  'un e-mail vérifié + un e-mail en attente pour le même compte');
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-4000-8000-0000000060a1', 'email', 'six.autre@example.com')$$,
  'jamais deux e-mails en attente pour le même compte');
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ('00000000-0000-4000-8000-0000000060a1', 'email', 'six.trois@example.com', now())$$,
  'jamais deux e-mails vérifiés pour le même compte');
SELECT pg_temp.expect_ok($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-4000-8000-0000000060a2', 'email', 'six.nouveau@example.com')$$,
  'la même adresse peut être en attente chez deux comptes');
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ('00000000-0000-4000-8000-0000000060a2', 'email', 'six.ancien@example.com', now())$$,
  'une adresse vérifiée appartient à un seul compte');
ROLLBACK;
