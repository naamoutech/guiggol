-- GUIGGOL : migration 0016 : avatar choisi (signe astrologique) ; sans choix, avatar Homme ou Femme selon le genre (D-056).
ALTER TABLE users ADD COLUMN avatar text CHECK (avatar IN ('aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'));
