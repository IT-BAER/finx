const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mergeCategoryLinks } = require("../utils/categoryTree");

const M = 10;
const K = 20;
const entries = (m) => [...m.entries()].sort((a, b) => a[0] - b[0]);

test("children of the merged category move under the kept one", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[1, M]]), M, K)), [[1, K]]);
});

test("merged category's own parent is adopted when the kept one is free", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[M, 5]]), M, K)), [[K, 5]]);
});

test("links between the two vanish, no self link", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[M, K], [1, M]]), M, K)), [[1, K]]);
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[K, M], [1, M]]), M, K)), [[1, K]]);
});

test("kept child of P: merged children are lifted to top level, no depth 2", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[K, 5], [1, M]]), M, K)), [[K, 5]]);
});

test("kept parent: merged category's parent is not adopted, kept children stay", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[M, 5], [2, K]]), M, K)), [[2, K]]);
});

test("kept link wins over the merged one", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[M, 5], [K, 6]]), M, K)), [[K, 6]]);
});

test("unrelated links are untouched", () => {
  assert.deepEqual(entries(mergeCategoryLinks(new Map([[3, 4], [1, M]]), M, K)), [[1, K], [3, 4]]);
});
