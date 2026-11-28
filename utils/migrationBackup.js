// pg_dump of an existing database before pending migrations run (MIGRATE_BACKUP=off|auto|required).
const path = require("path");
const fs = require("fs").promises;
const { execFile } = require("child_process");

function backupMode(value) {
  const v = String(value || "").trim().toLowerCase();
  return v === "off" || v === "required" ? v : "auto";
}

function stamp(now) {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

function backupPlan(migrationFiles, ranMigrations, mode, repoRoot, now) {
  const pending = migrationFiles.filter((f) => !ranMigrations.includes(f)).sort();
  if (pending.length === 0) return { action: "skip", reason: "nothing pending" };
  if (ranMigrations.length === 0) return { action: "skip", reason: "fresh database" };
  if (mode === "off") return { action: "skip", reason: "MIGRATE_BACKUP=off" };
  const dir = path.join(repoRoot, "backups");
  const name = `pre-migrate-${pending[0].replace(/\.sql$/, "")}-${stamp(now)}.dump`;
  return { action: "run", required: mode === "required", dir, file: path.join(dir, name) };
}

function pgDumpArgs(env, file) {
  const args = [];
  if (env.DB_HOST) args.push("-h", env.DB_HOST);
  if (env.DB_PORT) args.push("-p", String(env.DB_PORT));
  if (env.DB_USER) args.push("-U", env.DB_USER);
  if (env.DB_NAME) args.push("-d", env.DB_NAME);
  args.push("-Fc", "-f", file);
  return args;
}

/** Runs the plan. Throws only when the dump fails and the plan is required. Old dumps are never pruned. */
async function runBackup(plan, env = process.env, log = console) {
  if (plan.action !== "run") {
    log.log(`Pre-migration backup skipped: ${plan.reason}.`);
    return null;
  }
  try {
    await fs.mkdir(plan.dir, { recursive: true, mode: 0o700 });
    await new Promise((resolve, reject) => {
      execFile(
        "pg_dump",
        pgDumpArgs(env, plan.file),
        { env: { ...process.env, PGPASSWORD: env.DB_PASSWORD || "" }, timeout: 10 * 60 * 1000 },
        (err, _stdout, stderr) => (err ? reject(new Error(`${err.message} ${stderr || ""}`.trim())) : resolve()),
      );
    });
    await fs.chmod(plan.file, 0o600);
    log.log(`Pre-migration backup written: ${plan.file}`);
    return plan.file;
  } catch (err) {
    await fs.rm(plan.file, { force: true }).catch(() => {});
    if (plan.required) throw new Error(`Pre-migration backup failed (MIGRATE_BACKUP=required): ${err.message}`);
    log.warn(`WARNING: pre-migration backup failed, migrations continue without it: ${err.message}`);
    return null;
  }
}

module.exports = { backupMode, backupPlan, pgDumpArgs, runBackup };
