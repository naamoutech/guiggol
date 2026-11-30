-- GUIGGOL : migration 0001 : socle P0 (identité, sessions, couple, confidentialité, médias, messagerie, synchro, audit)
-- Écrit en SQL d'abord ; Prisma lira ce schéma par introspection (`prisma db pull`) dès que les paquets seront installables.
-- Règle : les invariants de sécurité vivent dans la base (contraintes, déclencheurs), pas seulement dans le code applicatif.

BEGIN;

-- ---------------------------------------------------------------------------
-- Identité
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name  text        NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  birth_date    date        NOT NULL,
  country       char(2)     NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  locale        text        NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en')),
  time_zone     text        NOT NULL DEFAULT 'UTC',
  status        text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended', 'deleted')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  -- Décision D-4 : 18 ans et plus, vérifié à la date de création du compte (UTC).
  CONSTRAINT users_adult CHECK (birth_date <= (((created_at AT TIME ZONE 'UTC')::date) - INTERVAL '18 years')::date),
  CONSTRAINT users_deleted_consistent CHECK ((status = 'deleted') = (deleted_at IS NOT NULL))
);

-- Un compte possède au plus un e-mail et un téléphone ; unicité globale seulement pour les valeurs vérifiées.
CREATE TABLE user_channels (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         text        NOT NULL CHECK (kind IN ('email', 'phone')),
  value        text        NOT NULL,
  verified_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_channels_email_lowercase CHECK (kind <> 'email' OR (value = lower(value) AND value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  CONSTRAINT user_channels_phone_e164 CHECK (kind <> 'phone' OR value ~ '^\+[1-9][0-9]{6,14}$'),
  CONSTRAINT user_channels_one_per_kind UNIQUE (user_id, kind)
);
CREATE UNIQUE INDEX user_channels_verified_value_unique ON user_channels (kind, value) WHERE verified_at IS NOT NULL;

CREATE TABLE password_credentials (
  user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  password_hash  text        NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Codes à usage unique : stockés hachés, 5 essais au plus, un seul code actif par canal et par usage.
CREATE TABLE verification_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id   uuid        NOT NULL REFERENCES user_channels (id) ON DELETE CASCADE,
  purpose      text        NOT NULL CHECK (purpose IN ('verify', 'recover', 'change_channel', 'delete_account')),
  delivery     text        NOT NULL DEFAULT 'email' CHECK (delivery IN ('email', 'whatsapp')),
  code_hash    text        NOT NULL,
  attempts     smallint    NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verification_codes_short_lived CHECK (expires_at > created_at AND expires_at <= created_at + INTERVAL '15 minutes')
);
CREATE UNIQUE INDEX verification_codes_one_active ON verification_codes (channel_id, purpose) WHERE consumed_at IS NULL;

-- Compteur mensuel des codes envoyés par WhatsApp (pas de SMS au MVP), plafond de dépense 10 USD/mois au départ.
CREATE TABLE otp_message_spend_monthly (
  month        date        PRIMARY KEY CHECK (month = date_trunc('month', month)::date),
  sent_count   integer     NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  spent_micros bigint      NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
  cap_micros   bigint      NOT NULL DEFAULT 10000000 CHECK (cap_micros >= 0),
  CONSTRAINT otp_message_spend_within_cap CHECK (spent_micros <= cap_micros)
);

-- ---------------------------------------------------------------------------
-- Sessions (cookie opaque ; seul le hachage du jeton est stocké)
-- ---------------------------------------------------------------------------

CREATE TABLE device_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash    bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  device_label  text        CHECK (char_length(device_label) <= 120),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  CONSTRAINT device_sessions_expiry CHECK (expires_at > created_at AND expires_at <= created_at + INTERVAL '90 days')
);
CREATE INDEX device_sessions_user_active ON device_sessions (user_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Couple
-- ---------------------------------------------------------------------------

CREATE TABLE couples (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text        CHECK (char_length(name) <= 60),
  important_date  date,
  status          text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'dissolved')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  dissolved_at    timestamptz,
  CONSTRAINT couples_dissolved_consistent CHECK ((status = 'dissolved') = (dissolved_at IS NOT NULL))
);

CREATE TABLE couple_memberships (
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role       text        NOT NULL CHECK (role IN ('creator', 'partner')),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  left_at    timestamptz,
  PRIMARY KEY (couple_id, user_id),
  CONSTRAINT couple_memberships_dates CHECK (left_at IS NULL OR left_at >= joined_at)
);
-- Un utilisateur appartient à un seul couple actif.
CREATE UNIQUE INDEX couple_memberships_one_active_per_user ON couple_memberships (user_id) WHERE left_at IS NULL;

-- Deux membres actifs au maximum, y compris en cas d'acceptations simultanées (verrou sur la ligne du couple).
CREATE FUNCTION enforce_couple_max_two() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  active_count integer;
  couple_status text;
BEGIN
  IF NEW.left_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT status INTO couple_status FROM couples WHERE id = NEW.couple_id FOR UPDATE;
  IF couple_status <> 'active' THEN
    RAISE EXCEPTION 'couple % is not active', NEW.couple_id USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO active_count
    FROM couple_memberships
   WHERE couple_id = NEW.couple_id AND left_at IS NULL AND user_id <> NEW.user_id;
  IF active_count >= 2 THEN
    RAISE EXCEPTION 'couple % already has two active members', NEW.couple_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER couple_memberships_max_two
  BEFORE INSERT OR UPDATE OF left_at, couple_id ON couple_memberships
  FOR EACH ROW EXECUTE FUNCTION enforce_couple_max_two();

CREATE TABLE couple_invitations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id    uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  invited_by   uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash   bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  expires_at   timestamptz NOT NULL,
  accepted_by  uuid        REFERENCES users (id) ON DELETE SET NULL,
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT couple_invitations_expiry CHECK (expires_at > created_at AND expires_at <= created_at + INTERVAL '7 days'),
  CONSTRAINT couple_invitations_accept_pair CHECK ((accepted_by IS NULL) = (accepted_at IS NULL)),
  CONSTRAINT couple_invitations_not_self CHECK (accepted_by IS NULL OR accepted_by <> invited_by)
);
CREATE UNIQUE INDEX couple_invitations_one_open ON couple_invitations (couple_id) WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Confidentialité : privé par défaut ; le partage n'existe que par un ShareGrant actif.
-- ---------------------------------------------------------------------------

