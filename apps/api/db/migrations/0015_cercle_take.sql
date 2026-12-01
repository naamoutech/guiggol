-- GUIGGOL : migration 0015 : prise directe d'une demande du Cercle (D-055).
-- Un couple prend une demande (confirmation) : l'échange est créé tout de suite entre les deux couples,
-- la demande quitte le tableau. Il s'active quand au moins 3 des 4 personnes ont accepté.
ALTER TABLE cercle_groups ADD COLUMN activated_at timestamptz;
UPDATE cercle_groups SET activated_at = created_at;
CREATE TABLE cercle_group_accepts (
  group_id    uuid        NOT NULL REFERENCES cercle_groups (id) ON DELETE CASCADE,
  user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
-- Écrire seulement dans un échange activé.
CREATE OR REPLACE FUNCTION enforce_cercle_sender() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM couple_memberships m WHERE m.couple_id = NEW.couple_id AND m.user_id = NEW.sender_id AND m.left_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM cercle_group_couples g JOIN cercle_groups gr ON gr.id = g.group_id
                    WHERE g.group_id = NEW.group_id AND g.couple_id = NEW.couple_id AND g.left_at IS NULL AND gr.closed_at IS NULL AND gr.activated_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM cercle_bans b WHERE b.user_id = NEW.sender_id) THEN
    RAISE EXCEPTION 'sender may not write in this exchange' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
