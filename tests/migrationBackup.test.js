const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { backupPlan, pgDumpArgs, backupMode } = require("../utils/migrationBackup");

const ROOT = path.join("/srv", "finx");
const NOW = new Date("2026-11-28T09:15:30.123Z");

test("backupMode defaults to auto and accepts off/required", () => {
  assert.strictEqual(backupMode(undefined), "auto");
  assert.strictEqual(backupMode(""), "auto");
  assert.strictEqual(backupMode(" OFF "), "off");
  assert.strictEqual(backupMode("required"), "required");
  assert.strictEqual(backupMode("yes"), "auto");
});

test("no pending migration -> skip", () => {
  const p = backupPlan(["001.sql", "002.sql"], ["001.sql", "002.sql"], "auto", ROOT, NOW);
  assert.deepStrictEqual(p, { action: "skip", reason: "nothing pending" });
});

test("fresh database (no migration ran yet) -> skip", () => {
  const p = backupPlan(["001.sql", "002.sql"], [], "auto", ROOT, NOW);
  assert.deepStrictEqual(p, { action: "skip", reason: "fresh database" });
});

test("mode off -> skip even with pending migrations", () => {
  const p = backupPlan(["001.sql", "002.sql"], ["001.sql"], "off", ROOT, NOW);
  assert.deepStrictEqual(p, { action: "skip", reason: "MIGRATE_BACKUP=off" });
});

test("pending migrations on an existing database -> dump named after the first pending file", () => {
  const p = backupPlan(["031-transfer-type.sql", "030-purge.sql", "032-accounts.sql"], ["030-purge.sql"], "auto", ROOT, NOW);
  assert.strictEqual(p.action, "run");
  assert.strictEqual(p.required, false);
  assert.strictEqual(p.dir, path.join(ROOT, "backups"));
  assert.strictEqual(p.file, path.join(ROOT, "backups", "pre-migrate-031-transfer-type-20261128T091530Z.dump"));
});

test("required mode marks the plan required", () => {
  const p = backupPlan(["001.sql", "002.sql"], ["001.sql"], "required", ROOT, NOW);
  assert.strictEqual(p.required, true);
});

test("pgDumpArgs passes connection values as separate arguments and never the password", () => {
  const args = pgDumpArgs({ DB_HOST: "db", DB_PORT: "5433", DB_USER: "finx", DB_NAME: "finx; rm -rf /", DB_PASSWORD: "s3cret" }, "/b/x.dump");
  assert.deepStrictEqual(args, ["-h", "db", "-p", "5433", "-U", "finx", "-d", "finx; rm -rf /", "-Fc", "-f", "/b/x.dump"]);
  assert.ok(!args.includes("s3cret"));
});

test("pgDumpArgs leaves out unset connection values", () => {
  assert.deepStrictEqual(pgDumpArgs({ DB_NAME: "finx" }, "/b/x.dump"), ["-d", "finx", "-Fc", "-f", "/b/x.dump"]);
});
