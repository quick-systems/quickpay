import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { promisify } from "node:util";

import pg from "pg";

const run = promisify(execFile);

test("grant-admin-role parses arguments strictly and refuses production looking URLs", async () => {
  const script = await import("../scripts/grant-admin-role.mjs");
  assert.equal(script.parseArgs(["123456789012345678"]).commit, false);
  assert.deepEqual(
    { ...script.parseArgs(["123456789012345678", "--commit", "--revoke", "--role", "themes_admin"]) },
    { discordId: "123456789012345678", role: "themes_admin", revoke: true, commit: true, yesProduction: false }
  );
  assert.throws(() => script.parseArgs([]), /Discord user id/);
  assert.throws(() => script.parseArgs(["user_abc"]), /Discord user id/);
  assert.throws(() => script.parseArgs(["123456789012345678", "--role", "owner"]), /unknown role/);
  assert.throws(() => script.parseArgs(["123456789012345678", "--force"]), /unknown argument/);
  assert.equal(script.productionLooking("postgresql://postgres@127.0.0.1:5432/impl_quickpay"), false);
  assert.equal(script.productionLooking("postgresql://postgres@localhost:5432/quickpay_prod"), true);
  assert.equal(script.productionLooking("postgresql://u:p@db.supabase.co:5432/postgres"), true);
  assert.equal(script.productionLooking("not a url"), true);

  const env = { PATH: process.env.PATH, DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres" };
  await assert.rejects(
    run(process.execPath, ["scripts/grant-admin-role.mjs", "123456789012345678", "--commit"], { cwd: new URL("..", import.meta.url), env }),
    (error) => error.code === 1 && /looks like a production database/.test(error.stderr)
  );
  await assert.rejects(
    run(process.execPath, ["scripts/grant-admin-role.mjs", "123456789012345678"], { cwd: new URL("..", import.meta.url), env: { PATH: process.env.PATH } }),
    (error) => error.code === 1 && /DATABASE_URL must be set explicitly/.test(error.stderr)
  );
  const source = await readFile(new URL("../scripts/grant-admin-role.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dotenv/);
});

const dbUrl = process.env.QUICKPAY_TEST_DATABASE_URL;
const dbSkip = dbUrl ? false : "set QUICKPAY_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied";

test("grant-admin-role grants and revokes on a local database, dry run by default, with audit rows", { skip: dbSkip }, async () => {
  const pool = new pg.Pool({ connectionString: dbUrl });
  const tag = randomBytes(5).toString("hex");
  const userId = `user_t${tag}role`;
  const discordId = `9${Date.now()}`.slice(0, 18);
  const env = { PATH: process.env.PATH, DATABASE_URL: dbUrl, DATABASE_SSL: "disable" };
  const cwd = new URL("..", import.meta.url);
  const script = (...args) => run(process.execPath, ["scripts/grant-admin-role.mjs", discordId, ...args], { cwd, env });
  const roles = async () => (await pool.query(`SELECT "role", "grantedBy" FROM quicksystems.admin_roles WHERE "userId" = $1`, [userId])).rows;
  const audit = async () => (await pool.query(`SELECT "action", "app", "targetType", "detail" FROM quicksystems.admin_audit_log WHERE "targetId" = $1 ORDER BY "createdAt"`, [userId])).rows;
  try {
    await assert.rejects(script(), (error) => /no account is linked/.test(error.stderr));
    await pool.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [userId, `${userId}@example.test`]);
    await pool.query(
      `INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`,
      [`acc_${tag}`, userId, discordId]
    );

    const dry = await script();
    assert.match(dry.stdout, /"change":"grant"/);
    assert.match(dry.stdout, /dry run/);
    assert.deepEqual(await roles(), []);

    await script("--commit");
    assert.deepEqual(await roles(), [{ role: "themes_admin", grantedBy: null }]);
    const again = await script("--commit");
    assert.match(again.stdout, /nothing to change/);
    await assert.rejects(pool.query(`INSERT INTO quicksystems.admin_roles ("userId", "role") VALUES ($1, 'owner')`, [userId]));

    await script("--revoke", "--commit");
    assert.deepEqual(await roles(), []);
    const rows = await audit();
    assert.deepEqual(rows.map((row) => [row.action, row.app, row.targetType]), [
      ["role_granted", "quickpay", "user"],
      ["role_revoked", "quickpay", "user"],
    ]);
    assert.equal(rows[0].detail.discordId, discordId);

    await script("--commit");
    await pool.query(`UPDATE quicksystems.users SET "deletedAt" = now() WHERE id = $1`, [userId]);
    assert.deepEqual(await roles(), []);
    await assert.rejects(script("--commit"), (error) => /is deleted/.test(error.stderr));
  } finally {
    await pool.query(`ALTER TABLE quicksystems.admin_audit_log DISABLE TRIGGER admin_audit_log_append_only`);
    await pool.query(`DELETE FROM quicksystems.admin_audit_log WHERE "targetId" = $1`, [userId]);
    await pool.query(`ALTER TABLE quicksystems.admin_audit_log ENABLE TRIGGER admin_audit_log_append_only`);
    await pool.query(`DELETE FROM quicksystems.accounts WHERE "userId" = $1`, [userId]);
    await pool.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER USER`).catch(() => {});
    await pool.query(`DELETE FROM quicksystems.users WHERE id = $1`, [userId]).catch(() => {});
    await pool.query(`ALTER TABLE quicksystems.users ENABLE TRIGGER USER`).catch(() => {});
    await pool.end();
  }
});
