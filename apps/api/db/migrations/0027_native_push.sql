-- GUIGGOL : migration 0027 : notifications de l'appli Android/iOS (D-087).
-- Un appareil natif s'enregistre avec son jeton Firebase Cloud Messaging, rangé dans la même table que le Web Push
-- sous la forme « fcm:<jeton> » (pas de clés p256dh/auth). Les réglages et le tri restent communs.
ALTER TABLE push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_endpoint_check;
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_endpoint_check CHECK (endpoint ~ '^(https://|fcm:)');
