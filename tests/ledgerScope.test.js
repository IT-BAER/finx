const test = require("node:test");
const assert = require("node:assert");
const { ledgerVisibleClause, ledgerAccountFilterClause, ledgerOwnerClause, LEDGER_SCOPE_CTE } = require("../utils/ledgerScope");

test("visible clause matches member rows by source name or income/transfer target name", () => {
  const c = ledgerVisibleClause();
  assert.ok(c.includes("FROM ledger_scope ls"));
  assert.ok(c.includes("ls.member_id = t.user_id"));
  assert.ok(c.includes("LOWER(TRIM(s.name)) = ls.account_lower"));
  assert.ok(c.includes("LOWER(TRIM(tg.name)) = ls.account_lower AND t.type IN ('income', 'transfer')"));
  assert.ok(!c.includes("account_id = ANY"));
});

test("visible clause honours custom aliases", () => {
  const c = ledgerVisibleClause({ t: "x", s: "xs", tg: "xt" });
  assert.ok(c.includes("ls.member_id = x.user_id"));
  assert.ok(c.includes("LOWER(TRIM(xs.name))"));
  assert.ok(c.includes("LOWER(TRIM(xt.name))"));
  assert.ok(c.includes("x.type IN ('income', 'transfer')"));
  assert.ok(!/\bt\.user_id/.test(c));
});

test("account filter binds the selected ids as one int array at the given index", () => {
  const c = ledgerAccountFilterClause(7);
  assert.ok(c.includes("ls.account_id = ANY($7::int[])"));
  assert.strictEqual((c.match(/\$\d+/g) || []).length, 1);
  assert.ok(c.includes("ls.member_id = t.user_id"));
  assert.ok(c.includes("t.type IN ('income', 'transfer')"));
});

test("scope CTE calls the SQL function with the requester param", () => {
  assert.strictEqual(LEDGER_SCOPE_CTE(1), "ledger_scope AS (SELECT * FROM finx_ledger_scope($1::int))");
});

test("owner clause keeps member rows on accounts owned by the given user", () => {
  const c = ledgerOwnerClause(4);
  assert.ok(c.includes("ls.owner_id = $4::int"));
  assert.strictEqual((c.match(/\$\d+/g) || []).length, 1);
  assert.ok(c.includes("ls.member_id = t.user_id"));
  assert.ok(c.includes("t.type IN ('income', 'transfer')"));
});
