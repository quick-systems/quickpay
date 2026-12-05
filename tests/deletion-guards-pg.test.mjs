import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;

const tag = randomBytes(5).toString("hex");
const digits = () => String(BigInt(`0x${randomBytes(7).toString("hex")}`)).padStart(17, "1").slice(0, 17);
const id = (prefix, name) => `${prefix}_t${tag}${name}`;
const U = { seller: id("user", "seller"), buyer: id("user", "buyer"), payee: id("user", "payee"), sub: id("user", "sub") };
const BUYER_DISCORD = `6${digits()}`;
const GUILD = `7${digits()}`;

let pool;
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;

async function user(key, extra = {}) {
  const columns = ["id", "email", '"updatedAt"', ...Object.keys(extra).map((name) => `"${name}"`)];
  const values = [U[key], `${key}.${tag}@example.test`, new Date(), ...Object.values(extra)];
  await q(`INSERT INTO quicksystems.users (${columns.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})`, values);
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER users_block_delete`);
    await client.query(`DELETE FROM quicksystems.sales WHERE id LIKE $1`, [`%t${tag}%`]);
    await client.query(`DELETE FROM quicksystems.guild_payout_events WHERE "guildId" = $1`, [GUILD]);
    await client.query(`DELETE FROM quicksystems.guilds WHERE id = $1`, [GUILD]);
    await client.query(`DELETE FROM quicksystems.accounts WHERE id LIKE $1`, [`%t${tag}%`]);
    await client.query(`DELETE FROM quicksystems.account_deletions WHERE "userId" = ANY($1)`, [Object.values(U)]);
    await client.query(`DELETE FROM quicksystems.users WHERE id = ANY($1)`, [Object.values(U)]);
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
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 4 });
  await user("seller", { stripeAccountId: `acct_${tag}s` });
  await user("buyer");
  await user("payee", { stripeAccountId: `acct_${tag}p` });
  await user("sub", { stripeSubscriptionId: `sub_${tag}`, accountType: "BASIC" });
  await q(`INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`,
    [id("acc", "buyer"), U.buyer, BUYER_DISCORD]);
});

after(async () => {
  if (skip) return;
  try {
    await cleanup();
  } finally {
    await pool?.end();
  }
});

test("the data export withholds a delivery code the bot feed would withhold", { skip }, async () => {
  const now = new Date();
  const sale = (key, fields) => {
    const base = { id: id("sale", key), sellerId: U.seller, source: "GUILD", itemName: "Key", amount: 10, discordUserId: BUYER_DISCORD, delivered: true, deliveryCode: `CODE-${key}-${tag}`, paymentIntentId: `pi_${tag}_${key}`, ...fields };
    const columns = Object.keys(base).map((name) => `"${name}"`);
    return q(`INSERT INTO quicksystems.sales (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(base));
  };
  await sale("clean", {});
  await sale("refunded", { refundedAt: now });
  await sale("open", { disputeId: `dp_${tag}_open`, disputedAt: now });
  await sale("lost", { disputeId: `dp_${tag}_lost`, disputedAt: now, disputeClosedAt: now, disputeOutcome: "lost" });
  await sale("won", { disputeId: `dp_${tag}_won`, disputedAt: now, disputeClosedAt: now, disputeOutcome: "won" });

  const [{ e }] = await q(`SELECT quicksystems.account_data_export($1) AS e`, [U.buyer]);
  const codes = Object.fromEntries(e.purchases.map((p) => [p.id.replace(`sale_t${tag}`, ""), p.deliveryCode]));
  assert.deepEqual(codes, {
    clean: `CODE-clean-${tag}`,
    refunded: null,
    open: null,
    lost: null,
    won: `CODE-won-${tag}`,
  });
  const raw = JSON.stringify(e);
  for (const key of ["refunded", "open", "lost"]) assert.equal(raw.includes(`CODE-${key}-${tag}`), false, key);
});

test("a stored subscription blocks deletion until Stripe reports it ended, whatever the plan says", { skip }, async () => {
  const blocked = async () => (await q(`SELECT quicksystems.account_deletion_blockers($1) AS b`, [U.sub]))[0].b.some((b) => b.code === "pro_subscription");
  assert.equal(await blocked(), true);
  for (const status of ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]) {
    await q(`UPDATE quicksystems.users SET "stripeSubscriptionStatus" = $2 WHERE id = $1`, [U.sub, status]);
    assert.equal(await blocked(), true, status);
  }
  for (const status of ["canceled", "incomplete_expired"]) {
    await q(`UPDATE quicksystems.users SET "stripeSubscriptionStatus" = $2 WHERE id = $1`, [U.sub, status]);
    assert.equal(await blocked(), false, status);
  }
  await q(`UPDATE quicksystems.users SET "accountType" = 'PRO' WHERE id = $1`, [U.sub]);
  assert.equal(await blocked(), true, "a PRO plan still blocks");
});

test("a payout claim racing a deletion either lands first and blocks it, or finds the account closed", { skip }, async () => {
  await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "updatedAt") VALUES ($1, 'Race', true, now())`, [GUILD]);
  const claimer = await pool.connect();
  const deleter = await pool.connect();
  try {
    await claimer.query("BEGIN");
    const live = await claimer.query(
      `UPDATE quicksystems.users SET "updatedAt" = now() WHERE id = $1 AND "deletedAt" IS NULL AND "deletionRequestedAt" IS NULL`,
      [U.payee]
    );
    assert.equal(live.rowCount, 1);

    let settled = false;
    const deletion = deleter.query(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.payee]).then((result) => {
      settled = true;
      return result.rows[0].r;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(settled, false, "the deletion waits for the claim's lock on the payee");

    await claimer.query(`UPDATE quicksystems.guilds SET "ownerId" = $2 WHERE id = $1 AND "ownerId" IS NULL`, [GUILD, U.payee]);
    await claimer.query("COMMIT");

    const result = await deletion;
    assert.equal(result.status, "blocked");
    assert.ok(result.blockers.some((b) => b.code === "guild_payouts"));
    const [row] = await q(`SELECT "deletedAt", "deletionRequestedAt" FROM quicksystems.users WHERE id = $1`, [U.payee]);
    assert.equal(row.deletedAt, null);
  } finally {
    claimer.release();
    deleter.release();
  }

  await q(`UPDATE quicksystems.guilds SET "ownerId" = NULL WHERE id = $1`, [GUILD]);
  const [{ r }] = await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.payee]);
  assert.equal(r.status, "ok");
  const late = await pool.query(
    `UPDATE quicksystems.users SET "updatedAt" = now() WHERE id = $1 AND "deletedAt" IS NULL AND "deletionRequestedAt" IS NULL`,
    [U.payee]
  );
  assert.equal(late.rowCount, 0, "a claim after the deletion finds no live payee");
});
