// Rules page helpers. POST /transactions/bulk-category accepts at most 500 ids per call.
export const BULK_CHUNK = 500;

export function chunkIds(ids, size = BULK_CHUNK) {
  const out = [];
  for (let i = 0; i < (ids || []).length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** Rules whose keyword or category name contains the query (case-insensitive). */
export function filterRules(rules, query, categoryNames) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return rules || [];
  return (rules || []).filter((r) => {
    const cat = categoryNames?.get(r.category_id) || "";
    return String(r.merchant_normalized || "").includes(q) || cat.toLowerCase().includes(q);
  });
}
