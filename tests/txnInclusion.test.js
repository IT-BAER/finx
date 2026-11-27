const { test } = require("node:test");
const assert = require("node:assert/strict");
const { incomePred, expensePred, signedNetExpr } = require("../utils/txnInclusion");

test("predicates with alias t", () => {
  assert.equal(incomePred(), "(t.type = 'income' AND t.exclude_from_reports = FALSE)");
  assert.equal(expensePred("t"), "(t.type = 'expense' AND t.exclude_from_reports = FALSE)");
  assert.equal(
    signedNetExpr("t"),
    "(CASE WHEN (t.type = 'income' AND t.exclude_from_reports = FALSE) THEN t.amount " +
      "WHEN (t.type = 'expense' AND t.exclude_from_reports = FALSE) THEN -t.amount ELSE 0 END)",
  );
});

test("predicates without alias", () => {
  assert.equal(incomePred(""), "(type = 'income' AND exclude_from_reports = FALSE)");
  assert.equal(expensePred(""), "(type = 'expense' AND exclude_from_reports = FALSE)");
  assert.equal(
    signedNetExpr(""),
    "(CASE WHEN (type = 'income' AND exclude_from_reports = FALSE) THEN amount " +
      "WHEN (type = 'expense' AND exclude_from_reports = FALSE) THEN -amount ELSE 0 END)",
  );
});
