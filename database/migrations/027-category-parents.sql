-- Migration 027: per-user one-level category tree over the global category names.
CREATE TABLE IF NOT EXISTS category_parents (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  parent_id   INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, category_id),
  CONSTRAINT category_parents_not_self CHECK (category_id <> parent_id)
);
CREATE INDEX IF NOT EXISTS idx_category_parents_parent ON category_parents (user_id, parent_id);
