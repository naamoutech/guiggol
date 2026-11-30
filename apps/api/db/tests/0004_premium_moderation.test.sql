-- Tests des invariants de la migration 0004 (abonnement, essai, signalements, suspension). Exécution : voir apps/api/db/run-tests.sh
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

CREATE FUNCTION pg_temp.fp(t text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256(convert_to(t, 'UTF8')) $$;

INSERT INTO users (id, display_name, birth_date, country, status) VALUES
  ('00000000-0000-0000-0000-0000000004a1', 'Awa',     '1995-01-01', 'GN', 'active'),
  ('00000000-0000-0000-0000-0000000004a2', 'Moussa',  '1993-05-10', 'GN', 'active'),
  ('00000000-0000-0000-0000-0000000004a3', 'Nouveau', '1995-01-01', 'GN', 'active'),
  ('00000000-0000-0000-0000-0000000004a4', 'Fanta',   '1996-06-06', 'GN', 'active'),
  ('00000000-0000-0000-0000-0000000004a5', 'Tiers',   '1990-01-01', 'FR', 'active');
INSERT INTO couples (id) VALUES ('00000000-0000-0000-0000-0000000004c1'), ('00000000-0000-0000-0000-0000000004c2');
INSERT INTO couple_memberships (couple_id, user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a1', 'creator'),
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a2', 'partner');
-- Awa est certifiée : son empreinte de personne sert à repérer un nouveau compte.
INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  VALUES ('00000000-0000-0000-0000-0000000004a1', 'provider', 'national_id', 'GN', pg_temp.fp('GN|ID|404'), pg_temp.fp('awa4|1995-01-01|GN'), 'didit', 'x4', 'verified', now());

SELECT pg_temp.expect_fail($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref) VALUES ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a5', 'google_play', 'g-0')$$,
  'seul un membre du couple peut payer l''abonnement');
SELECT pg_temp.expect_fail($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref, trial_ends_at) VALUES ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a1', 'google_play', 'g-x', now() + interval '30 days')$$,
  'essai limité à 14 jours');
SELECT pg_temp.expect_ok($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref, trial_ends_at) VALUES ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a1', 'google_play', 'g-1', now() + interval '14 days')$$,
  'essai de 14 jours, un abonnement pour le couple');
SELECT pg_temp.expect_true((SELECT count(*) = 2 FROM trial_usages), 'l''essai est compté pour les deux partenaires');
SELECT pg_temp.expect_fail($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref) VALUES ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a2', 'app_store', 'a-1')$$,
  'un seul abonnement en cours par couple');

-- Awa crée un second compte, certifié avec une autre pièce mais même personne : pas de nouvel essai.
UPDATE subscriptions SET ended_at = now() WHERE store_ref = 'g-1';
UPDATE couple_memberships SET left_at = now() WHERE couple_id = '00000000-0000-0000-0000-0000000004c1';
INSERT INTO identity_verifications (user_id, checked_by, document_type, document_country, document_fingerprint, person_fingerprint, provider, provider_ref, status, image_deleted_at)
  SELECT '00000000-0000-0000-0000-0000000004a3', 'team', 'passport', 'GN', pg_temp.fp('GN|PP|405'), pg_temp.fp('awa4|1995-01-01|GN'), 'equipe', 'x5', 'revoked', now();
UPDATE identity_verifications SET status = 'revoked' WHERE user_id = '00000000-0000-0000-0000-0000000004a1';
UPDATE identity_verifications SET status = 'verified' WHERE user_id = '00000000-0000-0000-0000-0000000004a3';
INSERT INTO couple_memberships (couple_id, user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004a3', 'creator'),
  ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004a4', 'partner');
SELECT pg_temp.expect_fail($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref, trial_ends_at) VALUES ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004a4', 'google_play', 'g-2', now() + interval '14 days')$$,
  'même personne avec un nouveau compte : pas de second essai');
SELECT pg_temp.expect_ok($$INSERT INTO subscriptions (couple_id, payer_id, store, store_ref) VALUES ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004a4', 'google_play', 'g-3')$$,
  'sans essai, l''abonnement payant reste possible');

-- Signalements
INSERT INTO conversations (id, couple_id) VALUES ('00000000-0000-0000-0000-0000000004d2', '00000000-0000-0000-0000-0000000004c2');
INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body) VALUES
  ('00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004d2', '00000000-0000-0000-0000-0000000004a4', '41111111-1111-1111-1111-111111111111', 'Message signalé');
SELECT pg_temp.expect_fail($$INSERT INTO message_reports (reporter_id, message_id, reported_user_id, reason, excerpt) VALUES ('00000000-0000-0000-0000-0000000004a5', '00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004a4', 'insult', 'x')$$,
  'une personne qui ne voit pas le message ne peut pas le signaler');
SELECT pg_temp.expect_fail($$INSERT INTO message_reports (reporter_id, message_id, reported_user_id, reason, excerpt) VALUES ('00000000-0000-0000-0000-0000000004a4', '00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004a4', 'insult', 'x')$$,
  'on ne signale pas son propre message');
SELECT pg_temp.expect_fail($$INSERT INTO message_reports (reporter_id, message_id, reported_user_id, reason, excerpt) VALUES ('00000000-0000-0000-0000-0000000004a3', '00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004a4', 'insult', repeat('x', 501))$$,
  'extrait limité à 500 caractères');
SELECT pg_temp.expect_ok($$INSERT INTO message_reports (reporter_id, message_id, reported_user_id, reason, excerpt) VALUES ('00000000-0000-0000-0000-0000000004a3', '00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004a5', 'danger', 'Message signalé')$$,
  'signalement par le partenaire qui voit le message');
SELECT pg_temp.expect_true((SELECT reported_user_id = '00000000-0000-0000-0000-0000000004a4' FROM message_reports), 'la personne signalée est toujours l''auteur réel du message');
SELECT pg_temp.expect_fail($$UPDATE message_reports SET status = 'upheld', decided_at = now(), decided_by = '00000000-0000-0000-0000-0000000004a4'$$,
  'la personne signalée ne peut pas juger son propre signalement');

-- Suspension
UPDATE users SET status = 'suspended' WHERE id = '00000000-0000-0000-0000-0000000004a4';
SELECT pg_temp.expect_fail($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000004d2', '00000000-0000-0000-0000-0000000004a4', '42222222-2222-2222-2222-222222222222', 'Encore')$$,
  'compte suspendu : plus aucun message');

ROLLBACK;
