/**
 * The one inclusion rule for every client-side total (spec 3.2): income/expense rows count
 * unless excluded; transfers and excluded rows count in neither. Account balances use accountDelta.
 */
const isExcluded = (t) => t.exclude_from_reports === true || t.exclude_from_reports === 1 || t.exclude_from_reports === "true";

// Rows visible only through a shared-account ledger belong to balances, never to report sums.
const isLedgerOnly = (t) => t.ledger_only === true || t.ledger_only === 1 || t.ledger_only === "true";

const typeOf = (t) => String(t.type || "").toLowerCase();

export const countsAsIncome = (t) => !!t && typeOf(t) === "income" && !isExcluded(t) && !isLedgerOnly(t);

export const countsAsExpense = (t) => !!t && typeOf(t) === "expense" && !isExcluded(t) && !isLedgerOnly(t);

const amountOf = (t) => {
  const n = parseFloat(t.amount);
  return Number.isFinite(n) ? n : 0;
};

/** +amount for counted income, -amount for counted expense, 0 otherwise. */
export const signedNet = (t) => (countsAsIncome(t) ? amountOf(t) : countsAsExpense(t) ? -amountOf(t) : 0);

export const sumIncome = (txns) => (txns || []).reduce((s, t) => (countsAsIncome(t) ? s + amountOf(t) : s), 0);

export const sumExpense = (txns) => (txns || []).reduce((s, t) => (countsAsExpense(t) ? s + amountOf(t) : s), 0);

export const isTransfer = (t) => !!t && typeOf(t) === "transfer";

export const isExcludedRow = (t) => !!t && isExcluded(t);

const norm = (s) => (s == null ? "" : String(s).trim().toLowerCase());

/** Account delta of one row (port of server utils/accountLedger.js); exclude flag ignored. */
export function accountDelta(txn, accountName) {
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

/** Display sign of a row amount: "+" income, "-" expense, "" transfer (neutral). */
export const amountSign = (t) => (isTransfer(t) ? "" : typeOf(t) === "income" ? "+" : "-");
