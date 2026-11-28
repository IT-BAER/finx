const { test } = require("node:test");
const assert = require("node:assert/strict");
const { findMirrorOwner } = require("../utils/transactionMirror");

// Transfers move money between own accounts; they never get a mirrored row on a sharer's ledger.
test("findMirrorOwner returns null for a transfer without querying", async () => {
  const r = await findMirrorOwner(1, { type: "transfer", sourceName: "Checking", targetName: "Joint" });
  assert.equal(r, null);
});
