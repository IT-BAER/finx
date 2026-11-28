const { test } = require("node:test");
const assert = require("node:assert/strict");

const calls = [];
require.cache[require.resolve("../config/db")] = {
  exports: {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: [{ total_income: "0", total_expenses: "0", balance: "0" }] };
    },
  },
};
require.cache[require.resolve("../utils/access")] = {
  exports: {
    getAccessibleUserIds: async () => [1],
    validateAsUserId: async () => null,
    getSharingPermissionMeta: async () => ({}),
    getUsersSharedWithOwner: async () => [],
  },
};
require.cache[require.resolve("../services/cache")] = {
  exports: { get: async () => null, set: async () => {}, dashboardKey: () => "k" },
};
require.cache[require.resolve("../models/User")] = {
  exports: { findById: async () => ({ income_tracking_disabled: false }) },
};

const { getDashboardData } = require("../controllers/transactionController");

const run = async (query) => {
  calls.length = 0;
  let body;
  const res = { json: (b) => { body = b; }, status: () => res };
  await getDashboardData({ query, user: { id: 1 }, headers: {}, get: () => undefined }, res);
  return body;
};

const txnQueries = () => calls.filter((c) => /FROM transactions|JOIN transactions/i.test(c.sql));

test("with source_ids every dashboard transaction query carries the source filter", async () => {
  const body = await run({ startDate: "2026-11-01", endDate: "2026-11-30", source_ids: "5" });
  assert.equal(body.success, true);
  const qs = txnQueries();
  assert.ok(qs.length >= 6, `expected the dashboard queries, got ${qs.length}`);
  for (const q of qs) {
    assert.match(q.sql, /source_id = ANY\(\$\d+::int\[\]\)/, q.sql.slice(0, 160));
    assert.ok(q.params.some((p) => Array.isArray(p) && p.includes(5)), q.sql.slice(0, 160));
  }
});

test("without source_ids no query carries the source filter", async () => {
  await run({ startDate: "2026-11-01", endDate: "2026-11-30" });
  for (const q of txnQueries()) assert.doesNotMatch(q.sql, /source_id = ANY/);
});
