-- GUIGGOL : migration 0026 : avis de suppression au partenaire (D-084). Quand l'un supprime ses messages,
-- l'autre est prévenu ; il répond « Ok » (l'avis disparaît) ou « Non » (l'avis disparaît, il peut envoyer une explication).
CREATE TABLE message_delete_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid        NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  actor_id        uuid        REFERENCES users (id) ON DELETE CASCADE,
  count           int         NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  acked_at        timestamptz,
  ok              boolean
);
CREATE INDEX message_delete_events_open ON message_delete_events (conversation_id) WHERE acked_at IS NULL;
