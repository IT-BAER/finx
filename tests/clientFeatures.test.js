const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  HEADER,
  parseFeatures,
  clientFeatures,
  hidesTransfers,
  transferVisibilityClause,
} = require("../middleware/clientFeatures");

test("parseFeatures trims and lowercases tokens", () => {
  assert.deepEqual([...parseFeatures(" Transfers, x ")].sort(), ["transfers", "x"]);
});

test("parseFeatures drops garbage tokens", () => {
  const out = parseFeatures("ok,has space,bad!,,UPPER_ok," + "a".repeat(33));
  assert.deepEqual([...out].sort(), ["ok", "upper_ok"]);
});

test("parseFeatures reads at most 20 parts", () => {
  const raw = Array.from({ length: 25 }, (_, i) => `f${i}`).join(",");
  const out = parseFeatures(raw);
  assert.equal(out.size, 20);
  assert.ok(out.has("f19"));
  assert.ok(!out.has("f20"));
});

test("parseFeatures on a non-string is empty", () => {
  assert.equal(parseFeatures(undefined).size, 0);
  assert.equal(parseFeatures(["transfers"]).size, 0);
});

test("middleware sets req.clientFeatures from the header", () => {
  const req = { headers: { [HEADER]: "transfers" } };
  let called = false;
  clientFeatures(req, {}, () => {
    called = true;
  });
  assert.ok(called);
  assert.ok(req.clientFeatures.has("transfers"));
  assert.equal(hidesTransfers(req), false);
});

test("missing header hides transfers", () => {
  const req = { headers: {} };
  clientFeatures(req, {}, () => {});
  assert.equal(hidesTransfers(req), true);
  assert.equal(hidesTransfers(undefined), true);
  assert.equal(hidesTransfers({}), true);
});

test("transferVisibilityClause", () => {
  const old = { clientFeatures: new Set() };
  const neu = { clientFeatures: new Set(["transfers"]) };
  assert.equal(transferVisibilityClause(old), " AND t.type <> 'transfer'");
  assert.equal(transferVisibilityClause(old, ""), " AND type <> 'transfer'");
  assert.equal(transferVisibilityClause(old, "tx"), " AND tx.type <> 'transfer'");
  assert.equal(transferVisibilityClause(neu), "");
});
