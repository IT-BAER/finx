const { test } = require("node:test");
const assert = require("node:assert/strict");
const { planTargetMerge, mergeStatements, renameSource, FK_REFS } = require("../utils/accountRename");

test("planTargetMerge renames the old target when no target has the new name", () => {
  assert.deepEqual(planTargetMerge([{ id: 7, name: "Giro" }], "Giro", "Main"), {
    keepId: 7, mergeIds: [], renameKeep: true,
  });
});

test("planTargetMerge merges the old target into an existing target with the new name", () => {
  const rows = [{ id: 3, name: "Main" }, { id: 7, name: " giro " }];
  assert.deepEqual(planTargetMerge(rows, "Giro", "Main"), { keepId: 3, mergeIds: [7], renameKeep: false });
});

test("planTargetMerge prefers the exact new name over a case variant", () => {
  const rows = [{ id: 2, name: "main" }, { id: 5, name: "Main" }, { id: 7, name: "Giro" }];
  assert.deepEqual(planTargetMerge(rows, "Giro", "Main"), { keepId: 5, mergeIds: [7], renameKeep: false });
});

test("planTargetMerge keeps the single row on a case-only rename", () => {
  assert.deepEqual(planTargetMerge([{ id: 7, name: "giro" }], "giro", "Giro"), {
    keepId: 7, mergeIds: [], renameKeep: true,
  });
});

test("planTargetMerge folds case variants of the old name into one row on a case-only rename", () => {
  const rows = [{ id: 4, name: "giro" }, { id: 9, name: "Giro" }];
  assert.deepEqual(planTargetMerge(rows, "giro", "Giro"), { keepId: 9, mergeIds: [4], renameKeep: false });
});

test("planTargetMerge returns null when the account has no target row", () => {
  assert.equal(planTargetMerge([{ id: 3, name: "Main" }], "Giro", "Main"), null);
  assert.equal(planTargetMerge([], "Giro", "Main"), null);
});

const flat = (stmts) => stmts.map((s) => ({ text: s.text.replace(/\s+/g, " ").trim(), values: s.values }));

test("mergeStatements repoints every FK to the kept row, then deletes the merged rows", () => {
  for (const table of ["targets", "sources"]) {
    const out = flat(mergeStatements(table, { keepId: 3, mergeIds: [7, 8], renameKeep: false }, "Main"));
    const expected = FK_REFS[table].map(([t, col]) => ({
      text: `UPDATE ${t} SET ${col} = $1 WHERE ${col} = ANY($2::int[])`, values: [3, [7, 8]],
    }));
    expected.push({ text: `DELETE FROM ${table} WHERE id = ANY($1::int[])`, values: [[7, 8]] });
    assert.deepEqual(out, expected);
  }
});

test("mergeStatements renames the kept row after the merge", () => {
  assert.deepEqual(flat(mergeStatements("sources", { keepId: 7, mergeIds: [], renameKeep: true }, "Main")), [
    { text: "UPDATE sources SET name = $1 WHERE id = $2", values: ["Main", 7] },
  ]);
  assert.deepEqual(mergeStatements("targets", null, "Main"), []);
});

function fakePool({ source, members = [], rows = {}, failOn, taken = false, expenseTargets = [] } = {}) {
  const calls = [];
  let released = false;
  const client = {
    query: async (sql, params) => {
      const s = sql.replace(/\s+/g, " ").trim();
      calls.push({ sql: s, params });
      if (failOn && s.includes(failOn)) throw new Error("boom");
      if (s.startsWith("SELECT * FROM sources")) return { rows: source ? [source] : [] };
      if (s.startsWith("SELECT DISTINCT member_id")) return { rows: members.map((m) => ({ member_id: m })) };
      if (s.startsWith("UPDATE sources SET name = $1 WHERE id = $2 RETURNING")) return { rows: [{ ...source, name: params[0] }] };
      if (s.startsWith("SELECT id FROM sources WHERE user_id = $1 AND id <> $2")) return { rows: taken ? [{ id: 99 }] : [] };
      if (s.startsWith("SELECT 1 FROM targets")) return { rows: expenseTargets.includes(params[0]) ? [{ "?column?": 1 }] : [] };
      if (s.startsWith("SELECT 1 FROM sources")) {
        const norm = (x) => String(x).trim().toLowerCase();
        const hit = (rows[`sources:${params[0]}`] || []).some((r) => norm(r.name) === norm(params[1]) && norm(r.name) !== norm(params[2]));
        return { rows: hit ? [{ "?column?": 1 }] : [] };
      }
      const m = s.match(/^SELECT id, name FROM (sources|targets)/);
      if (m) return { rows: rows[`${m[1]}:${params[0]}`] || [] };
      return { rows: [], rowCount: 0 };
    },
    release: () => { released = true; },
  };
  return { pool: { connect: async () => client }, calls, sqls: () => calls.map((c) => c.sql), isReleased: () => released };
}

