-- Tests de la migration 0007 (connexions Facebook, Google, Apple).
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
  ('00000000-0000-4000-8000-0000000070a1', 'Oa', '1990-01-01', 'GN'), ('00000000-0000-4000-8000-0000000070a2', 'Ob', '1990-01-01', 'FR');
SELECT pg_temp.expect_ok($$INSERT INTO oauth_identities VALUES ('00000000-0000-4000-8000-0000000070a1', 'google', 'g-1')$$, 'compte Google lié');
SELECT pg_temp.expect_fail($$INSERT INTO oauth_identities VALUES ('00000000-0000-4000-8000-0000000070a2', 'google', 'g-1')$$, 'un compte Google ne se lie qu''à une seule personne');
SELECT pg_temp.expect_fail($$INSERT INTO oauth_identities VALUES ('00000000-0000-4000-8000-0000000070a1', 'google', 'g-2')$$, 'un seul compte Google par personne');
SELECT pg_temp.expect_fail($$INSERT INTO oauth_identities VALUES ('00000000-0000-4000-8000-0000000070a1', 'twitter', 'x')$$, 'fournisseur inconnu refusé');
SELECT pg_temp.expect_ok($$INSERT INTO oauth_identities VALUES ('00000000-0000-4000-8000-0000000070a1', 'apple', '001234.abcd')$$, 'Google + Apple pour la même personne');
ROLLBACK;
