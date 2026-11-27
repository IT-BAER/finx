const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getTransactionsQuerySchema } = require("../middleware/validation/schemas");

test("transactions query keeps category_ids for the parent filter", () => {
  const q = getTransactionsQuerySchema.parse({ category_ids: "4,7" });
  assert.equal(q.category_ids, "4,7");
});

test("transactions query rejects non-numeric category_ids", () => {
  assert.throws(() => getTransactionsQuerySchema.parse({ category_ids: "4;drop" }));
});
