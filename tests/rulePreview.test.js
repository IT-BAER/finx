const { test } = require("node:test");
const assert = require("node:assert/strict");
const { selectMatches } = require("../utils/rulePreview");

const rule = (k, category_id, type = null) => ({ merchant_normalized: k, category_id, type });
const row = (id, type, name, category_id = null) => ({
  id, type, category_id,
  target_name: type === "expense" ? name : "Checking",
  source_name: type === "income" ? name : "Checking",
});

test("keeps rows owned by the key and adds new_category_id", () => {
  const rules = [rule("steam", 1)];
  const out = selectMatches([row(1, "expense", "Steam")], rules, "steam");
  assert.equal(out.length, 1);
  assert.equal(out[0].new_category_id, 1);
});

test("skips rows already in the rule category", () => {
  assert.equal(selectMatches([row(1, "expense", "Steam", 1)], [rule("steam", 1)], "steam").length, 0);
});

test("skips transfers", () => {
  const t = { id: 1, type: "transfer", category_id: null, target_name: "Steam", source_name: "Steam" };
  assert.equal(selectMatches([t], [rule("steam", 1)], "steam").length, 0);
});

test("rule type filter", () => {
  const rules = [rule("steam", 1, "expense")];
  const out = selectMatches([row(1, "expense", "Steam"), row(2, "income", "Steam")], rules, "steam");
  assert.deepEqual(out.map((r) => r.id), [1]);
});

test("longest keyword owns the row", () => {
  const rules = [rule("steam", 1), rule("steam games", 2)];
  const rows = [row(1, "expense", "STEAM GAMES STORE"), row(2, "expense", "Steam")];
  assert.deepEqual(selectMatches(rows, rules, "steam").map((r) => r.id), [2]);
  assert.deepEqual(selectMatches(rows, rules, "steam games").map((r) => r.id), [1]);
});

test("null category on the rule matches nothing", () => {
  assert.equal(selectMatches([row(1, "expense", "Steam")], [rule("steam", null)], "steam").length, 0);
});

test("preserves input order", () => {
  const rows = [row(5, "expense", "Steam"), row(3, "expense", "Steam")];
  assert.deepEqual(selectMatches(rows, [rule("steam", 1)], "steam").map((r) => r.id), [5, 3]);
});
