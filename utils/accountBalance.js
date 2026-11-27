/**
 * Pure helpers for per-account balances.
 *
 * An account is a `sources` row with is_account = TRUE. Its incomes land on the same-named
 * `targets` row (no id link), so rows are matched to the account by trimmed lowercase name.
 * The account delta of a row is in utils/accountLedger.js (DELTA_SQL / TOUCH_SQL).
 *
 * Shared-account ledger (spec 4.2, Q27): every account the requester can see comes from
 * finx_ledger_scope(requester), and the rows of every member of that account count.
 *
 * Displayed balance = synced_balance when SimpleFIN reported one, else
 * opening_balance + all-time net. The opening balance is the user-correctable number.
 * This repo (self-hosted) has no SimpleFIN, so callers pass withSynced:false and the synced
 * columns come back NULL. The file is kept identical to finx-server otherwise.
 */
const { DELTA_SQL, TOUCH_SQL } = require("./accountLedger");

/**
 * @param {number} requesterId
 * @param {{withSynced?: boolean}} [opts] withSynced=false omits the SimpleFIN columns,
 *        for the self-hosted schema that has no such columns.
 * @returns {{text: string, values: any[]}}
 */
function buildBalancesQuery(requesterId, opts = {}) {
  const withSynced = opts.withSynced !== false;
  const syncedCols = withSynced
    ? "a.synced_balance, a.synced_balance_at,"
    : "NULL::numeric AS synced_balance, NULL::timestamptz AS synced_balance_at,";
  const text = `
    WITH sc AS (SELECT * FROM finx_ledger_scope($1)),
    touch AS (
      SELECT sc.account_id, ${DELTA_SQL} AS delta
      FROM sc
      JOIN transactions t ON t.user_id = sc.member_id
      LEFT JOIN sources ts ON ts.id = t.source_id
      LEFT JOIN targets tt ON tt.id = t.target_id
      WHERE ${TOUCH_SQL}
    )
    SELECT a.id, a.name, a.user_id, a.opening_balance, ${syncedCols}
           a.account_type, a.include_in_net_worth, a.is_archived, a.sort_order,
           (a.user_id <> $1) AS is_shared,
           COALESCE((SELECT SUM(delta) FROM touch WHERE touch.account_id = a.id), 0) AS net
    FROM sources a
    WHERE a.id IN (SELECT account_id FROM sc)
    ORDER BY (a.user_id <> $1), a.user_id, a.sort_order, LOWER(a.name)`;
  return { text, values: [requesterId] };
}

/**
 * Map one query row to the API shape. Numerics arrive from pg as strings.
 * @param {object} row
 */
function rowToBalance(row) {
  const opening = Number.parseFloat(row.opening_balance ?? 0) || 0;
  const net = Number.parseFloat(row.net ?? 0) || 0;
  const hasSynced = row.synced_balance !== null && row.synced_balance !== undefined;
  const synced = hasSynced ? Number.parseFloat(row.synced_balance) : null;
  const isSynced = hasSynced && Number.isFinite(synced);
  const syncedAt = isSynced ? row.synced_balance_at : null;
  return {
    id: row.id,
    sourceId: row.id,
    name: row.name,
    ownerUserId: row.user_id,
    openingBalance: opening,
    net,
    balance: isSynced ? synced : opening + net,
    isSynced,
    syncedAt,
    syncedBalance: isSynced ? synced : null,
    syncedBalanceAt: syncedAt,
    accountType: row.account_type || "bank",
    includeInNetWorth: row.include_in_net_worth !== false,
    isArchived: row.is_archived === true,
    sortOrder: Number.parseInt(row.sort_order ?? 0, 10) || 0,
    isShared: row.is_shared === true,
  };
}

/**
 * Net worth: own accounts with include_in_net_worth, archived or not. Shared accounts count
 * only in their owner's net worth. Currency-blind: `sources` carries no currency.
 * @param {Array<{balance: number, includeInNetWorth?: boolean, isShared?: boolean}>} balances
 */
function sumTotal(balances) {
  if (!Array.isArray(balances)) return 0;
  return balances.reduce(
    (acc, b) => (!b.isShared && b.includeInNetWorth !== false && Number.isFinite(b.balance) ? acc + b.balance : acc),
    0,
  );
}

module.exports = { buildBalancesQuery, rowToBalance, sumTotal };
