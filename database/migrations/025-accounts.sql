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

-- (r) Repair incomes the old web forms stored swapped (source = own account, target = payer).
-- A name is account-like for a user when it is the source of one of that user's expenses or
-- carries a balance. Swap only when the source is account-like and the target is not; both or
-- neither stay as they are. After a swap the source is the old target (never account-like),
-- so a re-run leaves the row alone. Mirrors are server-made from an expense and never swapped.
-- A target also counts as account-like when the user has a sources row of that name that never
-- pays an income (the app picks income targets from the sources list, web payers come from targets),
-- or when it receives an income from a payer that is not account-like (app convention: payer -> account).
DO $$
DECLARE
  n_swapped INTEGER;
  n_ambiguous INTEGER;
  n_rules INTEGER;
  n_rules_ambiguous INTEGER;
BEGIN
  DROP TABLE IF EXISTS finx_account_names;
  CREATE TEMP TABLE finx_account_names AS
  SELECT DISTINCT x.user_id, LOWER(TRIM(x.name)) AS lname
  FROM (
    SELECT t.user_id, s.name
    FROM transactions t JOIN sources s ON s.id = t.source_id
    WHERE t.type = 'expense'
    UNION ALL
    SELECT s.user_id, s.name FROM sources s
    WHERE s.opening_balance <> 0
  ) x
  WHERE x.user_id IS NOT NULL;

  DROP TABLE IF EXISTS finx_account_targets;
  CREATE TEMP TABLE finx_account_targets AS
  SELECT user_id, lname FROM finx_account_names
  UNION
  SELECT s.user_id, LOWER(TRIM(s.name)) FROM sources s
  WHERE s.user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.source_id = s.id AND t.type = 'income')
  UNION
  SELECT t.user_id, LOWER(TRIM(tg.name))
  FROM transactions t
  JOIN targets tg ON tg.id = t.target_id
  JOIN sources s ON s.id = t.source_id
  WHERE t.type = 'income' AND t.user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM finx_account_names a
                    WHERE a.user_id = t.user_id AND a.lname = LOWER(TRIM(s.name)));

  DROP TABLE IF EXISTS finx_income_swap;
  CREATE TEMP TABLE finx_income_swap AS
  SELECT t.id, t.user_id, s.name AS src_name, tg.name AS tgt_name,
         EXISTS (SELECT 1 FROM finx_account_names a
                 WHERE a.user_id = t.user_id AND a.lname = LOWER(TRIM(s.name))) AS src_acct,
         EXISTS (SELECT 1 FROM finx_account_targets a
                 WHERE a.user_id = t.user_id AND a.lname = LOWER(TRIM(tg.name))) AS tgt_acct
  FROM transactions t
  JOIN sources s ON s.id = t.source_id
  LEFT JOIN targets tg ON tg.id = t.target_id
  WHERE t.type = 'income' AND t.mirrored_from_transaction_id IS NULL;

  SELECT COUNT(*) INTO n_ambiguous FROM finx_income_swap WHERE src_acct AND tgt_acct;

  -- The payer becomes a sources row, the account a targets row (created when missing).
  INSERT INTO sources (user_id, name)
  SELECT DISTINCT ON (r.user_id, LOWER(TRIM(r.tgt_name))) r.user_id, TRIM(r.tgt_name)
  FROM finx_income_swap r
  WHERE r.src_acct AND NOT r.tgt_acct AND r.tgt_name IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sources s
                    WHERE s.user_id = r.user_id AND LOWER(TRIM(s.name)) = LOWER(TRIM(r.tgt_name)))
  ORDER BY r.user_id, LOWER(TRIM(r.tgt_name)), r.id
  ON CONFLICT (user_id, name) DO NOTHING;

  INSERT INTO targets (user_id, name)
  SELECT DISTINCT ON (r.user_id, LOWER(TRIM(r.src_name))) r.user_id, TRIM(r.src_name)
  FROM finx_income_swap r
  WHERE r.src_acct AND NOT r.tgt_acct
    AND NOT EXISTS (SELECT 1 FROM targets tg
                    WHERE tg.user_id = r.user_id AND LOWER(TRIM(tg.name)) = LOWER(TRIM(r.src_name)))
  ORDER BY r.user_id, LOWER(TRIM(r.src_name)), r.id
  ON CONFLICT (user_id, name) DO NOTHING;

  UPDATE transactions t SET
    source_id = (SELECT s.id FROM sources s
                 WHERE s.user_id = r.user_id AND LOWER(TRIM(s.name)) = LOWER(TRIM(r.tgt_name))
                 ORDER BY s.id LIMIT 1),
    target_id = (SELECT tg.id FROM targets tg
                 WHERE tg.user_id = r.user_id AND LOWER(TRIM(tg.name)) = LOWER(TRIM(r.src_name))
                 ORDER BY tg.id LIMIT 1)
  FROM finx_income_swap r
  WHERE t.id = r.id AND r.src_acct AND NOT r.tgt_acct;
  GET DIAGNOSTICS n_swapped = ROW_COUNT;

  -- Recurring rules store names; the web wrote income rules with the same swap.
  SELECT COUNT(*) INTO n_rules_ambiguous
  FROM recurring_transactions rt
  WHERE LOWER(TRIM(rt.type)) = 'income'
    AND EXISTS (SELECT 1 FROM finx_account_names a
                WHERE a.user_id = rt.user_id AND a.lname = LOWER(TRIM(rt.source)))
    AND EXISTS (SELECT 1 FROM finx_account_targets a
                WHERE a.user_id = rt.user_id AND a.lname = LOWER(TRIM(rt.target)));

  UPDATE recurring_transactions rt SET source = rt.target, target = rt.source
  WHERE LOWER(TRIM(rt.type)) = 'income'
    AND EXISTS (SELECT 1 FROM finx_account_names a
                WHERE a.user_id = rt.user_id AND a.lname = LOWER(TRIM(rt.source)))
    AND NOT EXISTS (SELECT 1 FROM finx_account_targets a
                    WHERE a.user_id = rt.user_id AND a.lname = LOWER(TRIM(rt.target)));
  GET DIAGNOSTICS n_rules = ROW_COUNT;

  DROP TABLE finx_income_swap;
  DROP TABLE finx_account_targets;
  DROP TABLE finx_account_names;
  RAISE NOTICE 'income side repair: % transactions swapped, % left ambiguous; % recurring rules swapped, % left ambiguous',
    n_swapped, n_ambiguous, n_rules, n_rules_ambiguous;
END $$;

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
