/**
 * Account filter predicate (app SourceFilter semantics): the own account is the source of an
 * expense (matched by id) and the target of an income (matched by lowercased name); a transfer
 * matches on either side.
 */
export function matchesAccountFilter(tx, selectedIds, selectedNamesLower) {
  const type = String(tx.type || "").toLowerCase();
  const bySource = tx.source_id != null && selectedIds.has(String(tx.source_id));
  const byTarget = selectedNamesLower.has(String(tx.target_name || tx.target || "").trim().toLowerCase());
  if (type === "expense") return bySource;
  if (type === "income") return byTarget;
  if (type === "transfer") return bySource || byTarget;
  return false;
}
