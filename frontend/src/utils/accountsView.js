// Pure view helpers for the Accounts page, the net worth card and the balance trend chart.
import { accountDelta } from "./txnInclusion";

/** SVG line + area paths for a sparkline; null when there are fewer than two points. */
export function sparklinePaths(values, { width = 120, height = 40, padding = 2 } = {}) {
  if (!Array.isArray(values) || values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = padding + (i / (values.length - 1)) * (width - 2 * padding);
    const y = height - padding - ((v - min) / range) * (height - 2 * padding);
    return `${round(x)},${round(y)}`;
  });
  const line = `M ${pts.join(" L ")}`;
  const area = `M ${padding},${height - padding} L ${pts.join(" L ")} L ${width - padding},${height - padding} Z`;
  return { line, area };
}

const round = (n) => Math.round(n * 100) / 100;

const byOrderThenName = (a, b) =>
  (a.sortOrder || 0) - (b.sortOrder || 0) ||
  String(a.name || "").toLowerCase().localeCompare(String(b.name || "").toLowerCase());

/** Balances rows -> own active (by sort order, name), shared active, archived (own first). */
export function splitAccounts(balances) {
  const rows = balances || [];
  const active = rows.filter((b) => !b.isShared && !b.isArchived).sort(byOrderThenName);
  const shared = rows.filter((b) => b.isShared && !b.isArchived);
  const archived = [
    ...rows.filter((b) => !b.isShared && b.isArchived).sort(byOrderThenName),
    ...rows.filter((b) => b.isShared && b.isArchived),
  ];
  return { active, shared, archived };
}

/** Moves the id at `index` by `dir` (-1 up, +1 down); out-of-range moves return the same order. */
export function moveInOrder(ids, index, dir) {
  const to = index + dir;
  if (index < 0 || index >= ids.length || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/**
 * Patch for the archive switch. Archiving at balance 0 also clears include_in_net_worth; at a
 * non-zero balance the user is asked "Keep in net worth?" first (keep = undefined means not asked yet).
 */
export function archivePatch(account, archive, keep) {
  if (!archive) return { ask: false, patch: { is_archived: false } };
  const balance = Number(account?.balance) || 0;
  if (balance !== 0 && keep === undefined) return { ask: true, patch: null };
  if (balance !== 0 && keep) return { ask: false, patch: { is_archived: true } };
  return { ask: false, patch: { is_archived: true, include_in_net_worth: false } };
}

function toDate(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.slice(0, 10).split("-").map((v) => parseInt(v, 10));
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

/**
 * Balance of each account at each bucket end: openingBalance + sum of accountDelta over rows
 * dated on or before the end. skipIncome drops income rows (income tracking disabled).
 */
export function balanceSeries(txns, accounts, bucketEnds, { skipIncome = false } = {}) {
  const rows = (txns || [])
    .filter((t) => !(skipIncome && String(t.type || "").toLowerCase() === "income"))
    .map((t) => ({ t, d: toDate(t.date) }));
  return (accounts || []).map((a) => {
    const opening = Number(a.openingBalance) || 0;
    const series = bucketEnds.map((end) =>
      round(rows.reduce((s, { t, d }) => (d <= end ? s + accountDelta(t, a.name) : s), opening)),
    );
    return { id: a.id, name: a.name, series };
  });
}