CREATE TABLE privacy_resources (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id  uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind           text        NOT NULL CHECK (kind IN ('media', 'album', 'memory')),
  version        integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);
CREATE INDEX privacy_resources_owner ON privacy_resources (owner_user_id) WHERE deleted_at IS NULL;

CREATE TABLE share_grants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid        NOT NULL REFERENCES privacy_resources (id) ON DELETE CASCADE,
  couple_id   uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  granted_by  uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  granted_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  revoked_by  uuid        REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT share_grants_revoke_pair CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE UNIQUE INDEX share_grants_one_active ON share_grants (resource_id, couple_id) WHERE revoked_at IS NULL;

-- Seul le propriétaire peut partager, uniquement vers son couple actif, jamais une ressource supprimée.
CREATE FUNCTION enforce_share_grant_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  res_owner uuid;
  res_deleted timestamptz;
BEGIN
  SELECT owner_user_id, deleted_at INTO res_owner, res_deleted FROM privacy_resources WHERE id = NEW.resource_id;
  IF res_deleted IS NOT NULL THEN
    RAISE EXCEPTION 'resource % is deleted', NEW.resource_id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.granted_by <> res_owner THEN
    RAISE EXCEPTION 'only the owner can share resource %', NEW.resource_id USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM couple_memberships m JOIN couples c ON c.id = m.couple_id
     WHERE m.couple_id = NEW.couple_id AND m.user_id = res_owner AND m.left_at IS NULL AND c.status = 'active'
  ) THEN
    RAISE EXCEPTION 'owner is not an active member of couple %', NEW.couple_id USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER share_grants_owner_only BEFORE INSERT ON share_grants
  FOR EACH ROW EXECUTE FUNCTION enforce_share_grant_owner();

-- Quitter un couple révoque tous les partages de ce membre vers ce couple.
CREATE FUNCTION revoke_shares_on_leave() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.left_at IS NULL AND NEW.left_at IS NOT NULL THEN
    UPDATE share_grants g
       SET revoked_at = NEW.left_at, revoked_by = NEW.user_id
      FROM privacy_resources r
     WHERE g.resource_id = r.id AND r.owner_user_id = NEW.user_id
       AND g.couple_id = NEW.couple_id AND g.revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER couple_memberships_revoke_on_leave AFTER UPDATE OF left_at ON couple_memberships
  FOR EACH ROW EXECUTE FUNCTION revoke_shares_on_leave();

-- Visibilité calculée, jamais stockée en double.
CREATE VIEW resource_visibility AS
SELECT r.id AS resource_id,
       r.owner_user_id,
       CASE WHEN EXISTS (SELECT 1 FROM share_grants g WHERE g.resource_id = r.id AND g.revoked_at IS NULL)
            THEN 'couple' ELSE 'personal' END AS visibility
  FROM privacy_resources r
 WHERE r.deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- Médias : « sauvegardé » interdit tant que le serveur n'a pas vérifié l'intégrité.
