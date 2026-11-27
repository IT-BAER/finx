const logger = require("../utils/logger");
const db = require("../config/db");
const cache = require("../services/cache");
const { getUsersSharedWithOwner } = require("../utils/access");

// Re-categorise own expense/income rows and the cross-user mirrors of them in one DB transaction.
const bulkCategory = async (req, res) => {
  const { ids, category_id } = req.body;
  const me = req.user.id;
  const client = await db.pool.connect();
  let updatedIds;
  let mirrorOwners;
  try {
    await client.query("BEGIN");
    const cat = await client.query("SELECT 1 FROM categories WHERE id = $1", [category_id]);
    if (cat.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Category not found" });
    }
    const own = await client.query(
      `UPDATE transactions SET category_id = $2
       WHERE id = ANY($1::int[]) AND user_id = $3 AND type IN ('expense','income')
       RETURNING id`,
      [ids, category_id, me],
    );
    updatedIds = own.rows.map((r) => r.id);
    mirrorOwners = [];
    if (updatedIds.length > 0) {
      const mirrors = await client.query(
        `UPDATE transactions SET category_id = $2
         WHERE mirrored_from_transaction_id = ANY($1::int[])
         RETURNING user_id`,
        [updatedIds, category_id],
      );
      mirrorOwners = [...new Set(mirrors.rows.map((r) => Number(r.user_id)))];
    }
    await client.query("COMMIT");
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) { }
    logger.error("Bulk category error:", err.message);
    return res.status(500).json({ message: "Server error" });
  } finally {
    client.release();
  }

  res.json({ success: true, updated: updatedIds.length });
  if (updatedIds.length === 0) return;

  const sse = req.app.get("sse");
  for (const ownerId of [Number(me), ...mirrorOwners.filter((u) => u !== Number(me))]) {
    try {
      await cache.invalidateDashboard(ownerId);
    } catch (cacheErr) {
      logger.warn("Cache invalidation failed:", cacheErr?.message);
    }
    try {
      if (sse) {
        const payload = { type: "transaction:update", ownerId, at: Date.now() };
        sse.broadcastToUser(ownerId, payload);
        const shared = await getUsersSharedWithOwner(ownerId);
        if (shared && shared.length) sse.broadcastToUsers(shared, payload);
      }
    } catch (e) { }
  }
};

module.exports = { bulkCategory };
