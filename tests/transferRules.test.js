const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  isTransfer,
  validateTransfer,
  transferWriteConflict,
  reportFields,
  accountSides,
} = require("../utils/transferRules");

test("isTransfer is case and space insensitive", () => {
  assert.equal(isTransfer("transfer"), true);
  assert.equal(isTransfer(" Transfer "), true);
  assert.equal(isTransfer("expense"), false);
  assert.equal(isTransfer(null), false);
});

test("validateTransfer ignores income and expense", () => {
  assert.equal(validateTransfer({ type: "expense", source: null, target: null }), null);
  assert.equal(validateTransfer({ type: "income", source: "A", target: "A" }), null);
});

test("validateTransfer requires both sides", () => {
  const missingTarget = validateTransfer({ type: "transfer", source: "Checking", target: null });
  assert.deepEqual(
    { status: missingTarget.status, code: missingTarget.code },
    { status: 400, code: "TRANSFER_ACCOUNTS_REQUIRED" },
  );
  assert.equal(validateTransfer({ type: "transfer", source: "  ", target: "Savings" }).code, "TRANSFER_ACCOUNTS_REQUIRED");
  assert.equal(validateTransfer({ type: "transfer" }).code, "TRANSFER_ACCOUNTS_REQUIRED");
  assert.equal(typeof missingTarget.error, "string");
});

test("validateTransfer rejects the same account by trimmed lowercase name", () => {
  const r = validateTransfer({ type: "transfer", source: "Cash", target: " cash " });
  assert.deepEqual({ status: r.status, code: r.code }, { status: 400, code: "TRANSFER_SAME_ACCOUNT" });
});

test("validateTransfer accepts two different accounts", () => {
  assert.equal(validateTransfer({ type: "transfer", source: "Checking", target: "Savings" }), null);
});

test("transferWriteConflict blocks clients without the transfers feature", () => {
  const conflict = transferWriteConflict({ hidesTransfers: true, storedType: "transfer", newType: undefined });
  assert.deepEqual({ status: conflict.status, code: conflict.code }, { status: 409, code: "TRANSFER_REQUIRES_UPDATE" });
  assert.equal(
    transferWriteConflict({ hidesTransfers: true, storedType: null, newType: "transfer" }).code,
    "TRANSFER_REQUIRES_UPDATE",
  );
  assert.equal(
    transferWriteConflict({ hidesTransfers: true, storedType: "income", newType: "transfer" }).code,
    "TRANSFER_REQUIRES_UPDATE",
  );
});

test("transferWriteConflict allows non-transfer writes and new clients", () => {
  assert.equal(transferWriteConflict({ hidesTransfers: true, storedType: "income", newType: "expense" }), null);
  assert.equal(transferWriteConflict({ hidesTransfers: false, storedType: "transfer", newType: "transfer" }), null);
  assert.equal(transferWriteConflict({ hidesTransfers: true, storedType: null, newType: "expense" }), null);
});

test("reportFields forces category null and exclude false for transfers", () => {
  assert.deepEqual(reportFields({ type: "transfer", categoryId: 9, excludeFromReports: true }), {
    categoryId: null,
    excludeFromReports: false,
  });
});

test("reportFields keeps the values for income and expense", () => {
  assert.deepEqual(reportFields({ type: "expense", categoryId: 9, excludeFromReports: true }), {
    categoryId: 9,
    excludeFromReports: true,
  });
  assert.deepEqual(reportFields({ type: "income", categoryId: null, excludeFromReports: undefined }), {
    categoryId: null,
    excludeFromReports: undefined,
  });
});

test("accountSides names the account side per type", () => {
  assert.deepEqual(accountSides("expense"), { source: true, target: false });
  assert.deepEqual(accountSides("income"), { source: false, target: true });
  assert.deepEqual(accountSides("transfer"), { source: true, target: true });
  assert.deepEqual(accountSides("other"), { source: false, target: false });
});
