-- GUIGGOL : migration 0019 : humeurs, dates importantes, question du jour, projets à deux (D-060).

-- Humeur jointe à « Je pense à toi » (facultative).
ALTER TABLE pulses ADD COLUMN mood text CHECK (mood IN ('love', 'miss', 'hug', 'happy', 'proud', 'tired', 'sad', 'sorry'));

-- Dates importantes du couple (« ensemble depuis », anniversaires, dates libres) ; les anniversaires
-- de naissance des deux partenaires viennent du profil et ne sont pas recopiés ici.
CREATE TABLE couple_dates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  kind       text        NOT NULL CHECK (kind IN ('together', 'wedding', 'custom')),
  label      text        CHECK (label IS NULL OR char_length(label) BETWEEN 1 AND 60),
  day        date        NOT NULL,
  yearly     boolean     NOT NULL DEFAULT true,
  created_by uuid        REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX couple_dates_one_together ON couple_dates (couple_id) WHERE kind = 'together';
CREATE UNIQUE INDEX couple_dates_one_wedding ON couple_dates (couple_id) WHERE kind = 'wedding';

-- Rappels déjà envoyés (une fois par date, par occurrence et par délai : 7 jours avant, le jour même).
CREATE TABLE date_reminders (
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  ref        text        NOT NULL,
  occurrence date        NOT NULL,
  days_before int        NOT NULL,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (couple_id, ref, occurrence, days_before)
);

-- Question du jour : chaque partenaire répond ; les réponses se dévoilent quand les deux ont répondu.
CREATE TABLE daily_answers (
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  day        date        NOT NULL,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question   int         NOT NULL,
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (couple_id, day, user_id)
);

-- Nos projets : liste partagée (sorties, voyages, envies), cochée à deux.
CREATE TABLE couple_projects (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id  uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  text       text        NOT NULL CHECK (char_length(text) BETWEEN 1 AND 140),
  created_by uuid        REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at    timestamptz,
  done_by    uuid        REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX couple_projects_couple ON couple_projects (couple_id, created_at DESC);