const giro = { id: 11, user_id: 1, name: "Giro", is_account: true };

test("renameSource on an account merges into the existing target in one transaction", async () => {
  const f = fakePool({ source: giro, rows: { "targets:1": [{ id: 3, name: "Main" }, { id: 7, name: "Giro" }] } });
  const out = await renameSource({ sourceId: 11, userId: 1, name: " Main " }, f.pool);
  assert.equal(out.name, "Main");
  const sqls = f.sqls();
  assert.equal(sqls[0], "BEGIN");
  assert.equal(sqls.at(-1), "COMMIT");
  assert.match(sqls[1], /FOR UPDATE/);
  for (const [table, col] of FK_REFS.targets) {
    const c = f.calls.find((x) => x.sql.startsWith(`UPDATE ${table} SET ${col} = $1`));
    assert.deepEqual(c.params, [3, [7]], `${table}.${col} repointed`);
  }
  assert.deepEqual(f.calls.find((x) => x.sql.startsWith("DELETE FROM targets")).params, [[7]]);
  assert.ok(!sqls.some((s) => s.startsWith("UPDATE targets SET name")), "existing target keeps its name");
  for (const table of ["recurring_transactions", "merchant_rules"]) {
    const c = f.calls.find((x) => x.sql.startsWith(`UPDATE ${table}`));
    assert.deepEqual(c.params, [1, "Giro", "Main"], `${table} follows the rename`);
  }
  assert.equal(f.isReleased(), true);
});

test("renameSource on an account renames the old target when the new name is free", async () => {
  const f = fakePool({ source: giro, rows: { "targets:1": [{ id: 7, name: "Giro" }] } });
  await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool);
  assert.deepEqual(f.calls.find((x) => x.sql.startsWith("UPDATE targets SET name")).params, ["Main", 7]);
  assert.ok(!f.sqls().some((s) => s.startsWith("DELETE FROM targets")));
});

test("renameSource carries the rename to each write-level member's shadow, target and rules", async () => {
  const f = fakePool({
    source: giro,
    members: [5],
    rows: {
      "targets:1": [{ id: 7, name: "Giro" }],
      "sources:5": [{ id: 20, name: "giro" }, { id: 21, name: "Giro" }],
      "targets:5": [{ id: 30, name: "Giro" }],
    },
  });
  await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool);
  const scope = f.calls.find((x) => x.sql.startsWith("SELECT DISTINCT member_id"));
  assert.match(scope.sql, /finx_ledger_scope\(\$1\)/);
  assert.deepEqual(scope.params, [1, 11]);
  const idx = (pred) => f.calls.findIndex(pred);
  assert.ok(idx((x) => x === scope) < idx((x) => x.sql.startsWith("UPDATE sources SET name = $1 WHERE id = $2 RETURNING")),
    "members are read before the account name changes");
  for (const [table, col] of FK_REFS.sources) {
    const c = f.calls.find((x) => x.sql.startsWith(`UPDATE ${table} SET ${col} = $1`));
    assert.deepEqual(c.params, [20, [21]], `member ${table}.${col}: case variants fold into one shadow`);
  }
  assert.deepEqual(f.calls.find((x) => x.sql.startsWith("DELETE FROM sources")).params, [[21]]);
  assert.ok(f.calls.some((x) => x.sql.startsWith("UPDATE sources SET name = $1 WHERE id = $2") && x.params[1] === 20));
  assert.ok(f.calls.some((x) => x.sql.startsWith("UPDATE targets SET name") && x.params[1] === 30));
  for (const table of ["recurring_transactions", "merchant_rules"]) {
    assert.ok(f.calls.some((x) => x.sql.startsWith(`UPDATE ${table}`) && x.params[0] === 5), `member ${table}`);
  }
});

