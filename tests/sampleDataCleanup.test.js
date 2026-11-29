const { test } = require("node:test");
const assert = require("node:assert/strict");
const cleanupSampleData = require("../scripts/cleanup-sample-data");

function fakePool({ failOn } = {}) {
  const calls = [];
  let releases = 0;
  const client = {
    query: async (sql) => {
      calls.push(sql.replace(/\s+/g, " ").trim());
      if (failOn && sql.includes(failOn)) throw new Error("boom");
      return { rows: [], rowCount: 0 };
    },
    release: () => { releases++; },
  };
  return { pool: { connect: async () => client, end: () => { throw new Error("must not end the shared pool"); } }, calls, releases: () => releases };
}

test("cleanup deletes every sample row in one transaction, transactions first", async () => {
  const f = fakePool();
  await cleanupSampleData(f.pool);
  assert.deepEqual(f.calls, [
    "BEGIN",
    "DELETE FROM transactions WHERE is_sample = true",
    "DELETE FROM categories WHERE is_sample = true",
    "DELETE FROM sources WHERE is_sample = true",
    "DELETE FROM targets WHERE is_sample = true",
    "COMMIT",
  ]);
  assert.equal(f.releases(), 1);
});

test("cleanup can run again in the same process", async () => {
  const f = fakePool();
  await cleanupSampleData(f.pool);
  await cleanupSampleData(f.pool);
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 2);
});

test("cleanup rolls back and rethrows so the API reports the failure", async () => {
  const f = fakePool({ failOn: "DELETE FROM categories" });
  await assert.rejects(() => cleanupSampleData(f.pool), /boom/);
  assert.equal(f.calls.at(-1), "ROLLBACK");
  assert.ok(!f.calls.includes("COMMIT"));
  assert.equal(f.releases(), 1);
});
