-- Migration 028: shared-account ledger scope.
-- finx_filter_allows: a sharing source_filter (JSON array of ids or names, NULL/empty = all) admits a source.
CREATE OR REPLACE FUNCTION finx_filter_allows(p_filter TEXT, p_source_id INTEGER, p_source_name TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT p_filter IS NULL
      OR TRIM(p_filter) = ''
      OR jsonb_array_length(p_filter::jsonb) = 0
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(p_filter::jsonb) e
        WHERE TRIM(e) = p_source_id::text
           OR LOWER(TRIM(e)) = LOWER(TRIM(p_source_name))
      )
$$;

-- One row per (account the requester can see, user whose rows count for it).
-- Members = the owner + users the owner shared with at a write level whose filter admits the account.
CREATE OR REPLACE FUNCTION finx_ledger_scope(p_requester INTEGER)
RETURNS TABLE (member_id INTEGER, account_lower TEXT, account_id INTEGER, owner_id INTEGER)
LANGUAGE sql STABLE AS $$
  WITH visible AS (
    SELECT s.id, s.user_id, LOWER(TRIM(s.name)) AS lname
    FROM sources s
    WHERE s.user_id = p_requester AND s.is_account
    UNION
    SELECT s.id, s.user_id, LOWER(TRIM(s.name))
    FROM sharing_permissions sp
    JOIN sources s ON s.user_id = sp.owner_user_id AND s.is_account
    WHERE sp.shared_with_user_id = p_requester
      AND finx_filter_allows(sp.source_filter, s.id, s.name)
  )
  SELECT v.user_id, v.lname, v.id, v.user_id FROM visible v
  UNION
  SELECT sp.shared_with_user_id, v.lname, v.id, v.user_id
  FROM visible v
  JOIN sharing_permissions sp ON sp.owner_user_id = v.user_id
  WHERE LOWER(TRIM(sp.permission_level)) IN ('read_write','write','edit','rw','readwrite','full','owner')
    AND finx_filter_allows(sp.source_filter, v.id, v.lname)
$$;
