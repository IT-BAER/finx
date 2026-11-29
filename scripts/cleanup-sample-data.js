/**
 * Deletes every is_sample row of ALL users in one transaction (transactions first, they
 * reference the taxonomy). Uses the shared pool and never ends it: the admin API calls this
 * repeatedly in one process. Throws on failure so the caller can report it.
 */
async function cleanupSampleData(pool = require("../config/db").pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM transactions WHERE is_sample = true");
    await client.query("DELETE FROM categories WHERE is_sample = true");
    await client.query("DELETE FROM sources WHERE is_sample = true");
    await client.query("DELETE FROM targets WHERE is_sample = true");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// `npm run cleanup-db`
if (require.main === module) {
  cleanupSampleData().then(
    () => {
      console.log("Sample data cleanup completed");
      process.exit(0);
    },
    (err) => {
      console.error("Sample data cleanup failed:", err);
      process.exit(1);
    },
  );
}

module.exports = cleanupSampleData;
