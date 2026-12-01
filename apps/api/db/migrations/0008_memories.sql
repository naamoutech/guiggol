-- Phase 2, lot 2a : souvenirs (texte + photo), stockage privé, quota, séparation et suppression de compte.
-- Les règles fortes restent dans la base : portée calculée (resource_visibility), partage par le seul
-- propriétaire (0001), « sauvegardé » interdit sans vérification d'intégrité (0001).
BEGIN;

-- Contenu d'un souvenir. Le titre et la note sont privés comme le reste : seul le propriétaire, ou le
-- partenaire si le souvenir est partagé, peut les lire (politique d'accès, côté serveur).
ALTER TABLE privacy_resources
  ADD COLUMN title    text NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  ADD COLUMN note     text CHECK (char_length(note) <= 2000),
  ADD COLUMN taken_on date;

-- Médias : photos seulement dans ce lot (D-039). Taille plafonnée, suivi de la purge de l'objet.
ALTER TABLE media_assets
  ADD CONSTRAINT media_assets_photo_only CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD CONSTRAINT media_assets_photo_size CHECK (size_bytes <= 15 * 1024 * 1024),
  ADD COLUMN purged_at timestamptz;

-- Un média dont la ressource est supprimée doit être en cours d'effacement, jamais « sauvegardé ».
CREATE FUNCTION media_follow_resource_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE media_assets SET backup_state = 'deleting' WHERE resource_id = NEW.id AND purged_at IS NULL;
    UPDATE share_grants SET revoked_at = NEW.deleted_at, revoked_by = NEW.owner_user_id
     WHERE resource_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER privacy_resources_delete_cascade AFTER UPDATE OF deleted_at ON privacy_resources
  FOR EACH ROW EXECUTE FUNCTION media_follow_resource_delete();

-- Une ressource supprimée ne revient jamais (pas de « restauration » silencieuse).
CREATE FUNCTION privacy_resources_no_undelete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'resource % cannot be restored', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER privacy_resources_no_undelete BEFORE UPDATE OF deleted_at ON privacy_resources
  FOR EACH ROW EXECUTE FUNCTION privacy_resources_no_undelete();

-- Espace utilisé par compte (photos non supprimées), pour le quota.
CREATE VIEW user_storage_usage AS
SELECT r.owner_user_id AS user_id, COALESCE(sum(m.size_bytes), 0)::bigint AS bytes
  FROM privacy_resources r JOIN media_assets m ON m.resource_id = r.id
 WHERE r.deleted_at IS NULL
 GROUP BY r.owner_user_id;

COMMIT;
