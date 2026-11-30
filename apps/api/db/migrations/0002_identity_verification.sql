-- Migration 0002 : un seul compte par personne (décisions D-033 et D-034, docs/verification-identite.md).
-- Principe (D-034) : la personne envoie seulement la photo de sa pièce, sans selfie. On garde le
-- résultat et des empreintes (HMAC) qui ne permettent pas de retrouver le numéro, puis on supprime la photo.

-- La langue chinoise (D-027) manquait dans la contrainte d'origine.
ALTER TABLE users DROP CONSTRAINT users_locale_check;
ALTER TABLE users ADD CONSTRAINT users_locale_check CHECK (locale IN ('fr', 'en', 'zh'));

-- Délai pour certifier son profil : 10 jours après l'inscription.
ALTER TABLE users ADD COLUMN verification_due_at timestamptz;
UPDATE users SET verification_due_at = created_at + INTERVAL '10 days';
ALTER TABLE users ALTER COLUMN verification_due_at SET NOT NULL;
CREATE FUNCTION set_verification_due_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.verification_due_at := NEW.created_at + INTERVAL '10 days';
  RETURN NEW;
END;
$$;
CREATE TRIGGER users_verification_due BEFORE INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION set_verification_due_at();

CREATE TABLE identity_verifications (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- D-034 : photo de la pièce seule, sans selfie ni reconnaissance du visage.
  -- La pièce est lue automatiquement par le prestataire (provider) ou vérifiée par l'équipe (team),
  -- puis la photo est supprimée.
  method               text        NOT NULL DEFAULT 'document' CHECK (method = 'document'),
  checked_by           text        NOT NULL CHECK (checked_by IN ('provider', 'team')),
  document_type        text        NOT NULL CHECK (document_type IN ('national_id', 'passport', 'driver_license', 'residence_permit')),
  document_country     char(2)     NOT NULL CHECK (document_country ~ '^[A-Z]{2}$'),
  -- HMAC-SHA256(secret serveur, pays|type|numéro normalisé) : 32 octets, jamais le numéro en clair.
  document_fingerprint bytea       NOT NULL CHECK (octet_length(document_fingerprint) = 32),
  -- HMAC-SHA256(secret serveur, nom normalisé|date de naissance|pays) : sert à repérer la même
  -- personne qui présenterait deux pièces différentes (passeport puis carte d'identité).
  person_fingerprint   bytea       NOT NULL CHECK (octet_length(person_fingerprint) = 32),
  provider             text        NOT NULL CHECK (char_length(provider) BETWEEN 2 AND 40),
  provider_ref         text        NOT NULL CHECK (char_length(provider_ref) BETWEEN 1 AND 200),
  status               text        NOT NULL CHECK (status IN ('verified', 'rejected', 'revoked')),
  -- La photo de la pièce doit être supprimée chez nous et chez le prestataire une fois la décision prise.
  image_deleted_at     timestamptz,
  decided_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT idv_image_deleted_when_decided CHECK (image_deleted_at IS NOT NULL)
);
-- Une pièce ne peut certifier qu'un seul compte.
CREATE UNIQUE INDEX idv_one_account_per_document ON identity_verifications (document_fingerprint) WHERE status = 'verified';
-- Un compte n'a qu'une vérification valide à la fois.
CREATE UNIQUE INDEX idv_one_verified_per_user ON identity_verifications (user_id) WHERE status = 'verified';
CREATE INDEX idv_person ON identity_verifications (person_fingerprint) WHERE status = 'verified';

-- Même personne avec une autre pièce : refus automatique, puis examen par l'équipe (homonymes possibles).
CREATE FUNCTION enforce_one_person_one_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'verified' AND EXISTS (
    SELECT 1 FROM identity_verifications v
     WHERE v.person_fingerprint = NEW.person_fingerprint AND v.status = 'verified' AND v.user_id <> NEW.user_id
  ) THEN
    RAISE EXCEPTION 'this person already has a verified account' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER idv_one_person BEFORE INSERT OR UPDATE ON identity_verifications
  FOR EACH ROW EXECUTE FUNCTION enforce_one_person_one_account();

CREATE FUNCTION user_is_verified(uid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM identity_verifications WHERE user_id = uid AND status = 'verified');
$$;

-- Passé le délai sans certification : plus de nouveau couple et plus de nouveaux messages.
-- Le compte reste lisible et exportable (rien n'est supprimé).
CREATE FUNCTION enforce_verified_after_deadline(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT user_is_verified(uid) AND now() > (SELECT verification_due_at FROM users WHERE id = uid) THEN
    RAISE EXCEPTION 'profile not certified within 10 days' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;
CREATE FUNCTION membership_requires_verification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM enforce_verified_after_deadline(NEW.user_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER couple_memberships_verified BEFORE INSERT ON couple_memberships
  FOR EACH ROW EXECUTE FUNCTION membership_requires_verification();
CREATE FUNCTION message_requires_verification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM enforce_verified_after_deadline(NEW.sender_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER messages_sender_verified BEFORE INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION message_requires_verification();