-- ---------------------------------------------------------------------------

CREATE TABLE media_assets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id   uuid        NOT NULL UNIQUE REFERENCES privacy_resources (id) ON DELETE CASCADE,
  storage_key   text        NOT NULL UNIQUE,
  mime_type     text        NOT NULL CHECK (mime_type ~ '^(image|video)/[a-z0-9.+-]+$'),
  size_bytes    bigint      NOT NULL CHECK (size_bytes > 0),
  sha256        bytea       NOT NULL CHECK (octet_length(sha256) = 32),
  upload_state  text        NOT NULL DEFAULT 'pending' CHECK (upload_state IN ('pending', 'uploaded', 'verified', 'failed')),
  backup_state  text        NOT NULL DEFAULT 'uploading' CHECK (backup_state IN ('uploading', 'saved', 'failed', 'deleting')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  verified_at   timestamptz,
  CONSTRAINT media_assets_no_fake_saved CHECK (backup_state <> 'saved' OR (upload_state = 'verified' AND verified_at IS NOT NULL))
);

-- ---------------------------------------------------------------------------
-- Messagerie : idempotence par (conversation, expéditeur, client_message_id).
-- ---------------------------------------------------------------------------

CREATE TABLE conversations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id   uuid        NOT NULL UNIQUE REFERENCES couples (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE messages (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  conversation_id    uuid        NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id          uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_message_id  uuid        NOT NULL,
  body               text        CHECK (char_length(body) BETWEEN 1 AND 10000),
  attachment_id      uuid        REFERENCES media_assets (id) ON DELETE SET NULL,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CONSTRAINT messages_idempotent UNIQUE (conversation_id, sender_id, client_message_id),
  CONSTRAINT messages_has_content CHECK (deleted_at IS NOT NULL OR body IS NOT NULL OR attachment_id IS NOT NULL)
);
CREATE INDEX messages_conversation_seq ON messages (conversation_id, seq);

-- L'expéditeur doit être membre actif du couple de la conversation.
CREATE FUNCTION enforce_message_sender_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM conversations cv
      JOIN couple_memberships m ON m.couple_id = cv.couple_id
     WHERE cv.id = NEW.conversation_id AND m.user_id = NEW.sender_id AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'sender % is not an active member of this conversation', NEW.sender_id USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER messages_sender_member BEFORE INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION enforce_message_sender_member();

CREATE TABLE message_receipts (
  message_id    uuid        NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  user_id       uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delivered_at  timestamptz,
  read_at       timestamptz,
  PRIMARY KEY (message_id, user_id),
  CONSTRAINT message_receipts_read_after_delivery CHECK (read_at IS NULL OR (delivered_at IS NOT NULL AND read_at >= delivered_at))
);

-- ---------------------------------------------------------------------------
-- Synchronisation par curseur, notifications, audit
-- ---------------------------------------------------------------------------

CREATE TABLE sync_events (
  seq          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope_type   text        NOT NULL CHECK (scope_type IN ('user', 'couple')),
  scope_id     uuid        NOT NULL,
  event_type   text        NOT NULL CHECK (event_type ~ '^[a-z]+(\.[a-z_]+)+$'),
  resource_id  uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_events_scope_seq ON sync_events (scope_type, scope_id, seq);

CREATE TABLE push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id  uuid        REFERENCES device_sessions (id) ON DELETE CASCADE,
  endpoint    text        NOT NULL UNIQUE CHECK (endpoint ~ '^https://'),
  p256dh      text        NOT NULL,
  auth        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);

CREATE TABLE notification_preferences (
  user_id                uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  messages               boolean NOT NULL DEFAULT true,
  events                 boolean NOT NULL DEFAULT true,
  reminders              boolean NOT NULL DEFAULT true,
  product_news           boolean NOT NULL DEFAULT false,
  lockscreen_preview     boolean NOT NULL DEFAULT false,
  quiet_start            time,
  quiet_end              time,
  CONSTRAINT notification_preferences_quiet_pair CHECK ((quiet_start IS NULL) = (quiet_end IS NULL))
);

-- Journal d'audit : métadonnées minimales, jamais de contenu privé (taille plafonnée).
CREATE TABLE audit_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id     uuid,
  action       text        NOT NULL CHECK (action ~ '^[a-z]+(\.[a-z_]+)+$'),
  resource_id  uuid,
  metadata     jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(metadata::text) <= 1024),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_actor ON audit_events (actor_id, created_at);

COMMIT;
