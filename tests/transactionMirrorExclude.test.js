const { test } = require("node:test");
const assert = require("node:assert/strict");

const dbPath = require.resolve("../config/db");
const calls = [];
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query: async (text) => {
      if (/FROM sharing_permissions/.test(text)) {
        return { rows: [{ owner_user_id: 2, permission_level: "read_write", source_filter: null, source_id: 9, source_name: "Joint" }] };
      }
      if (/mirrored_from_transaction_id = \$1/.test(text)) return { rows: [] };
      if (/FROM categories|FROM sources|FROM targets/.test(text)) return { rows: [{ id: 5 }] };
      return { rows: [] };
    },
  },
};
const Transaction = require("../models/Transaction");
Transaction.create = async (...args) => {
  calls.push(args);
  return { id: 99 };
};
const { createMirror } = require("../utils/transactionMirror");

const names = { categoryName: "Food", sourceName: "Checking", targetName: "Joint" };
const base = { id: 1, user_id: 1, type: "expense", amount: 12, description: "d", date: "2026-11-01" };

test("mirror copies exclude_from_reports from the original", async () => {
  calls.length = 0;
  await createMirror({ ...base, exclude_from_reports: true }, names);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][10], true);
});

test("mirror of an included original stays included", async () => {
  calls.length = 0;
  await createMirror({ ...base, exclude_from_reports: false }, names);
  assert.equal(calls[0][10], false);
});
