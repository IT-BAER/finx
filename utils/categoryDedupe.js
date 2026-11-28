/**
 * GET /categories lists every user's categories once per name. For a duplicate name keep the row
 * the user's parent links use (child or parent), else the lowest id: ids stay stable between
 * calls because a user's subcategory links point at one specific id.
 * rows: { id, name, parent_id, is_parent } in display order.
 */
function dedupeCategories(rows) {
  const linked = (r) => r.parent_id != null || r.is_parent === true;
  const better = (a, b) => (linked(a) !== linked(b) ? linked(a) : a.id < b.id);
  const byKey = new Map();
  for (const r of rows) {
    const key = String(r.name || "").trim().toLowerCase();
    if (!key) continue;
    const cur = byKey.get(key);
    if (!cur || better(r, cur)) byKey.set(key, r);
  }
  return [...byKey.values()].map(({ id, name, parent_id }) => ({ id, name, parent_id }));
}

module.exports = { dedupeCategories };
