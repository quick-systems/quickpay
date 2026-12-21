import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;

const SCRIPT = fileURLToPath(new URL("../scripts/import-legacy.mjs", import.meta.url));
const tag = randomBytes(5).toString("hex");
const digits = () => String(BigInt(`0x${randomBytes(7).toString("hex")}`)).padStart(17, "1").slice(0, 17);
const id = (name) => `user_t${tag}${name}`;
const U = { erased: id("erased"), live: id("live"), fresh: id("fresh"), nomail: id("nomail"), twin: id("twin") };
const EMAIL = { erased: `erased.${tag}@example.test`, live: `live.${tag}@example.test`, fresh: `fresh.${tag}@example.test`, twin: `twin.${tag}@example.test` };
const G = { owned: `9${digits()}`, unnamed: `8${digits()}`, fresh: `7${digits()}` };
const ORIGIN = {
  erased: `https://erased-${tag}.example`,
  live: `https://live-${tag}.example`,
  shared: `https://shared-${tag}.example`,
};
const OWNER_WEBHOOK = `https://discord.com/api/webhooks/1/owner-${tag}`;
const DUMP_WEBHOOK = `https://discord.com/api/webhooks/2/dump-${tag}`;

let pool;
let dir;
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;

const notify = (webhook, enabled) =>
  JSON.stringify({ enabled, webhook_url: webhook, notifications: { on_payment_init: 1, on_payment_success: 1, on_payment_failure: 1 } }).replace(/"/g, '\\"');

function dump() {
  return `
CREATE TABLE \`users\` (
  \`id\` varchar(64) NOT NULL,
  \`email\` varchar(255) DEFAULT NULL,
  \`name\` varchar(255) DEFAULT NULL,
  \`avatar\` varchar(255) DEFAULT NULL,
  \`account_type\` varchar(16) DEFAULT NULL,
  \`balance\` decimal(10,2) DEFAULT NULL,
  \`products_sold\` int DEFAULT NULL,
  \`delete_token\` varchar(64) DEFAULT NULL
);
CREATE TABLE \`guilds\` (
  \`guild_id\` varchar(32) NOT NULL,
  \`guild_name\` varchar(255) DEFAULT NULL,
  \`is_bot_added\` varchar(1) DEFAULT NULL,
  \`has_subscribed\` varchar(1) DEFAULT NULL,
  \`webhook_notifications\` text
);
CREATE TABLE \`stripe_data\` (
  \`guild_id\` varchar(32) NOT NULL,
  \`setup_completed\` varchar(1) DEFAULT NULL,
  \`subscription_id\` varchar(64) DEFAULT NULL
);
CREATE TABLE \`websites\` (
  \`id\` varchar(64) NOT NULL,
  \`domain\` varchar(255) DEFAULT NULL,
  \`owner_name\` varchar(255) DEFAULT NULL,
  \`owner_id\` varchar(64) DEFAULT NULL,
  \`redirect_url\` varchar(255) DEFAULT NULL,
  \`has_subscribed\` varchar(1) DEFAULT NULL,
  \`subscription_id\` varchar(64) DEFAULT NULL,
  \`checkout_buttons\` text
);
INSERT INTO \`users\` VALUES
  ('${U.erased}','${EMAIL.erased}','Erased ${tag}','https://cdn.example/erased.png','pro','99.00',5,'tok_${tag}'),
  ('${U.live}','${EMAIL.live.toUpperCase()}','Shared ${tag}',NULL,'basic','12.50',3,NULL),
  ('${U.fresh}','${EMAIL.fresh}','Fresh ${tag}',NULL,'basic','0',0,NULL),
  ('${U.nomail}',NULL,'shared ${tag} ',NULL,'basic','0',0,NULL),
  ('${U.twin}','${EMAIL.twin}','Twin ${tag}',NULL,'basic','0',0,NULL);
INSERT INTO \`guilds\` VALUES
  ('${G.owned}','Dump Owned','1','1','${notify(DUMP_WEBHOOK, 0)}'),
  ('${G.unnamed}','Dump Unnamed','1','0','${notify(DUMP_WEBHOOK, 1)}'),
  ('${G.fresh}','Dump Fresh','1','0','${notify(DUMP_WEBHOOK, 1)}');
INSERT INTO \`stripe_data\` VALUES ('${G.owned}','1','sub_dump_${tag}');
INSERT INTO \`websites\` VALUES
  ('w1','erased-${tag}.example','Erased ${tag}','${U.erased}','https://erased-${tag}.example/thanks','1','sub_w1',NULL),
  ('w2','live-${tag}.example','Shared ${tag}','${U.live}',NULL,'0',NULL,NULL),
  ('w3','shared-${tag}.example','Shared ${tag}',NULL,NULL,'0',NULL,NULL),
  ('w4','named-${tag}.example','Fresh ${tag}','',NULL,'0',NULL,NULL);
`;
}

function run(file, ...args) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [SCRIPT, file, ...args],
      { cwd: dir, env: { PATH: process.env.PATH, DATABASE_URL: url, DATABASE_SSL: "disable" }, timeout: 60_000 },
      (error, stdout, stderr) => (error ? reject(new Error(`${error.message}\n${stdout}\n${stderr}`)) : resolve(stdout))
    );
  });
}

