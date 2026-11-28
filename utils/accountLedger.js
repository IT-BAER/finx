/** Account delta of one row (see the spec, 4.2). Names compare trimmed + lowercased; exclude flag ignored. */
const norm = (s) => (s == null ? "" : String(s).trim().toLowerCase());

function accountDelta(txn, accountName) {
  const a = norm(accountName);
  if (!a) return 0;
  const type = norm(txn.type);
  const out = norm(txn.source_name) === a;
  const inn = norm(txn.target_name) === a && (type === "income" || type === "transfer");
  const amount = Number(txn.amount) || 0;
  if (out && inn) return 0;
  if (out) return -amount;
  if (inn) return amount;
  return 0;
}

/** Same CASE as accountDelta, for SQL with aliases t (transactions), ts (sources), tt (targets), sc (ledger scope). */
const DELTA_SQL = `CASE
    WHEN LOWER(TRIM(ts.name)) = sc.account_lower
     AND LOWER(TRIM(tt.name)) = sc.account_lower AND t.type IN ('income', 'transfer') THEN 0
    WHEN LOWER(TRIM(ts.name)) = sc.account_lower THEN -t.amount
    ELSE t.amount
  END`;

/** Row touches the scoped account (out side any type, in side income/transfer). */
const TOUCH_SQL = `(LOWER(TRIM(ts.name)) = sc.account_lower
    OR (LOWER(TRIM(tt.name)) = sc.account_lower AND t.type IN ('income', 'transfer')))`;

/**
 * Month-end values for ascending months "YYYY-MM".
 * @param {{id:number, opening:number, include:boolean}[]} accounts
 * @param {{account_id:number, month:string, net:number}[]} monthlyNets net per account per month
 */
function cumulateTrend(accounts, monthlyNets, months) {
  const included = new Set(accounts.filter((a) => a.include).map((a) => a.id));
  const openingSum = accounts.filter((a) => a.include).reduce((s, a) => s + (Number(a.opening) || 0), 0);
  return months.map((m) => {
    const upTo = monthlyNets
      .filter((r) => included.has(r.account_id) && r.month <= m)
      .reduce((s, r) => s + (Number(r.net) || 0), 0);
    return Math.round((openingSum + upTo) * 100) / 100;
  });
}

/** The last n months ending with the month of `today`, ascending, "YYYY-MM". */
function lastMonths(n, today = new Date()) {
  const out = [];
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

module.exports = { accountDelta, DELTA_SQL, TOUCH_SQL, cumulateTrend, lastMonths };
