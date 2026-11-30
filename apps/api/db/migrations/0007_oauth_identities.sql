-- Migration 0007 : connexion avec Facebook, Google et Apple (B-14c, D-020).
-- On garde seulement l'identifiant technique du compte externe (« sub »), jamais de jeton du fournisseur.
CREATE TABLE oauth_identities (
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider    text        NOT NULL CHECK (provider IN ('google', 'facebook', 'apple')),
  subject     text        NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject),
  CONSTRAINT oauth_one_per_provider UNIQUE (user_id, provider)
);

-- Un compte créé par Google, Facebook ou Apple n'a pas forcément de mot de passe : il peut en définir un
-- plus tard par « Mot de passe oublié ». Aucun changement nécessaire : password_credentials reste facultatif.
