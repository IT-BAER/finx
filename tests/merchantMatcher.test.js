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
// "Café12345": no boundary between a letter and a digit, so the digit run stays.
test("normalize umlaut vectors follow Java \b semantics", () => {
  for (const [raw, expected] of vectors.normalizeUnicode) assert.equal(normalize(raw), expected, raw);
});

test("counterpartyOf", () => {
  assert.equal(counterpartyOf({ type: "expense", target_name: "T", source_name: "S" }), "T");
  assert.equal(counterpartyOf({ type: "income", target_name: "T", source_name: "S" }), "S");
  assert.equal(counterpartyOf({ type: "transfer", target_name: "T", source_name: "S" }), "");
});
