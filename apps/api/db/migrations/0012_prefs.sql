-- GUIGGOL : migration 0012 : réglages personnels (notifications, confirmations de lecture), Profil › Réglages.
ALTER TABLE users ADD COLUMN prefs jsonb NOT NULL DEFAULT '{}'::jsonb;
