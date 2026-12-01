-- GUIGGOL : migration 0023 : accusé de réception « Merci pour tes vœux d'anniversaire » (D-067).
ALTER TABLE pulses DROP CONSTRAINT IF EXISTS pulses_mood_check;
ALTER TABLE pulses ADD CONSTRAINT pulses_mood_check CHECK (mood IN ('love', 'miss', 'hug', 'happy', 'proud', 'tired', 'sad', 'sorry', 'thanks', 'goodnight', 'birthday', 'bday_thanks'));
