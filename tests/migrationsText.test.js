const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "database", "migrations");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

test("024 widens the type CHECK to transfer", () => {
  assert.match(read("024-transfer-type.sql"), /'transfer'/);
});

test("025 uses finx_is_shadow_source and has no synced_balance", () => {
  const sql = read("025-accounts.sql");
  assert.match(sql, /finx_is_shadow_source/);
  assert.doesNotMatch(sql, /synced_balance/);
});

test("026 adds exclude_from_reports", () => {
  assert.match(read("026-exclude-from-reports.sql"), /exclude_from_reports/);
});

test("027 creates category_parents", () => {
  assert.match(read("027-category-parents.sql"), /category_parents/);
});

test("028 defines both ledger functions", () => {
  const sql = read("028-ledger-scope.sql");
  assert.match(sql, /FUNCTION finx_filter_allows/);
  assert.match(sql, /FUNCTION finx_ledger_scope/);
});

test("ledger migrations sort after 023", () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const names = [
    "024-transfer-type.sql",
    "025-accounts.sql",
    "026-exclude-from-reports.sql",
    "027-category-parents.sql",
    "028-ledger-scope.sql",
  ];
  assert.deepEqual(files.slice(-5), names);
  assert.equal(files[files.length - 6], "023-recurring-is-active.sql");
});

test("025 repairs web-convention incomes and recurring rules before step (a)", () => {
  const sql = read("025-accounts.sql");
  const repair = sql.indexOf("finx_income_swap");
  assert.ok(repair >= 0, "repair step present");
  assert.ok(repair < sql.indexOf("-- (a)"), "repair runs before step (a)");
  assert.match(sql, /UPDATE recurring_transactions/);
  assert.match(sql, /RAISE NOTICE/);
});

test("025 keeps incomes whose target is an own account row (app convention)", () => {
  const sql = read("025-accounts.sql");
  assert.match(sql, /CREATE TEMP TABLE finx_account_targets/);
  const rules = sql.slice(sql.indexOf("UPDATE recurring_transactions"));
  assert.ok(rules.includes("finx_account_targets"), "recurring rules use the target evidence");
  assert.match(sql, /AS tgt_acct/);
  assert.ok(sql.slice(sql.indexOf("AS src_acct"), sql.indexOf("AS tgt_acct")).includes("finx_account_targets"));
});

test("025 counts a target that receives an income from a non-account payer as an account", () => {
  const sql = read("025-accounts.sql");
  const targets = sql.slice(sql.indexOf("CREATE TEMP TABLE finx_account_targets"), sql.indexOf("CREATE TEMP TABLE finx_income_swap"));
  assert.match(targets, /JOIN targets tg ON tg\.id = t\.target_id/);
  assert.match(targets, /t\.type = 'income'/);
  assert.match(targets, /NOT EXISTS \(SELECT 1 FROM finx_account_names a/);
});
