const { test } = require("node:test");
const assert = require("node:assert/strict");
const vectors = require("./fixtures/matcher-vectors.json");
const { normalize, findRule, counterpartyOf } = require("../utils/merchantMatcher");

test("normalize vectors", () => {
  for (const [raw, expected] of vectors.normalize) assert.equal(normalize(raw), expected, String(raw));
});

test("normalize length caps", () => {
  assert.equal(normalize("Vendor " + "x".repeat(200)).length, vectors.normalizeLength[0][1]);
  assert.equal(normalize("a".repeat(99) + " " + "b".repeat(50)).length, vectors.normalizeLength[1][1]);
});

test("findRule vectors", () => {
  for (const v of vectors.findRule) {
    const rules = v.rules.map((k) => ({ merchant_normalized: k }));
    const got = findRule(v.key, v.haystack, rules);
    assert.equal(got ? got.merchant_normalized : null, v.expect, v.haystack);
  }
});

// Kotlin/Java: \w is ASCII-only, \b treats letters and digits (umlauts included) as word chars.
test("normalize umlaut vectors follow Java \b semantics", () => {
  assert.equal(normalize("Bäckerei Müller GmbH #77"), "bäckerei müller");
  assert.equal(normalize("Café 12345 Berlin"), "café berlin");
  // no boundary between a letter and a digit, so the digit run stays
  assert.equal(normalize("Café12345 Berlin"), "café12345 berlin");
  assert.equal(normalize("Äpos Shop"), "äpos shop");
  assert.equal(normalize("Shop pos"), "shop");
});

test("counterpartyOf", () => {
  assert.equal(counterpartyOf({ type: "expense", target_name: "T", source_name: "S" }), "T");
  assert.equal(counterpartyOf({ type: "income", target_name: "T", source_name: "S" }), "S");
  assert.equal(counterpartyOf({ type: "transfer", target_name: "T", source_name: "S" }), "");
});
