const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createTransactionSchema, updateTransactionSchema } = require("../middleware/validation/schemas");

// Android sends absent optional ids as explicit JSON null.
const body = { amount: 200, type: "income", description: "", date: "2026-10-17", source: "Papa", target: "Bruno" };

test("createTransactionSchema accepts null category_id", () => {
  assert.equal(createTransactionSchema.safeParse({ ...body, category_id: null }).success, true);
});

test("createTransactionSchema accepts absent or numeric category_id", () => {
  assert.equal(createTransactionSchema.safeParse(body).success, true);
  assert.equal(createTransactionSchema.safeParse({ ...body, category_id: 5 }).success, true);
});

test("createTransactionSchema still rejects a non-id category_id", () => {
  assert.equal(createTransactionSchema.safeParse({ ...body, category_id: "abc" }).success, false);
});

test("updateTransactionSchema accepts null category_id", () => {
  assert.equal(updateTransactionSchema.safeParse({ category_id: null }).success, true);
});

test("createTransactionSchema accepts the transfer type", () => {
  const r = createTransactionSchema.safeParse({ ...body, type: "transfer", source: "Checking", target: "Savings" });
  assert.equal(r.success, true);
  assert.equal(r.data.type, "transfer");
});

test("createTransactionSchema keeps exclude_from_reports and rejects non-booleans", () => {
  const r = createTransactionSchema.safeParse({ ...body, exclude_from_reports: true });
  assert.equal(r.success, true);
  assert.equal(r.data.exclude_from_reports, true);
  assert.equal(createTransactionSchema.safeParse({ ...body, exclude_from_reports: "yes" }).success, false);
});

test("updateTransactionSchema leaves exclude_from_reports absent when not sent", () => {
  const r = updateTransactionSchema.safeParse({ amount: 5 });
  assert.equal(r.success, true);
  assert.equal(Object.prototype.hasOwnProperty.call(r.data, "exclude_from_reports"), false);
  const s = updateTransactionSchema.safeParse({ exclude_from_reports: false });
  assert.equal(s.success, true);
  assert.equal(s.data.exclude_from_reports, false);
});
