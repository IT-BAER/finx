const test = require("node:test");
const assert = require("node:assert");
const {
  buildBalancesQuery,
  rowToBalance,
  sumTotal,
} = require("../utils/accountBalance");

test("query binds only the requester and walks the ledger scope", () => {
  const { text, values } = buildBalancesQuery(7);
  assert.deepStrictEqual(values, [7]);
  assert.ok(text.includes("FROM finx_ledger_scope($1)"));
  // Scope source, own-first ordering and the is_shared flag reuse the same param.
  assert.strictEqual((text.match(/\$1\b/g) || []).length, 3);
  assert.ok(!text.includes("int[]"));
  // Member rows on the account, matched by name through the ledger aliases.
  assert.ok(text.includes("JOIN transactions t ON t.user_id = sc.member_id"));
  assert.ok(text.includes("LOWER(TRIM(tt.name)) = sc.account_lower AND t.type IN ('income', 'transfer')"));
  assert.ok(text.includes("a.id IN (SELECT account_id FROM sc)"));
  assert.ok(text.includes("(a.user_id <> $1) AS is_shared"));
  assert.ok(!text.includes("LOWER(t.type) = 'income'"));
});

test("synced columns are selected as NULL when the schema lacks them", () => {
  const withSynced = buildBalancesQuery(1).text;
  assert.ok(withSynced.includes("a.synced_balance, a.synced_balance_at,"));

  const without = buildBalancesQuery(1, { withSynced: false }).text;
  assert.ok(!without.includes("a.synced_balance,"));
  assert.ok(without.includes("NULL::numeric AS synced_balance"));
  assert.ok(without.includes("NULL::timestamptz AS synced_balance_at"));
});

const base = {
  id: 3,
  name: "Bank",
  user_id: 7,
  opening_balance: "1000.00",
  synced_balance: null,
  synced_balance_at: null,
  net: "-250.50",
  account_type: "savings",
  include_in_net_worth: true,
  is_archived: false,
  sort_order: 2,
  is_shared: false,
};

test("balance is opening plus net when nothing is synced; metadata is mapped", () => {
  const b = rowToBalance(base);
  assert.strictEqual(b.balance, 749.5);
  assert.strictEqual(b.openingBalance, 1000);
  assert.strictEqual(b.net, -250.5);
  assert.strictEqual(b.isSynced, false);
  assert.strictEqual(b.syncedAt, null);
  assert.strictEqual(b.id, 3);
  assert.strictEqual(b.sourceId, 3);
  assert.strictEqual(b.ownerUserId, 7);
  assert.strictEqual(b.accountType, "savings");
  assert.strictEqual(b.includeInNetWorth, true);
  assert.strictEqual(b.isArchived, false);
  assert.strictEqual(b.sortOrder, 2);
  assert.strictEqual(b.isShared, false);
});

test("a synced balance overrides opening plus net", () => {
  const at = "2026-08-21T10:00:00.000Z";
  const b = rowToBalance({ ...base, synced_balance: "42.13", synced_balance_at: at });
  assert.strictEqual(b.balance, 42.13);
  assert.strictEqual(b.isSynced, true);
  assert.strictEqual(b.syncedAt, at);
  assert.strictEqual(b.syncedBalance, 42.13);
  assert.strictEqual(b.syncedBalanceAt, at);
  assert.strictEqual(b.openingBalance, 1000);
  assert.strictEqual(b.net, -250.5);
});

test("a synced balance of zero is authoritative, not treated as missing", () => {
  const b = rowToBalance({ ...base, synced_balance: "0.00", synced_balance_at: "2026-08-21T10:00:00.000Z", net: "10.00" });
  assert.strictEqual(b.balance, 0);
  assert.strictEqual(b.isSynced, true);
});

test("missing numerics and metadata degrade to safe defaults", () => {
  const b = rowToBalance({ id: 1, name: "Cash", user_id: 7 });
  assert.strictEqual(b.openingBalance, 0);
  assert.strictEqual(b.net, 0);
  assert.strictEqual(b.balance, 0);
  assert.strictEqual(b.isSynced, false);
  assert.strictEqual(b.syncedBalance, null);
  assert.strictEqual(b.accountType, "bank");
  assert.strictEqual(b.includeInNetWorth, true);
  assert.strictEqual(b.isArchived, false);
  assert.strictEqual(b.sortOrder, 0);
  assert.strictEqual(b.isShared, false);
});

test("net worth sums own included accounts only, archived included", () => {
  const rows = [
    { balance: 10.5, includeInNetWorth: true, isShared: false },
    { balance: -3.25, includeInNetWorth: true, isShared: false, isArchived: true },
    { balance: 1000, includeInNetWorth: false, isShared: false },
    { balance: 500, includeInNetWorth: true, isShared: true },
    { balance: Number.NaN, includeInNetWorth: true, isShared: false },
  ];
  assert.strictEqual(sumTotal(rows), 7.25);
  assert.strictEqual(sumTotal([]), 0);
  assert.strictEqual(sumTotal(null), 0);
});
