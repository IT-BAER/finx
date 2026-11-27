/**
 * The one rule for income/expense totals: transfers and rows flagged exclude_from_reports count
 * in neither. Account balances do not use this; see utils/accountLedger.js.
 */
const col = (alias, name) => (alias ? `${alias}.${name}` : name);

function incomePred(alias = "t") {
  return `(${col(alias, "type")} = 'income' AND ${col(alias, "exclude_from_reports")} = FALSE)`;
}

function expensePred(alias = "t") {
  return `(${col(alias, "type")} = 'expense' AND ${col(alias, "exclude_from_reports")} = FALSE)`;
}

/** +amount for counted income, -amount for counted expense, 0 otherwise. */
function signedNetExpr(alias = "t") {
  const amt = col(alias, "amount");
  return `(CASE WHEN ${incomePred(alias)} THEN ${amt} WHEN ${expensePred(alias)} THEN -${amt} ELSE 0 END)`;
}

module.exports = { incomePred, expensePred, signedNetExpr };
