-- Tests des invariants de la migration 0001. Exécution : voir apps/api/db/run-tests.sh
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

-- Jeu de données : A et B en couple C1 ; X tiers dans le couple C2 avec Y.
INSERT INTO users (id, display_name, birth_date, country) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'Awa',     '1995-01-01', 'GN'),
  ('00000000-0000-0000-0000-00000000000b', 'Moussa',  '1993-05-10', 'GN'),
  ('00000000-0000-0000-0000-00000000000c', 'Xavier',  '1990-02-02', 'FR'),
  ('00000000-0000-0000-0000-00000000000d', 'Yasmine', '1991-03-03', 'FR'),
  ('00000000-0000-0000-0000-00000000000e', 'Ève',     '1992-04-04', 'FR');
INSERT INTO couples (id) VALUES ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2');
INSERT INTO couple_memberships (couple_id, user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'creator'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000b', 'partner'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000c', 'creator'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000d', 'partner');

-- Âge (D-4)
SELECT pg_temp.expect_fail($$INSERT INTO users (display_name, birth_date, country) VALUES ('Mineur', (now()::date - INTERVAL '17 years')::date, 'GN')$$,
  'D-4 : inscription refusée à 17 ans');
SELECT pg_temp.expect_ok($$INSERT INTO users (display_name, birth_date, country) VALUES ('Majeur', ((now() AT TIME ZONE 'UTC')::date - INTERVAL '18 years')::date, 'GN')$$,
  'D-4 : inscription acceptée le jour des 18 ans');

-- Canaux
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-0000-0000-00000000000a', 'email', 'Awa@Example.com')$$,
  'e-mail refusé s''il n''est pas en minuscules');
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-0000-0000-00000000000a', 'phone', '622123456')$$,
  'téléphone refusé hors format E.164');
SELECT pg_temp.expect_ok($$INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ('00000000-0000-0000-0000-00000000000a', 'phone', '+224622123456', now())$$,
  'téléphone guinéen E.164 accepté');
SELECT pg_temp.expect_fail($$INSERT INTO user_channels (user_id, kind, value, verified_at) VALUES ('00000000-0000-0000-0000-00000000000b', 'phone', '+224622123456', now())$$,
  'un numéro vérifié ne peut appartenir qu''à un seul compte');
SELECT pg_temp.expect_ok($$INSERT INTO user_channels (user_id, kind, value) VALUES ('00000000-0000-0000-0000-00000000000b', 'phone', '+224622123456')$$,
  'le même numéro non vérifié peut être saisi ailleurs (pas d''énumération)');
SELECT pg_temp.expect_fail($$INSERT INTO password_credentials (user_id, password_hash) VALUES ('00000000-0000-0000-0000-00000000000a', 'motdepasse')$$,
  'mot de passe en clair refusé (Argon2id exigé)');

-- Codes de vérification
INSERT INTO user_channels (id, user_id, kind, value) VALUES ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000c', 'email', 'x@example.com');
SELECT pg_temp.expect_ok($$INSERT INTO verification_codes (channel_id, purpose, code_hash, expires_at) VALUES ('00000000-0000-0000-0000-0000000000f1', 'signup', 'h1', now() + INTERVAL '10 minutes')$$,
  'code de 10 minutes accepté');
SELECT pg_temp.expect_fail($$INSERT INTO verification_codes (channel_id, purpose, code_hash, expires_at) VALUES ('00000000-0000-0000-0000-0000000000f1', 'signup', 'h2', now() + INTERVAL '10 minutes')$$,
  'un seul code actif par canal et par usage');
SELECT pg_temp.expect_fail($$INSERT INTO verification_codes (channel_id, purpose, code_hash, expires_at, delivery) VALUES ('00000000-0000-0000-0000-0000000000f1', 'recovery', 'h4', now() + INTERVAL '10 minutes', 'sms')$$,
  'aucun code ne peut être envoyé par SMS');
SELECT pg_temp.expect_fail($$INSERT INTO verification_codes (channel_id, purpose, code_hash, expires_at) VALUES ('00000000-0000-0000-0000-0000000000f1', 'recovery', 'h3', now() + INTERVAL '2 hours')$$,
  'code de plus de 15 minutes refusé');
SELECT pg_temp.expect_fail($$UPDATE verification_codes SET attempts = 6 WHERE channel_id = '00000000-0000-0000-0000-0000000000f1'$$,
  'plus de 5 essais impossible');

-- Plafond des codes WhatsApp (10 USD = 10 000 000 micro-dollars)
INSERT INTO otp_message_spend_monthly (month) VALUES (date_trunc('month', now())::date);
SELECT pg_temp.expect_ok($$UPDATE otp_message_spend_monthly SET spent_micros = 9850000, sent_count = 65$$, 'dépense WhatsApp sous le plafond acceptée');
SELECT pg_temp.expect_fail($$UPDATE otp_message_spend_monthly SET spent_micros = 10150000, sent_count = 67$$, 'dépense WhatsApp au-delà de 10 USD refusée');

-- Sessions
SELECT pg_temp.expect_fail($$INSERT INTO device_sessions (user_id, token_hash, expires_at) VALUES ('00000000-0000-0000-0000-00000000000a', decode(repeat('ab', 32), 'hex'), now() + INTERVAL '120 days')$$,
  'session de plus de 90 jours refusée');

