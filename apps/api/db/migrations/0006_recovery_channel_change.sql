-- Migration 0006 : récupération du compte et changement de canal (B-11).
-- Un compte garde au plus un canal VÉRIFIÉ par type, plus au plus un canal EN ATTENTE par type
-- (le nouvel e-mail ou le nouveau numéro, tant que son code n'est pas saisi).
ALTER TABLE user_channels DROP CONSTRAINT user_channels_one_per_kind;
CREATE UNIQUE INDEX user_channels_one_verified_per_kind ON user_channels (user_id, kind) WHERE verified_at IS NOT NULL;
CREATE UNIQUE INDEX user_channels_one_pending_per_kind  ON user_channels (user_id, kind) WHERE verified_at IS NULL;

-- Le code d'un changement de canal reste lié au compte qui l'a demandé, même si une autre inscription
-- en attente utilise la même valeur.
CREATE INDEX user_channels_value ON user_channels (value);
