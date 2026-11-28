const { test } = require("node:test");
const assert = require("node:assert/strict");
const { dedupeCategories } = require("../utils/categoryDedupe");

const row = (id, name, extra = {}) => ({ id, name, parent_id: null, is_parent: false, ...extra });

test("one row per name, case and spaces ignored, first-seen order kept", () => {
  const out = dedupeCategories([row(3, "Auto"), row(1, "auto "), row(2, "Bank")]);
  assert.deepEqual(out.map((r) => r.id), [1, 2]);
});

test("the same rows in any order give the same ids", () => {
  const rows = [row(9, "Food"), row(4, "Food"), row(7, "Food")];
  assert.deepEqual(dedupeCategories(rows).map((r) => r.id), [4]);
  assert.deepEqual(dedupeCategories([...rows].reverse()).map((r) => r.id), [4]);
});

test("a row the user linked as a child wins over a lower id", () => {
  const out = dedupeCategories([row(2, "Coffee"), row(8, "Coffee", { parent_id: 5 })]);
  assert.deepEqual(out, [{ id: 8, name: "Coffee", parent_id: 5 }]);
});

test("a row the user uses as a parent wins over a lower id", () => {
  const out = dedupeCategories([row(1, "Food"), row(5, "Food", { is_parent: true })]);
  assert.equal(out[0].id, 5);
});

test("blank names are dropped and is_parent is not sent", () => {
  const out = dedupeCategories([row(1, "  "), row(2, "Bank", { is_parent: true })]);
  assert.deepEqual(out, [{ id: 2, name: "Bank", parent_id: null }]);
});
