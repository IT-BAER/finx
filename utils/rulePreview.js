const { normalize, findRule, counterpartyOf } = require("./merchantMatcher");

/**
 * Rows (newest first) whose best rule is `key`, whose type the rule allows and whose category
 * differs from the rule's. Transfers never match. Each result carries new_category_id.
 */
function selectMatches(rows, rules, key) {
  const own = rules.find((r) => r.merchant_normalized === key);
  if (!own || own.category_id == null) return [];
  const out = [];
  for (const row of rows) {
    if (row.type !== "expense" && row.type !== "income") continue;
    const cp = counterpartyOf(row);
    const best = findRule(normalize(cp), cp, rules);
    if (!best || best.merchant_normalized !== key) continue;
    if (own.type != null && own.type !== row.type) continue;
    if (row.category_id === own.category_id) continue;
    out.push({ ...row, new_category_id: own.category_id });
  }
  return out;
}

module.exports = { selectMatches };
