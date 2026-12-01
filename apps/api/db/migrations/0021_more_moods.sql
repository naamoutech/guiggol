-- GUIGGOL : migration 0021 : deux humeurs de plus (merci, bonne nuit) (D-063).
ALTER TABLE pulses DROP CONSTRAINT IF EXISTS pulses_mood_check;
ALTER TABLE pulses ADD CONSTRAINT pulses_mood_check CHECK (mood IN ('love', 'miss', 'hug', 'happy', 'proud', 'tired', 'sad', 'sorry', 'thanks', 'goodnight'));
