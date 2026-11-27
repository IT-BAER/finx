const db = require("../config/db");

/** Promote (never demote) the caller's same-named source to an account, creating it if missing. Shadows stay payees. */
async function ensureAccount(userId, name, client = db) {
  const n = name == null ? "" : String(name).trim();
  if (!n) return null;
  const found = await client.query(
    "SELECT id, is_account FROM sources WHERE user_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) LIMIT 1",
    [userId, n],
  );
  if (found.rows.length > 0) {
    const row = found.rows[0];
    if (!row.is_account) {
      await client.query(
        "UPDATE sources SET is_account = TRUE WHERE id = $1 AND NOT finx_is_shadow_source(user_id, name, id)",
        [row.id],
      );
    }
    return row.id;
  }
  // Casts pin one type per param: $2 feeds a VARCHAR column and a TEXT argument (else 42P08).
  const created = await client.query(
    `INSERT INTO sources (user_id, name, is_account)
     VALUES ($1::int, $2::text, NOT finx_is_shadow_source($1::int, $2::text, NULL)) RETURNING id`,
    [userId, n],
  );
  return created.rows[0].id;
}

module.exports = { ensureAccount };
