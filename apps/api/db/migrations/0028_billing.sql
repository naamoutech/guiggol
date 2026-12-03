-- GUIGGOL : migration 0028 : paiements (D-089).
-- Prix unique 4,99 USD par mois et par couple. Trois moyens : Google Play (appli Android), carte par Paddle
-- (site web), Orange Money déclaré par le client puis validé par l'équipe (site web). Rappel 3 jours avant la fin.
BEGIN;

-- ---------- L'abonnement du couple accepte désormais Paddle et Orange Money ----------
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_store_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_store_check CHECK (store IN ('google_play', 'app_store', 'paddle', 'orange_money'));
-- Jeton du store (Google Play : jeton d'achat, souvent plus long que store_ref) pour revérifier l'état plus tard.
ALTER TABLE subscriptions ADD COLUMN store_token text CHECK (store_token IS NULL OR char_length(store_token) BETWEEN 1 AND 4096);
-- Faux pour Orange Money (pas de prélèvement automatique) : c'est ce qui déclenche le rappel de fin de période.
ALTER TABLE subscriptions ADD COLUMN auto_renew boolean NOT NULL DEFAULT true;
ALTER TABLE subscriptions ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX subscriptions_period_end ON subscriptions (period_ends_at) WHERE ended_at IS NULL;

-- ---------- Orange Money : déclaration du client, décision de l'équipe ----------
-- Aucun montant attendu n'est montré au client : il déclare ce qu'il a envoyé ; l'équipe saisit le taux du jour
-- et la validation n'est possible que si le montant atteint 98 % du montant attendu (contrôlé aussi par le serveur).
CREATE TABLE manual_payments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id        uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  user_id          uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  method           text        NOT NULL DEFAULT 'orange_money' CHECK (method IN ('orange_money')),
  amount_declared  bigint      NOT NULL CHECK (amount_declared BETWEEN 1 AND 100000000),
  months           integer     NOT NULL DEFAULT 1 CHECK (months BETWEEN 1 AND 12),
  transaction_ref  text        NOT NULL CHECK (transaction_ref ~ '^[A-Za-z0-9.\-]{4,40}$'),
  sender_phone     text        NOT NULL CHECK (sender_phone ~ '^\+[1-9][0-9]{7,14}$'),
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rate_per_usd     numeric(14,4) CHECK (rate_per_usd IS NULL OR rate_per_usd > 0),
  amount_expected  bigint      CHECK (amount_expected IS NULL OR amount_expected > 0),
  reject_reason    text        CHECK (reject_reason IS NULL OR char_length(reject_reason) BETWEEN 1 AND 300),
  decided_by       uuid        REFERENCES users (id) ON DELETE SET NULL,
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT manual_payments_decision CHECK ((status = 'pending') = (decided_at IS NULL)),
  CONSTRAINT manual_payments_approved_rate CHECK (status <> 'approved' OR (rate_per_usd IS NOT NULL AND amount_expected IS NOT NULL)),
  -- Garde-fou en base : jamais de validation sous la tolérance de 2 %.
  CONSTRAINT manual_payments_tolerance CHECK (status <> 'approved' OR amount_declared >= ceil(amount_expected * 0.98)),
  CONSTRAINT manual_payments_rejected_reason CHECK (status <> 'rejected' OR reject_reason IS NOT NULL),
  CONSTRAINT manual_payments_no_self_approval CHECK (decided_by IS NULL OR decided_by <> user_id)
);
-- Un numéro de transaction ne sert qu'une fois (sauf s'il a été refusé, pour permettre de corriger une faute de frappe).
CREATE UNIQUE INDEX manual_payments_ref_once ON manual_payments (method, upper(transaction_ref)) WHERE status <> 'rejected';
-- Une seule déclaration en attente par couple.
CREATE UNIQUE INDEX manual_payments_one_pending ON manual_payments (couple_id) WHERE status = 'pending';
CREATE INDEX manual_payments_status ON manual_payments (status, created_at);

-- ---------- Notifications des prestataires (Paddle) : chaque évènement traité une seule fois ----------
CREATE TABLE billing_events (
  provider    text        NOT NULL CHECK (provider IN ('paddle', 'google_play')),
  event_id    text        NOT NULL CHECK (char_length(event_id) BETWEEN 1 AND 200),
  event_type  text        NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 100),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- ---------- Rappels 3 jours avant la fin : un seul par personne, par type et par date de fin ----------
CREATE TABLE billing_reminders (
  user_id  uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind     text        NOT NULL CHECK (kind IN ('trial_end', 'period_end')),
  ends_at  timestamptz NOT NULL,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ends_at)
);

COMMIT;
