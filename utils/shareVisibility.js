/**
 * Row visibility through a direct share (owner -> requester), in SQL so the list,
 * its count and its totals use one WHERE. Callers join targets AS <tg> on <t>.
 */

/** Allowed source ids of a share's source_filter; null = no filter (all rows). */
function parseShareFilterIds(raw) {
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  // Only int4 values can be source ids (and bind to ::int[] without an overflow error).
  return parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && Math.abs(n) <= 2147483647);
}

/**
 * Own rows, rows of owners sharing without a filter, and rows of filtered owners
 * whose source id is allowed (or, for income/transfer, whose target name equals an
 * allowed source name). Target ids live in another table and never match the filter.
 */
function buildShareVisibilityClause(perms, startIndex, { requesterIndex, requesterId = null, t = "t", tg = "tg" }) {
  const byOwner = new Map();
  for (const p of perms || []) {
    const owner = Number(p.owner_user_id);
    if (!Number.isInteger(owner) || (requesterId != null && owner === Number(requesterId))) continue;
    byOwner.delete(owner);
    byOwner.set(owner, parseShareFilterIds(p.source_filter));
  }
  const unfiltered = [...byOwner].filter(([, ids]) => ids === null).map(([owner]) => owner);
  const values = [unfiltered];
  const parts = [`${t}.user_id = $${requesterIndex}`, `${t}.user_id = ANY($${startIndex}::int[])`];
  let i = startIndex + 1;
  for (const [owner, ids] of byOwner) {
    if (ids === null) continue;
    const o = `$${i}`;
    const a = `$${i + 1}::int[]`;
    parts.push(`(${t}.user_id = ${o} AND (
        ${t}.source_id = ANY(${a})
        OR (${t}.type IN ('income', 'transfer') AND LOWER(TRIM(${tg}.name)) IN (
          SELECT LOWER(TRIM(so.name)) FROM sources so
          WHERE so.user_id = ${o} AND so.id = ANY(${a}) AND TRIM(so.name) <> ''))))`);
    values.push(owner, ids);
    i += 2;
  }
  return { clause: `(${parts.join(" OR ")})`, values, nextIndex: i };
}

/** Visible only through the shared-account ledger: not own and not admitted by a share. */
function isLedgerOnly(row, requesterId) {
  return Number(row.user_id) !== Number(requesterId) && row.share_visible !== true;
}

/**
 * Same rule in JS for one row, with `meta` from getSharingPermissionMeta: no filter admits all;
 * else an allowed source id, or an income/transfer whose target name is an allowed source name.
 */
function shareFilterAdmits(meta, { source_id, type, target_name }) {
  const nums = meta?.allowedSourceIdsNum || [];
  const strs = meta?.allowedSourceIdsStr || [];
  const names = meta?.allowedSourceNamesLower || [];
  if (nums.length === 0 && strs.length === 0) return true;
  if (source_id != null && (nums.includes(Number(source_id)) || strs.includes(String(source_id)))) return true;
  if (!["income", "transfer"].includes(String(type).toLowerCase())) return false;
  const tname = String(target_name || "").trim().toLowerCase();
  return tname !== "" && names.includes(tname);
}

module.exports = { parseShareFilterIds, buildShareVisibilityClause, isLedgerOnly, shareFilterAdmits };
