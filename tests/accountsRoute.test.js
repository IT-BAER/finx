const test = require("node:test");
const assert = require("node:assert");
const {
  accountUpdateSchema,
  sourceOrderSchema,
  netWorthQuerySchema,
  openingFromCurrent,
  netWorthTrend,
} = require("../utils/accountEdit");

test("opening = current - net, rounded to cents", () => {
  assert.strictEqual(openingFromCurrent(1234.56, -10), 1244.56);
  assert.strictEqual(openingFromCurrent(500, 30), 470);
  assert.strictEqual(openingFromCurrent(0.3, 0.1), 0.2);
  assert.strictEqual(openingFromCurrent(-100, "-0.005"), -99.99);
});

test("account body accepts every field and rejects unknown types and ranges", () => {
  const ok = accountUpdateSchema.parse({
    is_account: true, account_type: "savings", include_in_net_worth: false,
    is_archived: true, sort_order: 3, current_balance: -12.5,
  });
  assert.strictEqual(ok.account_type, "savings");
  assert.deepStrictEqual(accountUpdateSchema.parse({}), {});
  for (const bad of [
    { account_type: "crypto" }, { sort_order: -1 }, { sort_order: 10001 }, { sort_order: 1.5 },
    { current_balance: "12" }, { current_balance: 1e12 }, { is_account: "yes" }, { foo: 1 },
  ]) {
    assert.strictEqual(accountUpdateSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("order body is a list of at most 500 positive ints", () => {
  assert.deepStrictEqual(sourceOrderSchema.parse({ ids: [3, 1, 2] }).ids, [3, 1, 2]);
  assert.strictEqual(sourceOrderSchema.safeParse({ ids: Array.from({ length: 501 }, (_, i) => i + 1) }).success, false);
  assert.strictEqual(sourceOrderSchema.safeParse({ ids: [0] }).success, false);
  assert.strictEqual(sourceOrderSchema.safeParse({ ids: "1,2" }).success, false);
});

test("net-worth months default 12, range 1..36", () => {
  assert.strictEqual(netWorthQuerySchema.parse({}).months, 12);
  assert.strictEqual(netWorthQuerySchema.parse({ months: "3" }).months, 3);
  for (const m of ["0", "37", "x", "2.5"]) {
    assert.strictEqual(netWorthQuerySchema.safeParse({ months: m }).success, false, m);
  }
});

test("trend uses own included accounts and ends at the displayed net worth", () => {
  const balances = [
    { id: 1, openingBalance: 100, balance: 130, includeInNetWorth: true, isShared: false },
    { id: 2, openingBalance: 0, balance: 999, includeInNetWorth: true, isShared: true },
    { id: 3, openingBalance: 50, balance: 50, includeInNetWorth: false, isShared: false },
  ];
  const rows = [
    { account_id: 1, month: "2026-10", net: "10" },
    { account_id: 1, month: "2026-11", net: "20" },
    { account_id: 2, month: "2026-11", net: "5" },
  ];
  const out = netWorthTrend(balances, rows, ["2026-09", "2026-10", "2026-11"], 130);
  assert.deepStrictEqual(out, [
    { month: "2026-09", value: 100 },
    { month: "2026-10", value: 110 },
    { month: "2026-11", value: 130 },
  ]);
  // A synced balance has no history: only the last point takes the displayed figure.
  const synced = netWorthTrend(balances, rows, ["2026-10", "2026-11"], 42);
  assert.deepStrictEqual(synced.map((p) => p.value), [110, 42]);
});

test("account id param must be a positive integer string", () => {
  const { accountIdParamSchema } = require("../utils/accountEdit");
  assert.strictEqual(accountIdParamSchema.parse({ id: "12" }).id, 12);
  for (const id of ["abc", "-1", "1.5", ""]) {
    assert.strictEqual(accountIdParamSchema.safeParse({ id }).success, false, id);
  }
});
test("synced account: past months use the implied opening (synced balance minus total net)", () => {
  const balances = [
    { id: 1, openingBalance: 0, net: 30, balance: 500, isSynced: true, syncedBalance: 500, includeInNetWorth: true, isShared: false },
  ];
  const rows = [
    { account_id: 1, month: "2026-10", net: "10" },
    { account_id: 1, month: "2026-11", net: "20" },
  ];
  const out = netWorthTrend(balances, rows, ["2026-09", "2026-10", "2026-11"], 500);
  assert.deepStrictEqual(out.map((p) => p.value), [470, 480, 500]);
});