-- Couple : 2 membres max, un couple actif par personne
SELECT pg_temp.expect_fail($$INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000e', 'partner')$$,
  'troisième membre refusé dans un couple');
SELECT pg_temp.expect_fail($$INSERT INTO couple_memberships (couple_id, user_id, role) VALUES ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a', 'partner')$$,
  'une personne ne peut pas être dans deux couples actifs');
SELECT pg_temp.expect_fail($$INSERT INTO couple_invitations (couple_id, invited_by, token_hash, expires_at, accepted_by, accepted_at) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', decode(repeat('01', 32), 'hex'), now() + INTERVAL '1 day', '00000000-0000-0000-0000-00000000000a', now())$$,
  'on ne peut pas accepter sa propre invitation');

-- Confidentialité : médias privés par défaut, partage par le seul propriétaire
INSERT INTO privacy_resources (id, owner_user_id, kind) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a', 'media');
SELECT pg_temp.expect_true((SELECT visibility = 'personal' FROM resource_visibility WHERE resource_id = '00000000-0000-0000-0000-0000000000d1'),
  'un média est personnel par défaut');
SELECT pg_temp.expect_fail($$INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000b')$$,
  'le partenaire ne peut pas partager un média qui ne lui appartient pas');
SELECT pg_temp.expect_fail($$INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a')$$,
  'impossible de partager vers un autre couple');
SELECT pg_temp.expect_ok($$INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a')$$,
  'le propriétaire partage avec son couple');
SELECT pg_temp.expect_true((SELECT visibility = 'couple' FROM resource_visibility WHERE resource_id = '00000000-0000-0000-0000-0000000000d1'),
  'après partage, la visibilité est « couple »');
SELECT pg_temp.expect_fail($$INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a')$$,
  'pas de double partage actif');
UPDATE share_grants SET revoked_at = now(), revoked_by = '00000000-0000-0000-0000-00000000000a' WHERE resource_id = '00000000-0000-0000-0000-0000000000d1';
SELECT pg_temp.expect_true((SELECT visibility = 'personal' FROM resource_visibility WHERE resource_id = '00000000-0000-0000-0000-0000000000d1'),
  'après révocation, le média redevient personnel');

-- Quitter le couple révoque les partages
INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a');
UPDATE couple_memberships SET left_at = now() WHERE couple_id = '00000000-0000-0000-0000-0000000000c1' AND user_id = '00000000-0000-0000-0000-00000000000a';
SELECT pg_temp.expect_true((SELECT count(*) = 0 FROM share_grants WHERE resource_id = '00000000-0000-0000-0000-0000000000d1' AND revoked_at IS NULL),
  'quitter le couple révoque tous ses partages vers ce couple');
UPDATE couple_memberships SET left_at = NULL WHERE couple_id = '00000000-0000-0000-0000-0000000000c1' AND user_id = '00000000-0000-0000-0000-00000000000a';

-- Médias : pas de faux « sauvegardé »
SELECT pg_temp.expect_fail($$INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256, upload_state, backup_state) VALUES ('00000000-0000-0000-0000-0000000000d1', 'u/a/1', 'image/jpeg', 1000, decode(repeat('cd', 32), 'hex'), 'uploaded', 'saved')$$,
  'interdit d''afficher « sauvegardé » avant vérification serveur');
SELECT pg_temp.expect_ok($$INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256, upload_state, backup_state, verified_at) VALUES ('00000000-0000-0000-0000-0000000000d1', 'u/a/1', 'image/jpeg', 1000, decode(repeat('cd', 32), 'hex'), 'verified', 'saved', now())$$,
  '« sauvegardé » accepté après vérification');

-- Messagerie : idempotence et appartenance
INSERT INTO conversations (id, couple_id) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1');
SELECT pg_temp.expect_ok($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Je pense à toi')$$,
  'message accepté');
SELECT pg_temp.expect_fail($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Je pense à toi')$$,
  'renvoi du même message après coupure : aucun doublon');
DO $$
DECLARE n integer;
BEGIN
  INSERT INTO messages (conversation_id, sender_id, client_message_id, body)
  VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Je pense à toi')
  ON CONFLICT ON CONSTRAINT messages_idempotent DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.expect_true(n = 0, 'la reprise idempotente (ON CONFLICT DO NOTHING) ne crée rien');
END;
$$;
SELECT pg_temp.expect_fail($$INSERT INTO messages (conversation_id, sender_id, client_message_id, body) VALUES ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000c', '22222222-2222-2222-2222-222222222222', 'intrus')$$,
  'un tiers ne peut pas écrire dans la conversation d''un autre couple');
SELECT pg_temp.expect_fail($$INSERT INTO message_receipts (message_id, user_id, read_at) SELECT id, '00000000-0000-0000-0000-00000000000b', now() FROM messages LIMIT 1$$,
  '« lu » impossible sans « livré »');

-- Audit : jamais de gros contenu
SELECT pg_temp.expect_fail($$INSERT INTO audit_events (action, metadata) VALUES ('media.shared', jsonb_build_object('body', repeat('x', 2000)))$$,
  'le journal d''audit refuse les métadonnées volumineuses (contenu privé)');

ROLLBACK;
