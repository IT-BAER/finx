-- Migration 025: explicit accounts. A sources row is an account (is_account) or a payee.
ALTER TABLE sources ADD COLUMN IF NOT EXISTS is_account BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS account_type VARCHAR(10) NOT NULL DEFAULT 'bank';
ALTER TABLE sources ADD COLUMN IF NOT EXISTS include_in_net_worth BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sources_account_type_check') THEN
    ALTER TABLE sources ADD CONSTRAINT sources_account_type_check
      CHECK (account_type IN ('cash', 'bank', 'card', 'savings', 'loan', 'other'));
  END IF;
END $$;

-- A "shadow" is a user's own sources row named like an account another owner shared with that
-- user at a write level; it stands for the shared account and is never an account itself.
-- Tie-break by id so mutual sharing with equal names keeps exactly the older row.
CREATE OR REPLACE FUNCTION finx_is_shadow_source(p_user INTEGER, p_name TEXT, p_id INTEGER)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    FROM sharing_permissions sp
    JOIN sources o ON o.user_id = sp.owner_user_id
                  AND LOWER(TRIM(o.name)) = LOWER(TRIM(p_name))
    WHERE sp.shared_with_user_id = p_user
      AND LOWER(TRIM(sp.permission_level)) IN ('read_write','write','edit','rw','readwrite','full','owner')
      AND o.id < COALESCE(p_id, 2147483647)
  )
$$;

-- (a) An account that so far only received income exists only as a targets row: give it a sources row.
INSERT INTO sources (user_id, name, is_account)
SELECT DISTINCT ON (tg.user_id, LOWER(TRIM(tg.name))) tg.user_id, tg.name, TRUE
FROM targets tg
JOIN transactions t ON t.target_id = tg.id AND t.type = 'income'
WHERE NOT EXISTS (
    SELECT 1 FROM sources s
    WHERE s.user_id = tg.user_id AND LOWER(TRIM(s.name)) = LOWER(TRIM(tg.name))
  )
  AND NOT finx_is_shadow_source(tg.user_id, tg.name, NULL)
ORDER BY tg.user_id, LOWER(TRIM(tg.name)), tg.id
ON CONFLICT (user_id, name) DO NOTHING;

-- (b) Classify existing rows.
UPDATE sources s SET is_account = TRUE
WHERE (
    s.opening_balance <> 0
    OR EXISTS (SELECT 1 FROM transactions t WHERE t.source_id = s.id AND t.type = 'expense')
    OR EXISTS (
      SELECT 1 FROM targets tg
      JOIN transactions t ON t.target_id = tg.id AND t.type = 'income'
      WHERE tg.user_id = s.user_id AND LOWER(TRIM(tg.name)) = LOWER(TRIM(s.name))
    )
  )
  AND NOT finx_is_shadow_source(s.user_id, s.name, s.id);
