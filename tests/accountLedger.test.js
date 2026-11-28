const { test } = require("node:test");
const assert = require("node:assert/strict");
const fixtures = require("./fixtures/ledger-fixtures.json");
const { accountDelta, DELTA_SQL, TOUCH_SQL, cumulateTrend, lastMonths } = require("../utils/accountLedger");

for (const c of fixtures.deltaCases) {
  test(`accountDelta: ${c.name}`, () => {
    assert.equal(accountDelta(c.txn, c.account), c.delta);
  });
}

test("accountDelta with a blank account is 0", () => {
  assert.equal(accountDelta({ type: "expense", amount: 5, source_name: "", target_name: "x" }, "  "), 0);
});

test("fixture ledger balances follow from accountDelta", () => {
  const { accounts, txns, balances } = fixtures.ledger;
  for (const a of accounts) {
    const sum = txns.reduce((s, t) => s + accountDelta(t, a.name), a.opening);
    assert.equal(sum, balances[a.name], a.name);
  }
});

test("cumulateTrend over monthly nets built with accountDelta", () => {
  const { accounts, txns, trend } = fixtures.ledger;
  const withIds = accounts.map((a, i) => ({ id: i + 1, opening: a.opening, include: a.include, name: a.name }));
  const nets = new Map();
  for (const a of withIds) {
    for (const t of txns) {
      const d = accountDelta(t, a.name);
      if (!d) continue;
      const key = `${a.id}|${t.date.slice(0, 7)}`;
      nets.set(key, (nets.get(key) || 0) + d);
    }
  }
  const monthlyNets = [...nets].map(([k, net]) => {
    const [id, month] = k.split("|");
    return { account_id: Number(id), month, net };
  });
  assert.deepEqual(cumulateTrend(withIds, monthlyNets, trend.months), trend.values);
});

test("lastMonths", () => {
  assert.deepEqual(lastMonths(3, new Date("2026-01-15")), ["2025-11", "2025-12", "2026-01"]);
});

test("SQL fragments use the documented aliases", () => {
  for (const s of [DELTA_SQL, TOUCH_SQL]) {
    assert.match(s, /ts\.name/);
    assert.match(s, /tt\.name/);
    assert.match(s, /sc\.account_lower/);
  }
});
