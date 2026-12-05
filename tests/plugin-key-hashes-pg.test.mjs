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
const MIGRATION = "20261205100000_plugin_key_hashes";
const LATER = (name) => name > MIGRATION;
const NAME = `qp_keys_${process.pid}`;
const LEGACY_KEY = "a".repeat(32) + "0123456789abcdef0123456789abcdef";

const sha256 = (value) => createHash("sha256").update(value, "utf8").digest("hex");

let freshUrl;

const run = (cwd) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT], {
      cwd,
      env: { PATH: process.env.PATH, DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" },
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

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  await withClient(url, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}"`);
    await client.query(`CREATE DATABASE "${NAME}"`);
  });
  parsed.pathname = `/${NAME}`;
  parsed.search = "";
  freshUrl = parsed.toString();

  const dir = await mkdtemp(join(tmpdir(), "qp-keys-"));
  try {
    await cp(join(ROOT, "prisma", "migrations"), join(dir, "prisma", "migrations"), {
      recursive: true,
      filter: (source) => !source.includes(MIGRATION) && !LATER(source.split("/").find((part) => /^\d{14}_/.test(part)) ?? ""),
    });
    const before = await run(dir);
    assert.equal(before.code, 0, before.stdout + before.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  await withClient(freshUrl, async (client) => {
    await client.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ('user_keys', 'keys@example.test', now())`);
    await client.query(`INSERT INTO quicksystems.shops (id, "ownerId", name, "updatedAt") VALUES ('shop_keys', 'user_keys', 'Keys', now())`);
    await client.query(`INSERT INTO quicksystems.credentials (id, "userId", value) VALUES ('cred_legacy', 'user_keys', $1)`, [LEGACY_KEY]);
  });

  const upTo = await mkdtemp(join(tmpdir(), "qp-keys-upto-"));
  try {
    await cp(join(ROOT, "prisma", "migrations"), join(upTo, "prisma", "migrations"), {
      recursive: true,
      filter: (source) => !LATER(source.split("/").find((part) => /^\d{14}_/.test(part)) ?? ""),
    });
    const applied = await run(upTo);
    assert.equal(applied.code, 0, applied.stdout + applied.stderr);
    assert.match(applied.stdout, new RegExp(`applying ${MIGRATION}`));
  } finally {
    await rm(upTo, { recursive: true, force: true });
  }
});

after(async () => {
  if (skip || !freshUrl) return;
  await withClient(url, (client) => client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`));
});

test("the migration backfills the hash and prefix of keys created before it, so plugins keep working", { skip }, async () => {
  await withClient(freshUrl, async (client) => {
    const { rows } = await client.query(`SELECT "keyHash", "keyPrefix", value FROM quicksystems.credentials WHERE id = 'cred_legacy'`);
    assert.equal(rows[0].keyHash, sha256(LEGACY_KEY));
    assert.equal(rows[0].keyPrefix, LEGACY_KEY.slice(0, 8));
    assert.equal(rows[0].value, LEGACY_KEY);
  });
});

test("keys the deployed quickshop still writes in plaintext get their hash from the trigger", { skip }, async () => {
  await withClient(freshUrl, async (client) => {
    const key = "f".repeat(64);
    const { rows } = await client.query(
      `INSERT INTO quicksystems.credentials (id, "userId", value) VALUES ('cred_old_app', 'user_keys', $1) RETURNING "keyHash", "keyPrefix"`,
      [key],
    );
    assert.equal(rows[0].keyHash, sha256(key));
    assert.equal(rows[0].keyPrefix, "ffffffff");
  });
});

test("new keys are stored without plaintext and keys bound to a shop go with it", { skip }, async () => {
  await withClient(freshUrl, async (client) => {
    const hash = sha256("new-key");
    await client.query(
      `INSERT INTO quicksystems.credentials (id, "userId", "shopId", "keyHash", "keyPrefix") VALUES ('cred_bound', 'user_keys', 'shop_keys', $1, 'new-key')`,
      [hash],
    );
    const { rows } = await client.query(`SELECT value, "keyHash" FROM quicksystems.credentials WHERE id = 'cred_bound'`);
    assert.equal(rows[0].value, null);
    assert.equal(rows[0].keyHash, hash);
    await assert.rejects(
      client.query(`INSERT INTO quicksystems.credentials (id, "userId", "keyHash", "keyPrefix") VALUES ('cred_dupe', 'user_keys', $1, 'x')`, [hash]),
      /credentials_keyHash_key/,
    );
    await client.query(`DELETE FROM quicksystems.shops WHERE id = 'shop_keys'`);
    const gone = await client.query(`SELECT id FROM quicksystems.credentials WHERE id = 'cred_bound'`);
    assert.equal(gone.rowCount, 0);
  });
});

test("the migration is safe to run again and the data export never carries key material", { skip }, async () => {
  const sql = await readFile(join(ROOT, "prisma", "migrations", MIGRATION, "migration.sql"), "utf8");
  await withClient(freshUrl, async (client) => {
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "quicksystems", public`);
    await client.query(sql);
    await client.query("COMMIT");
    const { rows } = await client.query(`SELECT "keyHash" FROM quicksystems.credentials WHERE id = 'cred_legacy'`);
    assert.equal(rows[0].keyHash, sha256(LEGACY_KEY));
    const exported = await client.query(`SELECT quicksystems.account_data_export('user_keys') AS data`);
    const text = JSON.stringify(exported.rows[0].data.credentials);
    assert.ok(exported.rows[0].data.credentials.length >= 1);
    for (const secret of [LEGACY_KEY, sha256(LEGACY_KEY), "keyHash", "value"]) assert.equal(text.includes(secret), false, secret);
  });
});