async function guilds() {
  return q(
    `SELECT id, name, "ownerId", "webhookUrl", "notifyOnSale", notifications, "subscriptionId", subscribed FROM quicksystems.guilds WHERE id = ANY($1) ORDER BY id`,
    [Object.values(G)]
  );
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER users_block_delete`);
    await client.query(`DELETE FROM quicksystems.websites WHERE "ownerId" = ANY($1) OR domain LIKE $2`, [Object.values(U), `%${tag}%`]);
    await client.query(`DELETE FROM quicksystems.guilds WHERE id = ANY($1)`, [Object.values(G)]);
    await client.query(`DELETE FROM quicksystems.account_deletions WHERE "userId" = ANY($1)`, [Object.values(U)]);
    await client.query(`DELETE FROM quicksystems.users WHERE id = ANY($1) OR email LIKE $2`, [Object.values(U), `%.${tag}@example.test`]);
    await client.query(`ALTER TABLE quicksystems.users ENABLE TRIGGER users_block_delete`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 2 });
  dir = await mkdtemp(join(tmpdir(), "qp-legacy-"));

  await q(`INSERT INTO quicksystems.users (id, email, name, "accountType", balance, "updatedAt") VALUES ($1, $2, $3, 'PRO', 99, now())`, [U.erased, EMAIL.erased, `Erased ${tag}`]);
  await q(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "redirectUrl", "updatedAt") VALUES ($1, $2, $3, $4, now())`, [`web_t${tag}e`, U.erased, ORIGIN.erased, `${ORIGIN.erased}/thanks`]);
  const [{ r }] = await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.erased]);
  assert.equal(r.status, "ok", JSON.stringify(r));

  await q(`INSERT INTO quicksystems.users (id, email, name, balance, "updatedAt") VALUES ($1, $2, NULL, 0, now())`, [`user_t${tag}livenew`, EMAIL.live]);
  await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "ownerId", "webhookUrl", "notifyOnSale", notifications, "updatedAt") VALUES ($1, 'Owned', true, $2, $3, true, $4, now())`,
    [G.owned, `user_t${tag}livenew`, OWNER_WEBHOOK, JSON.stringify({ checkoutStarted: false, paymentSuccess: true, paymentFailed: false })]);
  await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "webhookUrl", "notifyOnSale", "updatedAt") VALUES ($1, NULL, true, NULL, false, now())`, [G.unnamed]);
});

