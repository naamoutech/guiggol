-- GUIGGOL : migration 0017 : 50 avatars visages en plus des 12 signes (D-057).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_avatar_check;
ALTER TABLE users ADD CONSTRAINT users_avatar_check CHECK (avatar IN ('aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces') OR avatar ~ '^face-(0[1-9]|[1-4][0-9]|50)$');
