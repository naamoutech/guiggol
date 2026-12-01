-- GUIGGOL : migration 0020 : cartes souvenir (D-061). Pas de photo : un modèle (1 à 50) et un message,
-- partagés avec le partenaire ; chacun peut supprimer les cartes qu'il a envoyées.
CREATE TABLE souvenir_cards (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  sender_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
  client_id  uuid        NOT NULL,
  template   int         NOT NULL CHECK (template BETWEEN 1 AND 50),
  message    text        NOT NULL CHECK (char_length(message) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz,
  CONSTRAINT souvenir_cards_idempotent UNIQUE (sender_id, client_id)
);
CREATE INDEX souvenir_cards_couple ON souvenir_cards (couple_id, created_at DESC);