test("renameSource on a payee renames only the sources row", async () => {
  const f = fakePool({ source: { id: 11, user_id: 1, name: "Shop", is_account: false } });
  await renameSource({ sourceId: 11, userId: 1, name: "Store" }, f.pool);
  const rest = f.sqls().filter((s) => !/^(BEGIN|COMMIT|SELECT \* FROM sources|SELECT id FROM sources)/.test(s));
  assert.deepEqual(rest.map((s) => s.split(" ").slice(0, 2).join(" ")), ["UPDATE sources"]);
});

test("renameSource returns null for a source the user does not own", async () => {
  const f = fakePool({ source: null });
  assert.equal(await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool), null);
  assert.ok(!f.sqls().some((s) => s.startsWith("UPDATE")));
  assert.equal(f.isReleased(), true);
});

test("renameSource rolls back and rethrows when a step fails", async () => {
  const f = fakePool({
    source: giro,
    rows: { "targets:1": [{ id: 3, name: "Main" }, { id: 7, name: "Giro" }] },
    failOn: "DELETE FROM targets",
  });
  await assert.rejects(() => renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool), /boom/);
  assert.equal(f.sqls().at(-1), "ROLLBACK");
  assert.ok(!f.sqls().includes("COMMIT"));
  assert.equal(f.isReleased(), true);
});

const noWrites = (f) => !f.sqls().some((x) => /^(UPDATE|DELETE)/.test(x));

test("renameSource answers NAME_TAKEN when another own source has the new name", async () => {
  const f = fakePool({ source: { id: 11, user_id: 1, name: "Shop", is_account: false }, taken: true });
  assert.deepEqual(await renameSource({ sourceId: 11, userId: 1, name: "Store" }, f.pool), { conflict: "NAME_TAKEN" });
  assert.ok(noWrites(f));
  assert.equal(f.sqls().at(-1), "ROLLBACK");
  assert.equal(f.isReleased(), true);
});

test("renameSource answers NAME_IN_USE when the new name is a vendor the owner pays", async () => {
  const f = fakePool({ source: giro, rows: { "targets:1": [{ id: 3, name: "Main" }, { id: 7, name: "Giro" }] }, expenseTargets: [1] });
  assert.deepEqual(await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool), { conflict: "NAME_IN_USE" });
  assert.ok(noWrites(f));
  const check = f.calls.find((x) => x.sql.startsWith("SELECT 1 FROM targets"));
  assert.deepEqual(check.params, [1, "Main", "Giro"]);
  assert.match(check.sql, /t\.type = 'expense'/);
});

test("renameSource answers NAME_IN_USE when a write member has an unrelated source of the new name", async () => {
  const f = fakePool({
    source: giro,
    members: [5],
    rows: { "targets:1": [{ id: 7, name: "Giro" }], "sources:5": [{ id: 20, name: "Main" }, { id: 21, name: "giro" }] },
  });
  assert.deepEqual(await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool), { conflict: "NAME_IN_USE" });
  assert.ok(noWrites(f));
});

test("renameSource answers NAME_IN_USE when the new name is a vendor a write member pays", async () => {
  const f = fakePool({ source: giro, members: [5], rows: { "targets:1": [{ id: 7, name: "Giro" }] }, expenseTargets: [5] });
  assert.deepEqual(await renameSource({ sourceId: 11, userId: 1, name: "Main" }, f.pool), { conflict: "NAME_IN_USE" });
  assert.ok(noWrites(f));
});

test("renameSource case-only rename skips the vendor and member checks", async () => {
  const f = fakePool({ source: { ...giro, name: "giro" }, members: [5], rows: { "targets:1": [{ id: 7, name: "giro" }] }, expenseTargets: [1, 5] });
  const out = await renameSource({ sourceId: 11, userId: 1, name: "Giro" }, f.pool);
  assert.equal(out.name, "Giro");
  assert.ok(!f.sqls().some((x) => x.startsWith("SELECT 1 FROM")));
});
