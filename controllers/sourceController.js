const Source = require("../models/Source");
const db = require("../config/db");
const { getAccessibleUserIds, validateAsUserId } = require("../utils/access");
const { buildBalancesQuery } = require("../utils/accountBalance");
const { openingFromCurrent } = require("../utils/accountEdit");
const { renameSource } = require("../utils/accountRename");

const ACCOUNT_COLS = "is_account, account_type, include_in_net_worth, is_archived, sort_order, opening_balance";

const toSourceDto = (r) => ({
  id: r.id,
  name: r.name,
  is_account: r.is_account,
  account_type: r.account_type,
  include_in_net_worth: r.include_in_net_worth,
  is_archived: r.is_archived,
  sort_order: r.sort_order,
  opening_balance: r.opening_balance,
});

// Create source
const createSource = async (req, res) => {
  try {
    const { name } = req.body;
    const trimmed = name != null ? String(name).trim() : "";

    if (!trimmed) {
      return res.status(400).json({ message: "Name is required" });
    }

    // Check if source already exists for this user
    const existingSource = await Source.findByNameAndUserId(req.user.id, trimmed);
    if (existingSource) {
      return res.status(200).json({
        success: true,
        source: existingSource,
      });
    }

    const source = await Source.create(req.user.id, trimmed);

    res.status(201).json({
      success: true,
      source,
    });
  } catch (err) {
    console.error("Create source error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Get all sources (mine + shared to me by default, optional asUserId)
const getSources = async (req, res) => {
  try {
    const { asUserId } = req.query;
    const validAsUserId = await validateAsUserId(req.user.id, asUserId, "all");

    if (validAsUserId) {
      const sources = await Source.findByUserId(validAsUserId);
      return res.json({
        success: true,
        sources: sources.map(toSourceDto),
      });
    }

    const accessibleUserIds = await getAccessibleUserIds(req.user.id, "all");
    const placeholders = accessibleUserIds
      .map((_, i) => `$${i + 1}`)
      .join(", ");
    const ownParam = `$${accessibleUserIds.length + 1}`;
    // Dedupe by name across accessible users (own + shared), preferring the user's own row so
    // editing/deleting keeps working; an own shadow yields to the shared account it stands for.
    const query = `
      SELECT id, name, ${ACCOUNT_COLS} FROM (
        SELECT DISTINCT ON (LOWER(TRIM(name)))
          id, TRIM(name) AS name, ${ACCOUNT_COLS}
        FROM sources
        WHERE user_id IN (${placeholders})
        ORDER BY LOWER(TRIM(name)),
          (user_id = ${ownParam} AND NOT finx_is_shadow_source(user_id, name, id)) DESC,
          (user_id = ${ownParam}), id
      ) dedup
      ORDER BY LOWER(name) ASC
    `;
    const result = await db.query(query, [...accessibleUserIds, req.user.id]);
    res.json({
      success: true,
      sources: result.rows.map(toSourceDto),
    });
  } catch (err) {
    console.error("Get sources error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Update source
const updateSource = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Name is required" });
    }

    const updatedSource = await renameSource({ sourceId: id, userId: req.user.id, name });
    if (!updatedSource) {
      return res.status(404).json({ message: "Source not found" });
    }
    if (updatedSource.conflict) {
      return res.status(409).json({ code: updatedSource.conflict, message: "Name already in use" });
    }
    res.json({
      success: true,
      source: updatedSource,
    });
  } catch (err) {
    console.error("Update source error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Delete source
const deleteSource = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if source exists and belongs to user
    const source = await Source.findById(id);
    if (!source || source.user_id !== req.user.id) {
      return res.status(404).json({ message: "Source not found" });
    }

    const deletedSource = await Source.delete(id);
    res.json({
      success: true,
      source: deletedSource,
    });
  } catch (err) {
    console.error("Delete source error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Correct an account's opening balance.
// Owner-only on purpose: a shared account has one balance, and only its owner may restate it.
const updateOpeningBalance = async (req, res) => {
  try {
    const { id } = req.params;
    const raw = req.body?.openingBalance;
    const value = typeof raw === "string" ? Number.parseFloat(raw) : raw;

    if (typeof value !== "number" || !Number.isFinite(value)) {
      return res.status(400).json({ message: "openingBalance must be a number" });
    }
    // NUMERIC(14,2): 12 integer digits. Reject out-of-range instead of letting pg throw a 500.
    if (Math.abs(value) >= 1e12) {
      return res.status(400).json({ message: "openingBalance out of range" });
    }

    const source = await Source.findById(id);
    if (!source || source.user_id !== req.user.id) {
      return res.status(404).json({ message: "Source not found" });
    }

    const result = await db.query(
      "UPDATE sources SET opening_balance = $1 WHERE id = $2 RETURNING *",
      [value.toFixed(2), id],
    );
    res.json({ success: true, source: result.rows[0] });
  } catch (err) {
    console.error("Update opening balance error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Account metadata and "current balance" (owner only). Body validated by accountUpdateSchema.
// No synced_balance in this repo, so current_balance always restates the opening balance.
const updateAccount = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body || {};
    const owned = await db.query(
      `SELECT id, finx_is_shadow_source(user_id, name, id) AS is_shadow
       FROM sources WHERE id = $1 AND user_id = $2`,
      [id, req.user.id],
    );
    if (owned.rows.length === 0) {
      return res.status(404).json({ message: "Source not found" });
    }
    // A write member's same-named copy of a shared account is not an account of its own.
    if (body.is_account === true && owned.rows[0].is_shadow) {
      return res.status(409).json({ code: "SHADOW_SOURCE", message: "This account is shared with you" });
    }

    const sets = [];
    const values = [];
    const put = (col, v) => {
      values.push(v);
      sets.push(`${col} = $${values.length}`);
    };
    for (const col of ["is_account", "account_type", "include_in_net_worth", "is_archived", "sort_order"]) {
      if (body[col] !== undefined) put(col, body[col]);
    }
    if (body.current_balance !== undefined) {
      const { text, values: qv } = buildBalancesQuery(req.user.id, { withSynced: false });
      const balances = await db.query(text, qv);
      const row = balances.rows.find((r) => Number(r.id) === id);
      // Not (yet) an account: it has no ledger rows, so net is 0.
      put("opening_balance", openingFromCurrent(body.current_balance, row ? row.net : 0).toFixed(2));
    }
    values.push(id);
    const result = sets.length === 0
      ? await db.query(`SELECT id, TRIM(name) AS name, ${ACCOUNT_COLS} FROM sources WHERE id = $1`, values)
      : await db.query(
        `UPDATE sources SET ${sets.join(", ")} WHERE id = $${values.length}
         RETURNING id, TRIM(name) AS name, ${ACCOUNT_COLS}`,
        values,
      );
    res.json({ success: true, source: toSourceDto(result.rows[0]) });
  } catch (err) {
    console.error("Update account error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Account order: sort_order = index in ids; ids the caller does not own are ignored.
const updateOrder = async (req, res) => {
  try {
    const result = await db.query(
      `UPDATE sources s SET sort_order = o.ord - 1
       FROM unnest($1::int[]) WITH ORDINALITY AS o(id, ord)
       WHERE s.id = o.id AND s.user_id = $2`,
      [req.body.ids, req.user.id],
    );
    res.json({ success: true, updated: result.rowCount });
  } catch (err) {
    console.error("Update source order error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = {
  updateAccount,
  updateOrder,
  createSource,
  getSources,
  updateSource,
  updateOpeningBalance,
  deleteSource,
};
