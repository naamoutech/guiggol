-- GUIGGOL : migration 0014 : suppression et archivage des conversations (D-052).
-- Messages : suppression d'un message par son auteur, effacement de l'historique (trace visible des deux) ;
-- les lignes supprimées et leurs vocaux sont effacés pour de bon par la purge horaire.
ALTER TABLE conversations ADD COLUMN cleared_at timestamptz, ADD COLUMN cleared_by uuid REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX messages_deleted ON messages (deleted_at) WHERE deleted_at IS NOT NULL;
-- Cercle : chaque couple peut archiver un échange (rangé à part) ou le supprimer de sa liste ;
-- un échange fermé que tous les couples ont supprimé est effacé, sauf signalement en cours.
ALTER TABLE cercle_group_couples ADD COLUMN archived_at timestamptz, ADD COLUMN hidden_at timestamptz;
