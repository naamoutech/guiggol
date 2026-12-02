-- GUIGGOL : migration 0024 : tâches du couple (D-075). Identifier, prioriser, assigner (moi, mon/ma partenaire,
-- nous deux), planifier (échéance + rappel), suivre (à faire, en cours, faite). Rappel par notification à l'échéance.
CREATE TABLE couple_tasks (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id      uuid        NOT NULL REFERENCES couples (id) ON DELETE CASCADE,
  title          text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  notes          text        CHECK (notes IS NULL OR char_length(notes) <= 500),
  priority       text        NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  assignee_id    uuid        REFERENCES users (id) ON DELETE SET NULL,
  due_at         timestamptz,
  remind_minutes int         NOT NULL DEFAULT 0 CHECK (remind_minutes IN (0, 10, 60, 1440)),
  status         text        NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  created_by     uuid        REFERENCES users (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  done_at        timestamptz,
  reminded_at    timestamptz
);
CREATE INDEX couple_tasks_couple ON couple_tasks (couple_id, status, due_at);
CREATE INDEX couple_tasks_remind ON couple_tasks (due_at) WHERE status <> 'done' AND reminded_at IS NULL AND due_at IS NOT NULL;
