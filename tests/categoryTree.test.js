const { test } = require("node:test");
const assert = require("node:assert/strict");
const { checkMove } = require("../utils/categoryTree");
const { categoryParentSchema } = require("../middleware/validation/categoryParentSchema");

const all = new Set([1, 2, 3, 4]);
const exists = (id) => all.has(id);

test("null parent clears the link", () => {
  assert.equal(checkMove(new Map([[1, 2]]), 1, null, exists), null);
});

test("valid move", () => {
  assert.equal(checkMove(new Map(), 1, 2, exists), null);
});

test("self parent is rejected", () => {
  assert.deepEqual(checkMove(new Map(), 1, 1, exists), { status: 400, code: "CATEGORY_SELF" });
});

test("a child cannot become a parent (child-of-child)", () => {
  assert.deepEqual(checkMove(new Map([[2, 3]]), 1, 2, exists), { status: 400, code: "CATEGORY_DEPTH" });
});

test("a parent cannot become a child", () => {
  assert.deepEqual(checkMove(new Map([[2, 1]]), 1, 3, exists), { status: 400, code: "CATEGORY_DEPTH" });
});

test("unknown child or parent is 404", () => {
  const nf = { status: 404, code: "CATEGORY_NOT_FOUND" };
  assert.deepEqual(checkMove(new Map(), 9, 1, exists), nf);
  assert.deepEqual(checkMove(new Map(), 1, 9, exists), nf);
  assert.deepEqual(checkMove(new Map(), 9, null, exists), nf);
});

test("categoryParentSchema accepts a positive int or null only", () => {
  assert.equal(categoryParentSchema.safeParse({ parent_id: 3 }).success, true);
  assert.equal(categoryParentSchema.safeParse({ parent_id: null }).success, true);
  assert.equal(categoryParentSchema.safeParse({ parent_id: 0 }).success, false);
  assert.equal(categoryParentSchema.safeParse({ parent_id: "3" }).success, false);
  assert.equal(categoryParentSchema.safeParse({}).success, false);
});
