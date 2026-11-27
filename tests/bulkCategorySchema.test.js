const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bulkCategorySchema } = require("../middleware/validation/bulkCategorySchema");

test("accepts ids and category_id", () => {
  assert.equal(bulkCategorySchema.safeParse({ ids: [1, 2], category_id: 3 }).success, true);
});
test("rejects empty ids", () => {
  assert.equal(bulkCategorySchema.safeParse({ ids: [], category_id: 3 }).success, false);
});
test("rejects more than 500 ids", () => {
  const ids = Array.from({ length: 501 }, (_, i) => i + 1);
  assert.equal(bulkCategorySchema.safeParse({ ids, category_id: 3 }).success, false);
  assert.equal(bulkCategorySchema.safeParse({ ids: ids.slice(1), category_id: 3 }).success, true);
});
test("rejects missing, null or non-positive category_id", () => {
  assert.equal(bulkCategorySchema.safeParse({ ids: [1] }).success, false);
  assert.equal(bulkCategorySchema.safeParse({ ids: [1], category_id: null }).success, false);
  assert.equal(bulkCategorySchema.safeParse({ ids: [1], category_id: 0 }).success, false);
});
test("rejects non-integer ids", () => {
  assert.equal(bulkCategorySchema.safeParse({ ids: ["1"], category_id: 3 }).success, false);
});
