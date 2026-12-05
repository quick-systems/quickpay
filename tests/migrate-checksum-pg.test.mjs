import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { appendFile, cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;

const SCRIPT = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const MIGRATIONS = fileURLToPath(new URL("../prisma/migrations", import.meta.url));
const EDITED = "20261126030000_account_deletion";

let dir;

const run = (args, cwd) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      cwd,
      env: { PATH: process.env.PATH, DATABASE_URL: url, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" },
    }, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr }));
  });

async function checksums() {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT migration_name, checksum FROM quicksystems._prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name`);
    return rows;
  } finally {
    await client.end();
  }
}

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  dir = await mkdtemp(join(tmpdir(), "qp-migrate-"));
  await cp(MIGRATIONS, join(dir, "prisma", "migrations"), { recursive: true });
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

test("the runner reports applied migrations as unchanged when the files match", { skip }, async () => {
  const status = await run(["--status"], dir);
  assert.equal(status.code, 0, status.stderr);
  assert.doesNotMatch(status.stdout, /^changed /m);
  assert.match(status.stdout, new RegExp(`^applied +${EDITED}$`, "m"));
});

test("a migration edited after it was applied is reported and refused, and nothing is written", { skip }, async () => {
  const before = await checksums();
  await appendFile(join(dir, "prisma", "migrations", EDITED, "migration.sql"), "\nSELECT 1;\n");
  const status = await run(["--status"], dir);
  assert.equal(status.code, 1);
  assert.match(status.stdout, new RegExp(`^changed +${EDITED}$`, "m"));
  const apply = await run([], dir);
  assert.equal(apply.code, 1);
  assert.match(apply.stderr, new RegExp(`edited afterwards: ${EDITED}\\.`));
  assert.match(apply.stderr, /--reapply-changed/);
  assert.deepEqual(await checksums(), before);
});
