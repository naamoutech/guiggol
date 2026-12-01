-- GUIGGOL : migration 0013 : Cercle conseil (docs/cercle-conseil.md, D-051).
-- Échanges entre couples entiers, jamais en tête-à-tête ; les deux partenaires acceptent ;
-- les partenaires lisent tout ; un thème par échange ; signalement, blocage, exclusion.

CREATE TABLE cercle_consents (
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (couple_id, user_id)
);

CREATE TABLE cercle_profiles (
  couple_id  uuid PRIMARY KEY REFERENCES couples (id) ON DELETE CASCADE,
  stage      text        NOT NULL CHECK (stage IN ('fiances', 'maries', 'avec_enfants', 'ensemble')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cercle_requests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  author_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
  theme      text        NOT NULL CHECK (theme IN ('communication', 'argent', 'belle_famille', 'enfants', 'distance', 'projets', 'libre')),
  intro      text        NOT NULL CHECK (char_length(intro) BETWEEN 1 AND 280),
  locale     text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz
);
CREATE INDEX cercle_requests_open ON cercle_requests (locale, created_at DESC) WHERE closed_at IS NULL;

CREATE TABLE cercle_proposals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid        NOT NULL REFERENCES cercle_requests (id) ON DELETE CASCADE,
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  author_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
  status     text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CONSTRAINT cercle_proposals_once UNIQUE (request_id, couple_id)
);

CREATE TABLE cercle_groups (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  theme      text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz
);

CREATE TABLE cercle_group_couples (
  group_id  uuid        NOT NULL REFERENCES cercle_groups (id) ON DELETE CASCADE,
  couple_id uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at   timestamptz,
  PRIMARY KEY (group_id, couple_id)
);
CREATE INDEX cercle_group_couples_couple ON cercle_group_couples (couple_id) WHERE left_at IS NULL;

CREATE TABLE cercle_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq        bigserial   NOT NULL,
  group_id   uuid        NOT NULL REFERENCES cercle_groups (id) ON DELETE CASCADE,
  sender_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  client_id  uuid        NOT NULL,
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  flagged    boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cercle_messages_idempotent UNIQUE (sender_id, client_id)
);
CREATE INDEX cercle_messages_group ON cercle_messages (group_id, seq);

-- Garde-fou en base : on n'écrit que dans un échange ouvert dont son couple fait encore partie.
CREATE FUNCTION enforce_cercle_sender() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM couple_memberships m WHERE m.couple_id = NEW.couple_id AND m.user_id = NEW.sender_id AND m.left_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM cercle_group_couples g JOIN cercle_groups gr ON gr.id = g.group_id
                    WHERE g.group_id = NEW.group_id AND g.couple_id = NEW.couple_id AND g.left_at IS NULL AND gr.closed_at IS NULL)
     OR EXISTS (SELECT 1 FROM cercle_bans b WHERE b.user_id = NEW.sender_id) THEN
    RAISE EXCEPTION 'sender may not write in this exchange' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cercle_messages_sender BEFORE INSERT ON cercle_messages FOR EACH ROW EXECUTE FUNCTION enforce_cercle_sender();

CREATE TABLE cercle_reports (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id         uuid        NOT NULL REFERENCES cercle_messages (id) ON DELETE CASCADE,
  reporter_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reporter_couple_id uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  reported_user_id   uuid        REFERENCES users (id) ON DELETE CASCADE,
  reason             text        NOT NULL CHECK (reason IN ('seduction', 'insult', 'spam', 'danger', 'other')),
  excerpt            text        NOT NULL,
  status             text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cercle_reports_once UNIQUE (reporter_couple_id, message_id)
);

CREATE TABLE cercle_blocks (
  couple_id         uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  blocked_couple_id uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (couple_id, blocked_couple_id),
  CHECK (couple_id <> blocked_couple_id)
);
