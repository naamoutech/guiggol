-- GUIGGOL : migration 0004 : abonnement Premium (D-035) et modération (Phase 6).

-- ---------- Abonnement : un seul abonnement en cours par couple, payé par un membre ----------
CREATE TABLE subscriptions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id         uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  payer_id          uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  store             text        NOT NULL CHECK (store IN ('google_play', 'app_store')),
  store_ref         text        NOT NULL UNIQUE CHECK (char_length(store_ref) BETWEEN 1 AND 200),
  price_usd_cents   integer     NOT NULL DEFAULT 499 CHECK (price_usd_cents > 0),
  trial_ends_at     timestamptz,
  period_ends_at    timestamptz,
  canceled_at       timestamptz,
  payment_failed_at timestamptz,
  ended_at          timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_trial_14_days CHECK (trial_ends_at IS NULL OR trial_ends_at <= created_at + interval '14 days')
);
CREATE UNIQUE INDEX subscriptions_one_live_per_couple ON subscriptions (couple_id) WHERE ended_at IS NULL;

-- Un essai par personne, pour toujours : par compte, et par personne certifiée (empreinte de la pièce).
CREATE TABLE trial_usages (
  user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  person_fingerprint bytea UNIQUE CHECK (person_fingerprint IS NULL OR octet_length(person_fingerprint) = 32),
  used_at            timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION enforce_subscription_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM couple_memberships WHERE couple_id = NEW.couple_id AND user_id = NEW.payer_id AND left_at IS NULL) THEN
    RAISE EXCEPTION 'payer is not an active member of this couple' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.trial_ends_at IS NOT NULL THEN
    FOR r IN
      SELECT m.user_id, v.person_fingerprint
        FROM couple_memberships m
        LEFT JOIN identity_verifications v ON v.user_id = m.user_id AND v.status = 'verified'
       WHERE m.couple_id = NEW.couple_id AND m.left_at IS NULL
    LOOP
      IF EXISTS (SELECT 1 FROM trial_usages t WHERE t.user_id = r.user_id OR (r.person_fingerprint IS NOT NULL AND t.person_fingerprint = r.person_fingerprint)) THEN
        RAISE EXCEPTION 'trial already used by a member of this couple' USING ERRCODE = 'check_violation';
      END IF;
      INSERT INTO trial_usages (user_id, person_fingerprint) VALUES (r.user_id, r.person_fingerprint);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER subscriptions_rules BEFORE INSERT ON subscriptions FOR EACH ROW EXECUTE FUNCTION enforce_subscription_rules();

-- ---------- Comptes suspendus ou supprimés : plus aucun message ----------
CREATE FUNCTION enforce_sender_active() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT status FROM users WHERE id = NEW.sender_id) IN ('suspended', 'deleted') THEN
    RAISE EXCEPTION 'account is not active' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER messages_sender_active BEFORE INSERT ON messages FOR EACH ROW EXECUTE FUNCTION enforce_sender_active();

-- ---------- Signalements : seul celui qui voit le message signale ; extrait transmis par lui ----------
CREATE TABLE message_reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message_id       uuid        NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  reported_user_id uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason           text        NOT NULL CHECK (reason IN ('seduction', 'insult', 'spam', 'danger', 'other')),
  excerpt          text        NOT NULL CHECK (char_length(excerpt) <= 500),
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  decided_by       uuid        REFERENCES users (id) ON DELETE SET NULL,
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_reports_once UNIQUE (reporter_id, message_id),
  CONSTRAINT message_reports_decision CHECK ((status = 'open') = (decided_at IS NULL)),
  CONSTRAINT message_reports_no_self_judge CHECK (decided_by IS NULL OR decided_by <> reported_user_id)
);
CREATE INDEX message_reports_open ON message_reports (created_at) WHERE status = 'open';

CREATE FUNCTION enforce_report_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE snd uuid; cpl uuid;
BEGIN
  SELECT m.sender_id, cv.couple_id INTO snd, cpl FROM messages m JOIN conversations cv ON cv.id = m.conversation_id WHERE m.id = NEW.message_id;
  IF snd = NEW.reporter_id THEN RAISE EXCEPTION 'cannot report own message' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM couple_memberships WHERE couple_id = cpl AND user_id = NEW.reporter_id AND left_at IS NULL) THEN
    RAISE EXCEPTION 'reporter cannot see this message' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.reported_user_id := snd;
  RETURN NEW;
END;
$$;
CREATE TRIGGER message_reports_rules BEFORE INSERT ON message_reports FOR EACH ROW EXECUTE FUNCTION enforce_report_rules();

-- ---------- Exclusion du Cercle conseil (2 signalements confirmés) ----------
CREATE TABLE cercle_bans (
  user_id   uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  banned_by uuid REFERENCES users (id) ON DELETE SET NULL,
  banned_at timestamptz NOT NULL DEFAULT now()
);
