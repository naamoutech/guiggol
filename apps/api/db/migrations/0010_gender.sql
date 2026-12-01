-- GUIGGOL : migration 0010 : genre choisi à l'inscription (Homme / Femme), pour des textes justes
-- (« Ma chérie », « Mon chéri »). Facultatif pour les comptes créés avant.
ALTER TABLE users ADD COLUMN gender text CHECK (gender IN ('male', 'female'));
