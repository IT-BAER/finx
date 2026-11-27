// Renames a source. An account's income/transfer-in side lives on the targets row of the same name
// (the ledger joins by LOWER(TRIM(name))), so that row and the rules naming the account follow; so do
// the shadow source, target and rules of every write-level member whose rows count for the account.
const FK_REFS = {
  sources: [["transactions", "source_id"]],
  targets: [["transactions", "target_id"]],
};

const norm = (s) => (s == null ? "" : String(s).trim().toLowerCase());

/**
 * rows = one user's sources or targets whose name matches the old or the new name (any case), ascending id.
 * keep = exact new name, else another new-name variant, else the oldest old-name row; every other
 * old-name row merges into it. null = no row carries the old name.
 */
function planTargetMerge(rows, oldName, newName) {
  const olds = rows.filter((r) => norm(r.name) === norm(oldName));
  if (olds.length === 0) return null;
  const want = String(newName).trim();
  const isOld = (r) => olds.includes(r);
  const keep = rows.find((r) => String(r.name).trim() === want)
    ?? rows.find((r) => norm(r.name) === norm(want) && !isOld(r))
    ?? olds[0];
  return {
    keepId: keep.id,
    mergeIds: olds.filter((r) => r !== keep).map((r) => r.id),
    renameKeep: isOld(keep) && keep.name !== want,
  };
}

/** Statements that carry out a plan on `table` ("sources" | "targets"): repoint FKs, delete merged rows, rename. */
function mergeStatements(table, plan, newName, fkRefs = FK_REFS) {
  if (!plan) return [];
  const out = [];
  if (plan.mergeIds.length > 0) {
    for (const [refTable, col] of fkRefs[table]) {
      out.push({ text: `UPDATE ${refTable} SET ${col} = $1 WHERE ${col} = ANY($2::int[])`, values: [plan.keepId, plan.mergeIds] });
    }
    out.push({ text: `DELETE FROM ${table} WHERE id = ANY($1::int[])`, values: [plan.mergeIds] });
  }
  if (plan.renameKeep) out.push({ text: `UPDATE ${table} SET name = $1 WHERE id = $2`, values: [String(newName).trim(), plan.keepId] });
  return out;
}

async function renameRows(client, table, userId, oldName, newName, fkRefs) {
  const found = await client.query(
    `SELECT id, name FROM ${table}
     WHERE user_id = $1 AND LOWER(TRIM(name)) IN (LOWER(TRIM($2::text)), LOWER(TRIM($3::text)))
     ORDER BY id FOR UPDATE`,
    [userId, oldName, newName],
  );
  for (const s of mergeStatements(table, planTargetMerge(found.rows, oldName, newName), newName, fkRefs)) {
    await client.query(s.text, s.values);
  }
}

// Recurring rules and vendor rules name the account; the processor/capture would recreate the old name.
async function renameRules(client, userId, oldName, newName) {
  await client.query(
    `UPDATE recurring_transactions SET
       source = CASE WHEN LOWER(TRIM(source)) = LOWER($2::text) THEN $3::text ELSE source END,
       target = CASE WHEN LOWER(TRIM(target)) = LOWER($2::text) THEN $3::text ELSE target END,
       updated_at = NOW()
     WHERE user_id = $1 AND (LOWER(TRIM(source)) = LOWER($2::text) OR LOWER(TRIM(target)) = LOWER($2::text))`,
    [userId, oldName, newName],
  );
  await client.query(
    `UPDATE merchant_rules SET
       source_name = CASE WHEN LOWER(TRIM(source_name)) = LOWER($2::text) THEN $3::text ELSE source_name END,
       target_name = CASE WHEN LOWER(TRIM(target_name)) = LOWER($2::text) THEN $3::text ELSE target_name END,
       updated_at = NOW()
     WHERE user_id = $1 AND (LOWER(TRIM(source_name)) = LOWER($2::text) OR LOWER(TRIM(target_name)) = LOWER($2::text))`,
    [userId, oldName, newName],
  );
}

// A rename must not fold unrelated rows together: another own source of that name (UNIQUE would
// answer 500), a vendor someone pays under that name, or a write member's own source of that name.
async function findConflict(client, { userId, sourceId, oldName, newName, follow, members }) {
  const taken = await client.query(
    `SELECT id FROM sources WHERE user_id = $1 AND id <> $2 AND LOWER(TRIM(name)) = LOWER(TRIM($3::text)) LIMIT 1`,
    [userId, sourceId, newName],
  );
  if (taken.rows.length > 0) return "NAME_TAKEN";
  if (!follow || norm(oldName) === norm(newName)) return null;
  for (const u of [userId, ...members]) {
    const vendor = await client.query(
      `SELECT 1 FROM targets tg JOIN transactions t ON t.target_id = tg.id
       WHERE tg.user_id = $1 AND LOWER(TRIM(tg.name)) = LOWER(TRIM($2::text))
         AND LOWER(TRIM(tg.name)) <> LOWER(TRIM($3::text)) AND t.type = 'expense' LIMIT 1`,
      [u, newName, oldName],
    );
    if (vendor.rows.length > 0) return "NAME_IN_USE";
    if (u === userId) continue;
    const own = await client.query(
      `SELECT 1 FROM sources WHERE user_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2::text))
         AND LOWER(TRIM(name)) <> LOWER(TRIM($3::text)) LIMIT 1`,
      [u, newName, oldName],
    );
    if (own.rows.length > 0) return "NAME_IN_USE";
  }
  return null;
}

/** Renames the user's source in one transaction; null when not owned, { conflict } when refused. */
async function renameSource({ sourceId, userId, name }, pool = require("../config/db").pool, fkRefs = FK_REFS) {
  const newName = String(name).trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT * FROM sources WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [sourceId, userId],
    );
    if (found.rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const before = found.rows[0];
    const oldName = String(before.name).trim();
    const follow = before.is_account && oldName !== newName;
    // Read under the old name: a legacy name-based share filter would no longer admit the new one.
    const members = follow
      ? (await client.query(
        `SELECT DISTINCT member_id FROM finx_ledger_scope($1)
         WHERE account_id = $2 AND member_id <> $1 ORDER BY member_id`,
        [userId, sourceId],
      )).rows.map((r) => r.member_id)
      : [];
    const conflict = await findConflict(client, { userId, sourceId, oldName, newName, follow, members });
    if (conflict) {
      await client.query("ROLLBACK");
      return { conflict };
    }
    const updated = await client.query(
      "UPDATE sources SET name = $1 WHERE id = $2 RETURNING *",
      [newName, sourceId],
    );
    if (follow) {
      await renameRows(client, "targets", userId, oldName, newName, fkRefs);
      await renameRules(client, userId, oldName, newName);
      for (const memberId of members) {
        await renameRows(client, "sources", memberId, oldName, newName, fkRefs);
        await renameRows(client, "targets", memberId, oldName, newName, fkRefs);
        await renameRules(client, memberId, oldName, newName);
      }
    }
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { planTargetMerge, mergeStatements, renameSource, FK_REFS };
