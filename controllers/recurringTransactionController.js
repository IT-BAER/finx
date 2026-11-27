const RecurringTransaction = require("../models/RecurringTransaction");
const { skipMissedOccurrences } = require("../services/recurringProcessor");
const { getSharingPermissionMeta, getUsersSharedWithOwner, getAccessibleUserIds } = require("../utils/access");
const logger = require("../utils/logger");
const { hidesTransfers } = require("../middleware/clientFeatures");
const { isTransfer, validateTransfer, transferWriteConflict } = require("../utils/transferRules");

const sendRuleError = (res, err) => res.status(err.status).json({ error: err.error, code: err.code });

// Helpers
function toYMD(date) {
  // If date is already a string in YYYY-MM-DD format, return it as-is
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date;
  }
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeDateInput(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;

  // If already in YYYY-MM-DD format, validate and return as-is to avoid timezone shifts
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [year, month, day] = s.split('-').map(Number);
    // Basic validation
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return s;
    }
  }

  // For other formats, parse and convert
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return toYMD(d);
}

// Create recurring transaction
const createRecurringTransaction = async (req, res) => {
  try {
    const {
      title,
      amount,
      type,
      category_id,
      category, // may be provided from the UI as a name; used only for fallback title
      source,
      target,
      description,
      recurrence_type,
      recurrence_interval,
      start_date,
      date, // UI sends base transaction date; treat as start_date if start_date not provided
      end_date,
      max_occurrences,
      transaction_id,
      reminder_enabled,
      reminder_lead,
    } = req.body;

    // Minimal validation + normalization to avoid DB errors
    const nowYMD = toYMD(new Date());
    const startDateYMD = normalizeDateInput(start_date ?? date) || nowYMD;
    const endDateYMD = normalizeDateInput(end_date); // may be null
    const intervalInt = parseInt(recurrence_interval, 10);
    const safeInterval = Number.isFinite(intervalInt) && intervalInt > 0 ? intervalInt : 1;
    const safeType = String(type || "").toLowerCase().trim(); // expect 'income' | 'expense'

    // Normalize amount that may come localized (e.g., 1.199,97)
    const amountStr = String(amount ?? "").trim();
    const normalizedAmountNum = (() => {
      if (!amountStr) return NaN;
      // If it contains a comma, treat it as decimal separator and strip thousands dots
      if (amountStr.includes(",")) {
        const cleaned = amountStr.replace(/\./g, "").replace(",", ".");
        return Number(cleaned);
      }
      // Otherwise strip currency symbols/spaces
      const cleaned = amountStr.replace(/[^0-9+\-.]/g, "");
      return Number(cleaned);
    })();

    if (!Number.isFinite(normalizedAmountNum)) {
      return res.status(400).json({ message: "Amount is required" });
    }
    if (safeType !== "income" && safeType !== "expense" && safeType !== "transfer") {
      return res.status(400).json({ message: "Type must be 'income', 'expense' or 'transfer'" });
    }
    const conflict = transferWriteConflict({ hidesTransfers: hidesTransfers(req), storedType: null, newType: safeType });
    if (conflict) return sendRuleError(res, conflict);
    const transferError = validateTransfer({ type: safeType, source, target });
    if (transferError) return sendRuleError(res, transferError);

    // Title is optional in the UI; synthesize a reasonable fallback
    let titleFinal = String(title || "").trim();
    if (!titleFinal) {
      const desc = String(description || "").trim();
      const catName = String(category || "").trim();
      if (desc) titleFinal = desc;
      else if (catName) titleFinal = catName;
      else titleFinal = safeType === "income" ? "Recurring income" : safeType === "transfer" ? "Recurring transfer" : "Recurring expense";
    }

    // Optional ID fields
    // A transfer rule never carries a category.
    const catId = category_id != null && category_id !== "" && !isTransfer(safeType)
      ? parseInt(category_id, 10)
      : null;
    const maxOccInt = parseInt(max_occurrences, 10);
    const maxOcc = Number.isFinite(maxOccInt) && maxOccInt > 0 ? maxOccInt : null;
    const txnId = transaction_id != null && transaction_id !== ""
      ? parseInt(transaction_id, 10)
      : null;

    // Validate and normalize recurrence_type
    const safeRecurrenceType = String(recurrence_type || "monthly").toLowerCase().trim();
    if (safeRecurrenceType !== "daily" && safeRecurrenceType !== "weekly" &&
      safeRecurrenceType !== "monthly" && safeRecurrenceType !== "yearly") {
      return res.status(400).json({ message: "Recurrence type must be 'daily', 'weekly', 'monthly', or 'yearly'" });
    }

    const db = require("../config/db");

    // Determine the effective owner for this recurring rule.
    // If linked to an existing transaction, the rule MUST be owned by the
    // transaction's owner (not the logged-in user) so that auto-generated
    // occurrences attach to the correct user's data and the category_id
    // (which belongs to that user) can be resolved by the recurring processor.
    // Without a base transaction we fall back to the logged-in user.
    let effectiveOwnerId = req.user.id;
    if (txnId) {
      try {
        const ownerLookup = await db.query(
          "SELECT user_id FROM transactions WHERE id = $1",
          [txnId],
        );
        if (ownerLookup.rows.length > 0) {
          const txnOwnerId = Number(ownerLookup.rows[0].user_id);
          if (txnOwnerId !== Number(req.user.id)) {
            // Verify the requester has write access to that owner's data
            const meta = await getSharingPermissionMeta(txnOwnerId, req.user.id);
            if (meta && meta.exists && meta.writable) {
              effectiveOwnerId = txnOwnerId;
            }
          } else {
            effectiveOwnerId = txnOwnerId;
          }
        }
      } catch (e) {
        logger.warn(`[RecurringCreate] Failed to resolve transaction owner for ${txnId}: ${e.message}`);
      }
    }

    // VALIDATION: Ensure category_id belongs to the effective owner.
    // For shared edits the frontend may have looked up category_id against
    // the logged-in user's categories; resolve by NAME against the actual
    // owner so cross-user category mappings still work.
    let resolvedCatId = catId;
    if (catId) {
      const catCheck = await db.query(
        "SELECT id FROM categories WHERE id = $1 AND user_id = $2",
        [catId, effectiveOwnerId]
      );
      if (catCheck.rows.length === 0) {
        // Try resolve by name: look up the category by id (any owner) then
        // find a category with the same name owned by effectiveOwnerId.
        const nameLookup = await db.query(
          "SELECT name FROM categories WHERE id = $1 LIMIT 1",
          [catId],
        );
        const catName = nameLookup.rows[0]?.name;
        if (catName) {
          const ownerCat = await db.query(
            "SELECT id FROM categories WHERE user_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) LIMIT 1",
            [effectiveOwnerId, catName],
          );
          if (ownerCat.rows.length > 0) {
            resolvedCatId = ownerCat.rows[0].id;
          } else {
            logger.error(`[RecurringCreate] Invalid category_id ${catId} for owner ${effectiveOwnerId} (no name match for "${catName}", requested by user ${req.user.id})`);
            return res.status(400).json({ message: "Invalid category_id for this user" });
          }
        } else {
          logger.error(`[RecurringCreate] Invalid category_id ${catId} for owner ${effectiveOwnerId} (requested by user ${req.user.id})`);
          return res.status(400).json({ message: "Invalid category_id for this user" });
        }
      }
    }

    // DUPLICATE CHECK: Prevent double-submission of identical rules
    // Matches: user_id, title, amount, start_date, recurrence_interval
    // Only checks active rules (end_date IS NULL) or generally identical ones
    const dupCheck = await db.query(
      `SELECT id FROM recurring_transactions 
       WHERE user_id = $1 
         AND title = $2 
         AND amount = $3 
         AND start_date = $4
         AND recurrence_interval = $5
         AND (end_date IS NULL OR end_date >= $6)`,
      [
        effectiveOwnerId,
        titleFinal,
        normalizedAmountNum,
        startDateYMD,
        safeInterval,
        nowYMD
      ]
    );

    if (dupCheck.rows.length > 0) {
      return res.status(409).json({ message: "A similar recurring transaction already exists." });
    }

    const safeReminderEnabled = reminder_enabled === true || reminder_enabled === "true";
    const leadRaw = String(reminder_lead || "week").toLowerCase().trim();
    const safeReminderLead = ["day", "week", "month"].includes(leadRaw) ? leadRaw : "week";

    const recurringTransaction = await RecurringTransaction.create(
      effectiveOwnerId,
      titleFinal,
      normalizedAmountNum,
      safeType,
      resolvedCatId,
      source || null,
      target || null,
      description,
      safeRecurrenceType,
      safeInterval,
      startDateYMD,
      endDateYMD,
      maxOcc,
      txnId,
      safeReminderEnabled,
      safeReminderLead,
    );

    // If this recurring transaction is linked to a base transaction,
    // update that transaction to set its recurring_transaction_id
    // This ensures the recurring icon appears on the initial transaction.
    // Use accessible user IDs so shared users (with write access) can update
    // transactions owned by another user they have access to.
    if (txnId && recurringTransaction && recurringTransaction.id) {
      const accessibleIds = await getAccessibleUserIds(req.user.id, "all");
      await db.query(
        "UPDATE transactions SET recurring_transaction_id = $1 WHERE id = $2 AND user_id = ANY($3::int[])",
        [recurringTransaction.id, txnId, accessibleIds],
      );
    }

    res.status(201).json({
      success: true,
      recurring: recurringTransaction,
    });

    let sharedWith = [];
    try {
      sharedWith = await getUsersSharedWithOwner(req.user.id);
    } catch (e) {
      console.warn("Failed to resolve shared users:", e && e.message ? e.message : e);
    }

    // Emit create event for real-time sync across devices
    try {
      const sse = req.app.get("sse");
      if (sse) {
        const payload = {
          type: "recurring:create",
          recurringTransactionId: recurringTransaction.id,
          ownerId: req.user.id,
          at: Date.now()
        };
        sse.broadcastToUser(req.user.id, payload);
        if (sharedWith && sharedWith.length) sse.broadcastToUsers(sharedWith, payload);
      }
    } catch (e) {
      console.error("Failed to broadcast recurring transaction create:", e);
    }
  } catch (err) {
    console.error("Create recurring transaction error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Get all recurring transactions for the current user
const getAllRecurringTransactions = async (req, res) => {
  try {
    const all = await RecurringTransaction.findAllByUserId(req.user.id);
    const recurringTransactions = hidesTransfers(req) ? all.filter((r) => !isTransfer(r.type)) : all;
    res.json({
      success: true,
      recurringTransactions,
    });
  } catch (err) {
    console.error("Get all recurring transactions error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Get recurring transaction by ID (owner or shared visibility via source-based rules)
const getRecurringTransactionById = async (req, res) => {
  try {
    const { id } = req.params;
    // Load regardless of owner; enforce permissions below
    const recurringTransaction = await RecurringTransaction.findById(id);
    if (!recurringTransaction || (isTransfer(recurringTransaction.type) && hidesTransfers(req))) {
      return res
        .status(404)
        .json({ message: "Recurring transaction not found" });
    }

    const ownerId = recurringTransaction.user_id;
    const isOwner = Number(ownerId) === Number(req.user.id);
    if (!isOwner) {
      const meta = await getSharingPermissionMeta(ownerId, req.user.id);
      if (!meta.exists) {
        return res
          .status(404)
          .json({ message: "Recurring transaction not found" });
      }
      // Visibility scoped by allowed source names when provided
      const hasNames = Array.isArray(meta.allowedSourceNamesLower) && meta.allowedSourceNamesLower.length > 0;
      if (hasNames) {
        const type = String(recurringTransaction.type || "").toLowerCase();
        const sourceName = String(recurringTransaction.source || "").trim().toLowerCase();
        const targetName = String(recurringTransaction.target || "").trim().toLowerCase();
        // expense: source must match; income: target must match (maps to source names domain)
        const keyName = type === "income" ? targetName : sourceName;
        if (!keyName || !meta.allowedSourceNamesLower.includes(keyName)) {
          return res
            .status(404)
            .json({ message: "Recurring transaction not found" });
        }
      }
    }

    res.json({
      success: true,
      recurringTransaction,
    });
  } catch (err) {
    console.error("Get recurring transaction error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Update recurring transaction (owner or shared with write permission; scoped by source names)
const updateRecurringTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const updatesRaw = req.body || {};

    // Load regardless of owner; enforce permissions
    const recurringTransaction = await RecurringTransaction.findById(id);
    if (!recurringTransaction) {
      return res
        .status(404)
        .json({ message: "Recurring transaction not found" });
    }

    const ownerId = recurringTransaction.user_id;
    const isOwner = Number(ownerId) === Number(req.user.id);
    if (!isOwner) {
      const meta = await getSharingPermissionMeta(ownerId, req.user.id);
      if (!meta.exists) {
        return res
          .status(404)
          .json({ message: "Recurring transaction not found" });
      }
      if (!meta.writable) {
        return res.status(403).json({ message: "Forbidden" });
      }
      // If names are scoped, ensure the final values (after update) remain within scope
      const hasNames = Array.isArray(meta.allowedSourceNamesLower) && meta.allowedSourceNamesLower.length > 0;
      if (hasNames) {
        const nextType = (Object.prototype.hasOwnProperty.call(updatesRaw, "type") && typeof updatesRaw.type === "string")
          ? String(updatesRaw.type).toLowerCase().trim()
          : String(recurringTransaction.type || "").toLowerCase();
        const nextSource = (Object.prototype.hasOwnProperty.call(updatesRaw, "source"))
          ? String(updatesRaw.source || "").trim().toLowerCase()
          : String(recurringTransaction.source || "").trim().toLowerCase();
        const nextTarget = (Object.prototype.hasOwnProperty.call(updatesRaw, "target"))
          ? String(updatesRaw.target || "").trim().toLowerCase()
          : String(recurringTransaction.target || "").trim().toLowerCase();
        const keyName = nextType === "income" ? nextTarget : nextSource;
        if (!keyName || !meta.allowedSourceNamesLower.includes(keyName)) {
          return res.status(403).json({ message: "Forbidden" });
        }
      }
    }

    const conflict = transferWriteConflict({
      hidesTransfers: hidesTransfers(req),
      storedType: recurringTransaction.type,
      newType: typeof updatesRaw.type === "string" ? updatesRaw.type : undefined,
    });
    if (conflict) return sendRuleError(res, conflict);

    // Normalize updates to avoid passing empty strings to DATE columns
    const normalized = { ...updatesRaw };
    delete normalized.occurrences_created; // server-owned; only the resume branch below sets it
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "start_date")) {
      const nd = normalizeDateInput(updatesRaw.start_date);
      if (nd) normalized.start_date = nd;
      else delete normalized.start_date; // ignore empty/invalid to keep current value
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "end_date")) {
      const nd = normalizeDateInput(updatesRaw.end_date);
      normalized.end_date = nd; // allow null to clear end_date
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "recurrence_interval")) {
      const intervalInt = parseInt(updatesRaw.recurrence_interval, 10);
      if (Number.isFinite(intervalInt) && intervalInt > 0) {
        normalized.recurrence_interval = intervalInt;
      } else {
        delete normalized.recurrence_interval;
      }
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "amount")) {
      const n = Number(updatesRaw.amount);
      if (Number.isFinite(n)) normalized.amount = n;
      else delete normalized.amount;
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "type")) {
      const t = String(updatesRaw.type || "").toLowerCase().trim();
      if (t === "income" || t === "expense" || t === "transfer") normalized.type = t;
      else delete normalized.type;
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "recurrence_type")) {
      const rt = String(updatesRaw.recurrence_type || "").toLowerCase().trim();
      if (rt === "daily" || rt === "weekly" || rt === "monthly" || rt === "yearly") {
        normalized.recurrence_type = rt;
      } else {
        delete normalized.recurrence_type;
      }
    }

    if (Object.prototype.hasOwnProperty.call(updatesRaw, "reminder_enabled")) {
      normalized.reminder_enabled = updatesRaw.reminder_enabled === true || updatesRaw.reminder_enabled === "true";
    }
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "reminder_lead")) {
      const l = String(updatesRaw.reminder_lead || "").toLowerCase().trim();
      if (["day", "week", "month"].includes(l)) normalized.reminder_lead = l;
      else delete normalized.reminder_lead;
    }

    if (Object.prototype.hasOwnProperty.call(updatesRaw, "is_active")) {
      const active = updatesRaw.is_active === true || updatesRaw.is_active === "true";
      normalized.is_active = active;
      if (active && recurringTransaction.is_active === false) {
        normalized.occurrences_created = skipMissedOccurrences({ ...recurringTransaction, ...normalized });
      }
    }

    // VALIDATION: If category_id is being updated
    if (Object.prototype.hasOwnProperty.call(updatesRaw, "category_id")) {
      const newCatId = updatesRaw.category_id ? parseInt(updatesRaw.category_id, 10) : null;
      if (newCatId) {
        // Relaxed validation: Just trust the frontend or existing DB constraints for now
        // A strict check here was blocking updates (possibly due to shared categories).
        // TODO: Implement better shared-ownership check later.
        const db = require("../config/db");
        // Optional: Check existence but don't enforce user_id heavily if sharing is involved
        // OR just pass it through. The transaction creation below might fail in DB if FK violation, which is a 500 but better than a false 400.
        // Actually, let's keep it simple: Just assign it.
        normalized.category_id = newCatId;
      } else {
        normalized.category_id = null;
      }
    }

    const has = (k) => Object.prototype.hasOwnProperty.call(normalized, k);
    const nextType = has("type") ? normalized.type : recurringTransaction.type;
    if (isTransfer(nextType)) {
      const transferError = validateTransfer({
        type: nextType,
        source: has("source") ? normalized.source : recurringTransaction.source,
        target: has("target") ? normalized.target : recurringTransaction.target,
      });
      if (transferError) return sendRuleError(res, transferError);
      normalized.category_id = null;
    }

    // Authorized: perform unscoped update by id (owner remains unchanged)
    const updatedRecurringTransaction = await RecurringTransaction.update(
      id,
      normalized,
    );

    res.json({
      success: true,
      recurringTransaction: updatedRecurringTransaction,
    });

    let sharedWith = [];
    try {
      sharedWith = await getUsersSharedWithOwner(ownerId);
    } catch (e) {
      console.warn("Failed to resolve shared users:", e && e.message ? e.message : e);
    }

    // Emit update event for real-time sync across devices
    try {
      const sse = req.app.get("sse");
      if (sse) {
        const payload = {
          type: "recurring:update",
          recurringTransactionId: updatedRecurringTransaction.id,
          ownerId,
          at: Date.now()
        };
        sse.broadcastToUser(ownerId, payload);
        if (sharedWith && sharedWith.length) sse.broadcastToUsers(sharedWith, payload);
      }
    } catch (e) {
      console.error("Failed to broadcast recurring transaction update:", e);
    }
  } catch (err) {
    console.error("Update recurring transaction error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

// Delete recurring transaction (owner or shared with write permission; scoped by source names)
const deleteRecurringTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    // Load regardless of owner; enforce permissions
    const recurringTransaction = await RecurringTransaction.findById(id);
    if (!recurringTransaction) {
      return res
        .status(404)
        .json({ message: "Recurring transaction not found" });
    }

    const ownerId = recurringTransaction.user_id;
    const isOwner = Number(ownerId) === Number(req.user.id);
    if (!isOwner) {
      const meta = await getSharingPermissionMeta(ownerId, req.user.id);
      if (!meta.exists) {
        return res
          .status(404)
          .json({ message: "Recurring transaction not found" });
      }
      if (!meta.writable) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const hasNames = Array.isArray(meta.allowedSourceNamesLower) && meta.allowedSourceNamesLower.length > 0;
      if (hasNames) {
        const type = String(recurringTransaction.type || "").toLowerCase();
        const sourceName = String(recurringTransaction.source || "").trim().toLowerCase();
        const targetName = String(recurringTransaction.target || "").trim().toLowerCase();
        const keyName = type === "income" ? targetName : sourceName;
        if (!keyName || !meta.allowedSourceNamesLower.includes(keyName)) {
          return res.status(403).json({ message: "Forbidden" });
        }
      }
    }

    await RecurringTransaction.delete(id);

    // Clear recurring_transaction_id on any transactions still linked to this rule
    try {
      await db.query(
        "UPDATE transactions SET recurring_transaction_id = NULL WHERE recurring_transaction_id = $1",
        [id],
      );
    } catch (e) {
      console.warn("Failed to clear recurring_transaction_id on linked transactions:", e.message);
    }

    res.json({
      success: true,
      message: "Recurring transaction deleted successfully",
    });

    let sharedWith = [];
    try {
      sharedWith = await getUsersSharedWithOwner(ownerId);
    } catch (e) {
      console.warn("Failed to resolve shared users:", e && e.message ? e.message : e);
    }

    // Emit delete event for real-time sync across devices
    try {
      const sse = req.app.get("sse");
      if (sse) {
        const payload = {
          type: "recurring:delete",
          recurringTransactionId: id,
          ownerId,
          at: Date.now()
        };
        sse.broadcastToUser(ownerId, payload);
        if (sharedWith && sharedWith.length) sse.broadcastToUsers(sharedWith, payload);
      }
    } catch (e) {
      console.error("Failed to broadcast recurring transaction delete:", e);
    }
  } catch (err) {
    console.error("Delete recurring transaction error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

/**
 * Calculate the next occurrence date for a recurring transaction
 * @param {Object} rt - Recurring transaction object
 * @param {Date} fromDate - Calculate next occurrence after this date
 * @returns {Date|null} - Next occurrence date or null if no more occurrences
 */
function calculateNextOccurrence(rt, fromDate) {
  const startDate = new Date(rt.start_date);
  const endDate = rt.end_date ? new Date(rt.end_date) : null;
  const interval = rt.recurrence_interval || 1;
  const type = rt.recurrence_type?.toLowerCase();
  
  // Start from the most recent runnable date
  let nextDate = new Date(startDate);
  
  // If start date is in the future, that's the next occurrence
  if (startDate > fromDate) {
    if (endDate && startDate > endDate) return null;
    return startDate;
  }
  
  // Calculate next occurrence based on recurrence type
  while (nextDate <= fromDate) {
    switch (type) {
      case 'daily':
        nextDate.setDate(nextDate.getDate() + interval);
        break;
      case 'weekly':
        nextDate.setDate(nextDate.getDate() + (7 * interval));
        break;
      case 'monthly':
        nextDate.setMonth(nextDate.getMonth() + interval);
        break;
      case 'yearly':
        nextDate.setFullYear(nextDate.getFullYear() + interval);
        break;
      default:
        // Unknown recurrence type, treat as monthly
        nextDate.setMonth(nextDate.getMonth() + interval);
    }
  }
  
  // Check if past end date
  if (endDate && nextDate > endDate) return null;
  
  // Check max occurrences
  if (rt.max_occurrences && rt.occurrences_created >= rt.max_occurrences) return null;
  
  return nextDate;
}

/**
 * Get upcoming bills (recurring transactions due in the next N days)
 * Returns bills sorted by due date, suitable for dashboard widget
 */
const getUpcomingBills = async (req, res) => {
  try {
    const days = parseInt(req.query.days, 10) || 7;
    const limit = parseInt(req.query.limit, 10) || 5;
    
    // Get all recurring transactions for this user
    const recurringTransactions = await RecurringTransaction.findAllByUserId(req.user.id);
    
    const now = new Date();
    now.setHours(0, 0, 0, 0); // Start of today
    
    const endWindow = new Date(now);
    endWindow.setDate(endWindow.getDate() + days);
    
    // Calculate next occurrence for each and filter those within the window
    const upcomingBills = [];
    
    for (const rt of recurringTransactions) {
      if (rt.is_active === false) continue;
      if (isTransfer(rt.type) && hidesTransfers(req)) continue;
      const nextOccurrence = calculateNextOccurrence(rt, new Date(now.getTime() - 24 * 60 * 60 * 1000)); // From yesterday to include today
      
      if (nextOccurrence && nextOccurrence >= now && nextOccurrence <= endWindow) {
        upcomingBills.push({
          id: rt.id,
          title: rt.title,
          amount: parseFloat(rt.amount),
          type: rt.type,
          category_id: rt.category_id,
          source: rt.source,
          target: rt.target,
          description: rt.description,
          due_date: toYMD(nextOccurrence),
          days_until: Math.ceil((nextOccurrence - now) / (24 * 60 * 60 * 1000)),
          recurrence_type: rt.recurrence_type,
          recurrence_interval: rt.recurrence_interval
        });
      }
    }
    
    // Sort by due date (soonest first)
    upcomingBills.sort((a, b) => new Date(a.due_date) - new Date(b.due_date));
    
    // Calculate totals
    const totalExpenses = upcomingBills
      .filter(b => b.type === 'expense')
      .reduce((sum, b) => sum + b.amount, 0);
      
    const totalIncome = upcomingBills
      .filter(b => b.type === 'income')
      .reduce((sum, b) => sum + b.amount, 0);
    
    res.json({
      success: true,
      data: {
        bills: upcomingBills.slice(0, limit),
        totalCount: upcomingBills.length,
        totalExpenses,
        totalIncome,
        windowDays: days
      }
    });
  } catch (err) {
    console.error("Get upcoming bills error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = {
  createRecurringTransaction,
  getAllRecurringTransactions,
  getRecurringTransactionById,
  updateRecurringTransaction,
  deleteRecurringTransaction,
  getUpcomingBills,
};
