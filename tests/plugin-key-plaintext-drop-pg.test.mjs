import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database on a server where the user may create databases" : false;

const SCRIPT = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "20261206140000_drop_plaintext_plugin_keys";
const NAME = `qp_drop_${process.pid}`;
const LEGACY_KEY = "b".repeat(32) + "fedcba9876543210fedcba9876543210";

const sha256 = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const stamp = (source) => source.split("/").find((part) => /^\d{14}_/.test(part)) ?? "";

let baseUrl;
const urls = {};

const run = (cwd, databaseUrl) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT], {
      cwd,
      env: { PATH: process.env.PATH, DATABASE_URL: databaseUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" },
    }, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr }));
  });

async function withClient(connectionString, fn) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function migrationsBefore(dir) {
  await cp(join(ROOT, "prisma", "migrations"), join(dir, "prisma", "migrations"), {
    recursive: true,
    filter: (source) => stamp(source) < MIGRATION,
  });
}

async function databaseWithKeys(suffix, seed) {
  const name = `${NAME}_${suffix}`;
  await withClient(baseUrl, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${name}"`);
    await client.query(`CREATE DATABASE "${name}"`);
  });
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${name}`;
  parsed.search = "";
  const target = parsed.toString();
  const dir = await mkdtemp(join(tmpdir(), "qp-drop-"));
  try {
    await migrationsBefore(dir);
    const before = await run(dir, target);
    assert.equal(before.code, 0, before.stdout + before.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await withClient(target, async (client) => {
    await client.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ('user_drop', 'drop@example.test', now())`);
    await seed(client);
  });
  urls[suffix] = target;
  return target;
}

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  baseUrl = url;
});

after(async () => {
  if (skip) return;
  await withClient(baseUrl, async (client) => {
    for (const suffix of Object.keys(urls)) await client.query(`DROP DATABASE IF EXISTS "${NAME}_${suffix}" WITH (FORCE)`);
  });
});

test("dropping the plaintext column keeps every key usable through its hash and removes the trigger and index", { skip }, async () => {
  const target = await databaseWithKeys("ok", async (client) => {
    await client.query(`INSERT INTO quicksystems.credentials (id, "userId", value) VALUES ('cred_legacy', 'user_drop', $1)`, [LEGACY_KEY]);
    await client.query(`INSERT INTO quicksystems.credentials (id, "userId", "keyHash", "keyPrefix") VALUES ('cred_new', 'user_drop', $1, 'new-key0')`, [sha256("new-key")]);
  });
  const applied = await run(ROOT, target);
  assert.equal(applied.code, 0, applied.stdout + applied.stderr);
  assert.match(applied.stdout, new RegExp(`applying ${MIGRATION}`));

  await withClient(target, async (client) => {
    const columns = await client.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'quicksystems' AND table_name = 'credentials'`);
    const names = columns.rows.map((row) => row.column_name);
    assert.equal(names.includes("value"), false);
    for (const kept of ["keyHash", "keyPrefix", "shopId", "label", "lastUsedAt"]) assert.ok(names.includes(kept), kept);

    const legacy = await client.query(`SELECT id FROM quicksystems.credentials WHERE "keyHash" = $1`, [sha256(LEGACY_KEY)]);
    assert.deepEqual(legacy.rows.map((row) => row.id), ["cred_legacy"]);
    const fresh = await client.query(`SELECT id FROM quicksystems.credentials WHERE "keyHash" = $1`, [sha256("new-key")]);
    assert.deepEqual(fresh.rows.map((row) => row.id), ["cred_new"]);

    const trigger = await client.query(`SELECT 1 FROM pg_trigger WHERE tgname = 'credentials_hash_plugin_key'`);
    assert.equal(trigger.rowCount, 0);
    const fn = await client.query(`SELECT to_regprocedure('quicksystems.credentials_hash_plugin_key()') AS fn`);
    assert.equal(fn.rows[0].fn, null);
    const index = await client.query(`SELECT 1 FROM pg_indexes WHERE schemaname = 'quicksystems' AND indexname = 'credentials_value_key'`);
    assert.equal(index.rowCount, 0);

    const exported = await client.query(`SELECT quicksystems.account_data_export('user_drop') AS data`);
    assert.equal(exported.rows[0].data.credentials.length, 2);
  });

  const again = await run(ROOT, target);
  assert.equal(again.code, 0, again.stderr);
  assert.match(again.stdout, /no pending migrations/);
  const sql = await readFile(join(ROOT, "prisma", "migrations", MIGRATION, "migration.sql"), "utf8");
  await withClient(target, async (client) => {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");
  });
});

test("the migration refuses and changes nothing when a plaintext key has no matching hash", { skip }, async () => {
  const target = await databaseWithKeys("bad", async (client) => {
    await client.query(`INSERT INTO quicksystems.credentials (id, "userId", value) VALUES ('cred_legacy', 'user_drop', $1)`, [LEGACY_KEY]);
    await client.query(`ALTER TABLE quicksystems.credentials DISABLE TRIGGER credentials_hash_plugin_key`);
    await client.query(`UPDATE quicksystems.credentials SET "keyHash" = repeat('0', 64) WHERE id = 'cred_legacy'`);
    await client.query(`ALTER TABLE quicksystems.credentials ENABLE TRIGGER credentials_hash_plugin_key`);
  });
  const refused = await run(ROOT, target);
  assert.notEqual(refused.code, 0);
  assert.match(refused.stderr, /a plugin key has no matching hash/);

  await withClient(target, async (client) => {
    const kept = await client.query(`SELECT value FROM quicksystems.credentials WHERE id = 'cred_legacy'`);
    assert.equal(kept.rows[0].value, LEGACY_KEY);
    const recorded = await client.query(`SELECT 1 FROM quicksystems._prisma_migrations WHERE migration_name = $1`, [MIGRATION]);
    assert.equal(recorded.rowCount, 0);
  });
});