after(async () => {
  if (skip) return;
  try {
    await cleanup();
  } finally {
    await pool?.end();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

test("a legacy re-import never restores an erased account, never overwrites a guild set up in the new app, and maps owners safely", { skip }, async () => {
  const file = join(dir, "dump.sql");
  await writeFile(file, dump());
  const guildsBefore = await guilds();

  const dry = await run(file);
  assert.match(dry, /MODE: DRY RUN/);
  const summary = dry.split("\n").find((line) => line.startsWith("=== skipped:"));
  assert.ok(summary, dry);
  for (const part of ["users deleted 1", "users maybe_deleted 2", "users no_email 1", "guilds exists 1", "websites maybe_deleted 1", "websites ambiguous 1", "websites name_only 1"]) {
    assert.ok(summary.includes(part), `${part} missing from ${summary}`);
  }
  assert.match(dry, new RegExp(`SKIP {4}https://named-${tag}\\.example - its owner is known only by the name`));
  assert.deepEqual(await guilds(), guildsBefore, "a dry run writes nothing");

  const trusting = await run(file, "--trust-owner-names");
  assert.match(trusting, new RegExp(`BY NAME https://named-${tag}\\.example`), "with the flag, every owner matched by name is listed for review");
  assert.ok(!trusting.includes("websites name_only"), trusting);

  const out = await run(file, "--commit");
  assert.match(out, /never restores a deleted account/);

  const [erased] = await q(`SELECT email, name, image, "deleteToken", "accountType", balance::text AS balance, "deletedAt" FROM quicksystems.users WHERE id = $1`, [U.erased]);
  assert.ok(erased.deletedAt);
  assert.equal(erased.email, `deleted+${U.erased}@deleted.invalid`);
  assert.equal(erased.name, null);
  assert.equal(erased.image, null);
  assert.equal(erased.deleteToken, null);
  assert.equal(
    (await q(`SELECT count(*)::int AS n FROM quicksystems.users WHERE lower(email) = $1`, [EMAIL.erased]))[0].n,
    0,
    "the erased email is never written back"
  );
  assert.deepEqual(await q(`SELECT id FROM quicksystems.websites WHERE domain = $1`, [ORIGIN.erased]), [], "the erased owner's website is not re-registered");

  const [live] = await q(`SELECT id, email, name, balance::text AS balance, "productsSold" FROM quicksystems.users WHERE lower(email) = $1`, [EMAIL.live]);
  assert.deepEqual(live, { id: `user_t${tag}livenew`, email: EMAIL.live, name: `Shared ${tag}`, balance: "12.50", productsSold: 3 });
  assert.equal((await q(`SELECT count(*)::int AS n FROM quicksystems.users WHERE id = ANY($1)`, [[U.live, U.fresh, U.nomail, U.twin]]))[0].n, 0);

  const sites = await q(`SELECT domain, "ownerId" FROM quicksystems.websites WHERE domain = ANY($1) ORDER BY domain`, [Object.values(ORIGIN)]);
  assert.deepEqual(sites, [{ domain: ORIGIN.live, ownerId: `user_t${tag}livenew` }]);

  const { owned, unnamed, fresh } = G;
  const final = Object.fromEntries((await guilds()).map((row) => [row.id, row]));
  const ownedBefore = guildsBefore.find((row) => row.id === owned);
  assert.deepEqual(final[owned], ownedBefore, "an owned guild keeps every setting from the new app");
  assert.equal(final[owned].webhookUrl, OWNER_WEBHOOK);
  assert.equal(final[unnamed].name, "Dump Unnamed");
  assert.equal(final[unnamed].webhookUrl, null, "only the empty name is filled");
  assert.equal(final[unnamed].notifyOnSale, false);
  assert.equal(final[fresh].name, "Dump Fresh");
  assert.equal(final[fresh].webhookUrl, DUMP_WEBHOOK);
  assert.equal(final[fresh].ownerId, null);

  const again = await run(file, "--commit");
  assert.ok(again.includes("users deleted 1"));
  assert.deepEqual(Object.fromEntries((await guilds()).map((row) => [row.id, row])), final, "a second run changes nothing");
});
