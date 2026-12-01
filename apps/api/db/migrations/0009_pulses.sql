-- GUIGGOL : migration 0009 : « Je pense à toi » (un geste envoyé au partenaire, sans texte).
-- Sans doublon (identifiant choisi par l'appareil) ; « vu » quand le partenaire l'a affiché.
CREATE TABLE pulses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id   uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  sender_id   uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id   uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  seen_at     timestamptz,
  CONSTRAINT pulses_idempotent UNIQUE (sender_id, client_id),
  CONSTRAINT pulses_seen_after CHECK (seen_at IS NULL OR seen_at >= created_at)
);
CREATE INDEX pulses_couple_recent ON pulses (couple_id, created_at DESC);

-- Seul un membre actif du couple peut envoyer un geste dans ce couple.
CREATE FUNCTION enforce_pulse_sender_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM couple_memberships m WHERE m.couple_id = NEW.couple_id AND m.user_id = NEW.sender_id AND m.left_at IS NULL) THEN
    RAISE EXCEPTION 'sender % is not an active member of couple %', NEW.sender_id, NEW.couple_id USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pulses_sender_member BEFORE INSERT ON pulses FOR EACH ROW EXECUTE FUNCTION enforce_pulse_sender_member();
