-- GUIGGOL : migration 0022 : humeur « Joyeux anniversaire », reçue avec la chanson (D-066).
ALTER TABLE pulses DROP CONSTRAINT IF EXISTS pulses_mood_check;
ALTER TABLE pulses ADD CONSTRAINT pulses_mood_check CHECK (mood IN ('love', 'miss', 'hug', 'happy', 'proud', 'tired', 'sad', 'sorry', 'thanks', 'goodnight', 'birthday'));
