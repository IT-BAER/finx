const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Every income/expense total goes through utils/txnInclusion.js (spec 3.2); a bare
// type = 'income' / 'expense' comparison would count transfers or excluded rows again.
const LITERAL = /type\s*=\s*'(income|expense)'/;
const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

/** Source of a top-level `const name = async (...) => {` or `function name(` up to the next top-level declaration. */
function functionSource(src, name) {
  const start = src.search(new RegExp(`^(const ${name} = |(async )?function ${name}\\()`, "m"));
  assert.ok(start >= 0, `function ${name} not found`);
  const rest = src.slice(start + 1);
  const next = rest.search(/^(const |function |async function |module\.exports|\/\*\*)/m);
  return next >= 0 ? src.slice(start, start + 1 + next) : src.slice(start);
}

test("models/Transaction.js has no bare income/expense type literal", () => {
  const src = read("models/Transaction.js");
  const hits = src.split("\n").filter((l) => LITERAL.test(l));
  assert.deepEqual(hits, []);
});

for (const name of ["getTransactions", "getDashboardData", "getNetWorth", "getSafeToSpend", "getSpendingPace"]) {
  test(`transactionController.${name} uses txnInclusion for totals`, () => {
    const body = functionSource(read("controllers/transactionController.js"), name);
    const hits = body.split("\n").filter((l) => LITERAL.test(l));
    assert.deepEqual(hits, []);
  });
}

test("safe-to-spend counts recurring rows strictly by type (no else fallthrough)", () => {
  const body = functionSource(read("controllers/transactionController.js"), "getSafeToSpend");
  assert.doesNotMatch(body, /\}\s*else\s*\{\s*upcomingRecurringIncome/);
});

test("transactionController and models import txnInclusion", () => {
  assert.match(read("controllers/transactionController.js"), /require\("\.\.\/utils\/txnInclusion"\)/);
  assert.match(read("models/Transaction.js"), /require\("\.\.\/utils\/txnInclusion"\)/);
});
