-- Tests de la migration 0008 (souvenirs, photos, suppression).
BEGIN;
CREATE FUNCTION pg_temp.expect_fail(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS  %', label; RETURN; END;
  RAISE EXCEPTION 'FAIL  % (aucune erreur levée)', label;
END; $$;
CREATE FUNCTION pg_temp.expect_ok(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN EXECUTE stmt; RAISE NOTICE 'PASS  %', label;
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'FAIL  % : %', label, SQLERRM; END; $$;
CREATE FUNCTION pg_temp.expect_eq(got text, want text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL  % : % au lieu de %', label, got, want; END IF; RAISE NOTICE 'PASS  %', label; END; $$;

INSERT INTO users (id, display_name, birth_date, country) VALUES
  ('00000000-0000-4000-8000-0000000080a1', 'Ma', '1990-01-01', 'GN'), ('00000000-0000-4000-8000-0000000080a2', 'Mb', '1990-01-01', 'FR');
INSERT INTO couples (id) VALUES ('00000000-0000-4000-8000-0000000080c1');
INSERT INTO couple_memberships (couple_id, user_id, role) VALUES
  ('00000000-0000-4000-8000-0000000080c1', '00000000-0000-4000-8000-0000000080a1', 'creator'),
  ('00000000-0000-4000-8000-0000000080c1', '00000000-0000-4000-8000-0000000080a2', 'partner');
INSERT INTO privacy_resources (id, owner_user_id, kind, title, note) VALUES
  ('00000000-0000-4000-8000-0000000080b1', '00000000-0000-4000-8000-0000000080a1', 'memory', 'Plage de Roum', 'Notre premier voyage');

SELECT pg_temp.expect_fail($$INSERT INTO privacy_resources (owner_user_id, kind, title) VALUES ('00000000-0000-4000-8000-0000000080a1', 'memory', repeat('x', 201))$$, 'titre limité à 200 caractères');
SELECT pg_temp.expect_fail($$INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256) VALUES ('00000000-0000-4000-8000-0000000080b1', 'k1', 'video/mp4', 10, decode(repeat('ab', 32), 'hex'))$$, 'vidéo refusée dans ce lot (photos seulement)');
SELECT pg_temp.expect_fail($$INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256) VALUES ('00000000-0000-4000-8000-0000000080b1', 'k1', 'image/jpeg', 16 * 1024 * 1024, decode(repeat('ab', 32), 'hex'))$$, 'photo de plus de 15 Mo refusée');
SELECT pg_temp.expect_ok($$INSERT INTO media_assets (resource_id, storage_key, mime_type, size_bytes, sha256) VALUES ('00000000-0000-4000-8000-0000000080b1', 'k1', 'image/jpeg', 2048, decode(repeat('ab', 32), 'hex'))$$, 'photo JPEG acceptée');
SELECT pg_temp.expect_fail($$UPDATE media_assets SET backup_state = 'saved' WHERE storage_key = 'k1'$$, '« sauvegardé » refusé avant vérification');
SELECT pg_temp.expect_eq((SELECT bytes::text FROM user_storage_usage WHERE user_id = '00000000-0000-4000-8000-0000000080a1'), '2048', 'quota : espace utilisé compté');

INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-4000-8000-0000000080b1', '00000000-0000-4000-8000-0000000080c1', '00000000-0000-4000-8000-0000000080a1');
SELECT pg_temp.expect_eq((SELECT visibility FROM resource_visibility WHERE resource_id = '00000000-0000-4000-8000-0000000080b1'), 'couple', 'partagé visible comme « couple »');

UPDATE privacy_resources SET deleted_at = now() WHERE id = '00000000-0000-4000-8000-0000000080b1';
SELECT pg_temp.expect_eq((SELECT count(*)::text FROM share_grants WHERE resource_id = '00000000-0000-4000-8000-0000000080b1' AND revoked_at IS NULL), '0', 'suppression : partages révoqués');
SELECT pg_temp.expect_eq((SELECT backup_state FROM media_assets WHERE storage_key = 'k1'), 'deleting', 'suppression : photo en cours d''effacement');
SELECT pg_temp.expect_eq((SELECT count(*)::text FROM user_storage_usage WHERE user_id = '00000000-0000-4000-8000-0000000080a1'), '0', 'suppression : quota libéré');
SELECT pg_temp.expect_fail($$UPDATE privacy_resources SET deleted_at = NULL WHERE id = '00000000-0000-4000-8000-0000000080b1'$$, 'une ressource supprimée ne revient pas');
SELECT pg_temp.expect_fail($$INSERT INTO share_grants (resource_id, couple_id, granted_by) VALUES ('00000000-0000-4000-8000-0000000080b1', '00000000-0000-4000-8000-0000000080c1', '00000000-0000-4000-8000-0000000080a1')$$, 'ressource supprimée : partage impossible');
ROLLBACK;
