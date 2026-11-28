/**
 * Visibility of shared-account ledger rows (spec 4.2, Q27). Callers add
 * "WITH " + LEDGER_SCOPE_CTE(n) and join sources AS <s> / targets AS <tg> on the transactions row <t>.
 */
function LEDGER_SCOPE_CTE(paramIndex) {
  return `ledger_scope AS (SELECT * FROM finx_ledger_scope($${paramIndex}::int))`;
}

function touchesScope({ t, s, tg }) {
  return `ls.member_id = ${t}.user_id
      AND (LOWER(TRIM(${s}.name)) = ls.account_lower
           OR (LOWER(TRIM(${tg}.name)) = ls.account_lower AND ${t}.type IN ('income', 'transfer')))`;
}

/** Row was created by a member of an account the requester can see, and touches it. */
function ledgerVisibleClause({ t = "t", s = "s", tg = "tg" } = {}) {
  return `EXISTS (
    SELECT 1 FROM ledger_scope ls
    WHERE ${touchesScope({ t, s, tg })}
  )`;
}

/** List account filter on the ledger: rows of members touching any of the selected account ids ($p). */
function ledgerAccountFilterClause(paramIndex, { t = "t", s = "s", tg = "tg" } = {}) {
  return `EXISTS (
    SELECT 1 FROM ledger_scope ls
    WHERE ls.account_id = ANY($${paramIndex}::int[])
      AND ${touchesScope({ t, s, tg })}
  )`;
}

/** "As user" view: member rows touching an account owned by user $p (the owner's own rows are matched separately). */
function ledgerOwnerClause(paramIndex, { t = "t", s = "s", tg = "tg" } = {}) {
  return `EXISTS (
    SELECT 1 FROM ledger_scope ls
    WHERE ls.owner_id = $${paramIndex}::int
      AND ${touchesScope({ t, s, tg })}
  )`;
}

module.exports = { LEDGER_SCOPE_CTE, ledgerVisibleClause, ledgerAccountFilterClause, ledgerOwnerClause };
