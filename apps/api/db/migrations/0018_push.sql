-- GUIGGOL : migration 0018 : notifications sur le téléphone (Web Push, D-059).
-- La table push_subscriptions existe depuis 0001 ; on note le dernier envoi réussi. Un abonnement expiré est supprimé.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_ok_at timestamptz;
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id) WHERE revoked_at IS NULL;
