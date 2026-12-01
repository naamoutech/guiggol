-- GUIGGOL : migration 0011 : messages vocaux (D-047). Le fichier audio est dans le stockage privé ;
-- le message n'est visible du partenaire qu'une fois le fichier vérifié (taille et empreinte SHA-256).
ALTER TABLE messages ADD COLUMN kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'voice'));
ALTER TABLE messages DROP CONSTRAINT messages_has_content;
ALTER TABLE messages ADD CONSTRAINT messages_has_content CHECK (deleted_at IS NOT NULL OR body IS NOT NULL OR attachment_id IS NOT NULL OR kind = 'voice');

CREATE TABLE message_voice (
  message_id   uuid PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
  storage_key  text        NOT NULL UNIQUE,
  mime         text        NOT NULL CHECK (mime IN ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac')),
  size_bytes   integer     NOT NULL CHECK (size_bytes BETWEEN 1 AND 3000000),
  duration_ms  integer     NOT NULL CHECK (duration_ms BETWEEN 300 AND 180000),
  sha256       bytea       NOT NULL CHECK (octet_length(sha256) = 32),
  ready_at     timestamptz,
  purged_at    timestamptz
);
