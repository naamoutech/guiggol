-- Migration 0005 : ce qu'il manquait pour brancher le vrai serveur (Phase 1) sur la base.

-- 1. Les usages des codes suivent le code serveur (apps/api/src/core/otp.ts).
ALTER TABLE verification_codes DROP CONSTRAINT verification_codes_purpose_check;
UPDATE verification_codes SET purpose = CASE purpose
  WHEN 'verify' THEN 'signup' WHEN 'recover' THEN 'recovery' WHEN 'change_channel' THEN 'channel_change' ELSE purpose END;
ALTER TABLE verification_codes ADD CONSTRAINT verification_codes_purpose_check
  CHECK (purpose IN ('signup', 'login', 'recovery', 'channel_change', 'delete_account'));

-- 2. Compteurs anti-abus en base (une seule instance au pilote, pas de Redis : D-015).
CREATE TABLE rate_limit_counters (
  key           text        NOT NULL CHECK (char_length(key) BETWEEN 1 AND 300),
  window_start  timestamptz NOT NULL,
  hits          integer     NOT NULL DEFAULT 1 CHECK (hits >= 1),
  PRIMARY KEY (key, window_start)
);
CREATE INDEX rate_limit_counters_window ON rate_limit_counters (window_start);
