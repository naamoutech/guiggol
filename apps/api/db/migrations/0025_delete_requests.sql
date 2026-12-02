-- GUIGGOL : migration 0025 : suppression de messages par période ou sélection, y compris ceux du partenaire
-- avec son accord (D-082). Ses propres messages partent tout de suite ; ceux du partenaire après son « Accepter ».
CREATE TABLE message_delete_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid        NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  requester_id    uuid        REFERENCES users (id) ON DELETE CASCADE,
  target_id       uuid        REFERENCES users (id) ON DELETE CASCADE,
  scope           text        NOT NULL CHECK (scope IN ('day', 'week', 'all', 'ids')),
  since           timestamptz,
  until           timestamptz NOT NULL,
  message_ids     uuid[],
  count           int         NOT NULL,
  status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  decided_at      timestamptz
);
CREATE INDEX message_delete_requests_pending ON message_delete_requests (conversation_id) WHERE status = 'pending';
