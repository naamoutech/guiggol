-- Migration 0003 : rôles d'administration de la plateforme (décision D-036).
-- Le super administrateur gère la plateforme ; il NE PEUT PAS lire les messages ni les médias privés
-- (aucune exception dans la politique d'accès). Chaque attribution ou retrait est journalisé.
BEGIN;

CREATE TABLE platform_roles (
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role        text        NOT NULL CHECK (role IN ('super_admin', 'moderator', 'support')),
  granted_by  uuid        REFERENCES users (id) ON DELETE SET NULL,
  granted_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  PRIMARY KEY (user_id, role, granted_at)
);
CREATE UNIQUE INDEX platform_roles_one_active ON platform_roles (user_id, role) WHERE revoked_at IS NULL;

-- Seul un super administrateur actif peut attribuer un rôle, sauf pour le tout premier (amorçage).
CREATE FUNCTION enforce_role_granter() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE has_super boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM platform_roles WHERE role = 'super_admin' AND revoked_at IS NULL) INTO has_super;
  IF NOT has_super THEN
    IF NEW.role <> 'super_admin' THEN
      RAISE EXCEPTION 'the first role must be super_admin' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.granted_by IS NULL OR NOT EXISTS (
    SELECT 1 FROM platform_roles WHERE user_id = NEW.granted_by AND role = 'super_admin' AND revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'only an active super_admin can grant roles' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_channels WHERE user_id = NEW.user_id AND verified_at IS NOT NULL) THEN
    RAISE EXCEPTION 'admin must have a verified channel' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO audit_events (actor_id, action, resource_id, metadata)
    VALUES (NEW.granted_by, 'admin.role_granted', NEW.user_id, jsonb_build_object('role', NEW.role));
  RETURN NEW;
END;
$$;
CREATE TRIGGER platform_roles_granter BEFORE INSERT ON platform_roles
  FOR EACH ROW EXECUTE FUNCTION enforce_role_granter();

-- On ne retire jamais le dernier super administrateur (la plateforme resterait sans responsable).
CREATE FUNCTION keep_last_super_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'super_admin' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM platform_roles WHERE role = 'super_admin' AND revoked_at IS NULL AND user_id <> OLD.user_id
  ) THEN
    RAISE EXCEPTION 'cannot revoke the last super_admin' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO audit_events (actor_id, action, resource_id, metadata)
    VALUES (NULL, 'admin.role_revoked', OLD.user_id, jsonb_build_object('role', OLD.role));
  RETURN NEW;
END;
$$;
CREATE TRIGGER platform_roles_keep_last BEFORE UPDATE ON platform_roles
  FOR EACH ROW EXECUTE FUNCTION keep_last_super_admin();

-- Amorçage : désigne le premier super administrateur par son e-mail vérifié (variable SUPER_ADMIN_EMAILS au déploiement).
CREATE FUNCTION bootstrap_super_admin(admin_email text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid;
BEGIN
  SELECT user_id INTO uid FROM user_channels WHERE kind = 'email' AND value = lower(admin_email) AND verified_at IS NOT NULL;
  IF uid IS NULL THEN RAISE EXCEPTION 'no verified account for this e-mail'; END IF;
  IF EXISTS (SELECT 1 FROM platform_roles WHERE role = 'super_admin' AND revoked_at IS NULL) THEN
    IF EXISTS (SELECT 1 FROM platform_roles WHERE user_id = uid AND role = 'super_admin' AND revoked_at IS NULL) THEN RETURN uid; END IF;
    RAISE EXCEPTION 'a super_admin already exists: grant through the admin console';
  END IF;
  INSERT INTO platform_roles (user_id, role) VALUES (uid, 'super_admin');
  RETURN uid;
END;
$$;

COMMIT;
