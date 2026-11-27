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
 * whose source or target id is allowed (or, for income/transfer, whose target name
 * equals an allowed source name). The target-id match mirrors the legacy list rule.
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
        ${t}.source_id = ANY(${a}) OR ${t}.target_id = ANY(${a})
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

module.exports = { parseShareFilterIds, buildShareVisibilityClause, isLedgerOnly };
