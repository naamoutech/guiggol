-- Tests des invariants de la migration 0003. Exécution : voir apps/api/db/run-tests.sh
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

INSERT INTO users (id, display_name, birth_date, country) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Thierno', '1985-01-01', 'GN'),
  ('00000000-0000-0000-0000-0000000000a2', 'Modo',    '1990-01-01', 'GN'),
  ('00000000-0000-0000-0000-0000000000a3', 'Membre',  '1992-01-01', 'FR'),
  ('00000000-0000-0000-0000-0000000000a4', 'NonVerif','1992-01-01', 'FR');
INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'email', 'tontonreutcod@gmail.com', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'email', 'modo@example.com', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'email', 'membre@example.com', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'email', 'nonverif@example.com', NULL);

SELECT pg_temp.expect_fail($$INSERT INTO platform_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000000a2', 'moderator')$$,
  'le premier rôle doit être super administrateur');
SELECT pg_temp.expect_fail($$SELECT bootstrap_super_admin('nonverif@example.com')$$,
  'amorçage refusé pour un e-mail non vérifié');
SELECT pg_temp.expect_true((SELECT bootstrap_super_admin('TontonReutCod@Gmail.com') = '00000000-0000-0000-0000-0000000000a1'),
  'amorçage : tontonreutcod@gmail.com devient super administrateur');
SELECT pg_temp.expect_true((SELECT bootstrap_super_admin('tontonreutcod@gmail.com') = '00000000-0000-0000-0000-0000000000a1'),
  'amorçage relancé : sans effet, sans erreur');
SELECT pg_temp.expect_fail($$SELECT bootstrap_super_admin('membre@example.com')$$,
  'second amorçage refusé : il faut passer par un super administrateur');
SELECT pg_temp.expect_fail($$INSERT INTO platform_roles (user_id, role, granted_by) VALUES ('00000000-0000-0000-0000-0000000000a3', 'moderator', '00000000-0000-0000-0000-0000000000a2')$$,
  'un non-administrateur ne peut pas attribuer de rôle');
SELECT pg_temp.expect_ok($$INSERT INTO platform_roles (user_id, role, granted_by) VALUES ('00000000-0000-0000-0000-0000000000a2', 'moderator', '00000000-0000-0000-0000-0000000000a1')$$,
  'le super administrateur nomme un modérateur');
SELECT pg_temp.expect_fail($$INSERT INTO platform_roles (user_id, role, granted_by) VALUES ('00000000-0000-0000-0000-0000000000a4', 'support', '00000000-0000-0000-0000-0000000000a1')$$,
  'rôle refusé à un compte sans canal vérifié');
SELECT pg_temp.expect_fail($$UPDATE platform_roles SET revoked_at = now() WHERE user_id = '00000000-0000-0000-0000-0000000000a1' AND role = 'super_admin'$$,
  'impossible de retirer le dernier super administrateur');
SELECT pg_temp.expect_true((SELECT count(*) = 2 FROM audit_events WHERE action = 'admin.role_granted'),
  'chaque attribution de rôle est journalisée');

ROLLBACK;
