import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;

const tag = randomBytes(5).toString("hex");
const digits = () => String(BigInt(`0x${randomBytes(7).toString("hex")}`)).padStart(17, "1").slice(0, 17);

let pool;

async function rolledBack(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const q = async (sql, params = []) => (await client.query(sql, params)).rows;
    return await work(q);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function seller(q, id, extra = {}) {
  const columns = ["id", "email", '"updatedAt"', ...Object.keys(extra).map((name) => `"${name}"`)];
  const values = [id, `${id}@example.test`, new Date(), ...Object.values(extra)];
  await q(`INSERT INTO quicksystems.users (${columns.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})`, values);
}

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 2 });
});

after(async () => {
  await pool?.end();
});

test("payouts of a server the bot has left do not block deletion and are released with a history entry", { skip }, async () => {
  await rolledBack(async (q) => {
    const user = `user_r${tag}`;
    const gone = `8${digits()}`;
    const live = `9${digits()}`;
    await seller(q, user, { stripeAccountId: `acct_${tag}` });
    await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "ownerId", "pendingOwnerId", "pendingOwnerAt", "updatedAt") VALUES ($1, 'Gone', false, $2, NULL, NULL, now())`, [gone, user]);
    const blockers = async () => (await q(`SELECT quicksystems.account_deletion_blockers($1) AS b`, [user]))[0].b;
    assert.deepEqual(await blockers(), []);

    await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "ownerId", "updatedAt") VALUES ($1, 'Live', true, $2, now())`, [live, user]);
    assert.deepEqual((await blockers()).map((b) => b.code), ["guild_payouts"]);
    assert.deepEqual((await blockers())[0].items.map((item) => item.id), [live]);
    assert.equal((await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [user]))[0].r.status, "blocked");
    await q(`UPDATE quicksystems.guilds SET "ownerId" = NULL WHERE id = $1`, [live]);

    const [{ r }] = await q(`SELECT quicksystems.account_deletion_execute($1, 'quickshop') AS r`, [user]);
    assert.equal(r.status, "ok");
    assert.equal(r.removed.payoutsReleased, 1);
    const [guild] = await q(`SELECT "ownerId", "previousOwnerId", "ownerChangedAt" FROM quicksystems.guilds WHERE id = $1`, [gone]);
    assert.equal(guild.ownerId, null);
    assert.equal(guild.previousOwnerId, user);
    assert.ok(guild.ownerChangedAt instanceof Date);
    const events = await q(`SELECT action, "actorId", "fromUserId", "toUserId" FROM quicksystems.guild_payout_events WHERE "guildId" = $1`, [gone]);
    assert.deepEqual(events.map((event) => ({ ...event })), [{ action: "release", actorId: user, fromUserId: user, toUserId: null }]);
  });
});

test("deletion removes shop invites bound to the user's Discord id, and the export lists them", { skip }, async () => {
  await rolledBack(async (q) => {
    const user = `user_i${tag}`;
    const owner = `user_o${tag}`;
    const discordId = `5${digits()}`;
    await seller(q, user, { discordUsername: `now_${tag}` });
    await seller(q, owner);
    await q(`INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`, [`acc_i${tag}`, user, discordId]);
    const [shop] = await q(`INSERT INTO quicksystems.shops (name, "ownerId", "updatedAt") VALUES ('Shop', $1, now()) RETURNING id`, [owner]);
    const invite = async (name, fields) => {
      const base = { id: `inv_${name}${tag}`, shopId: shop.id, token: `tok_${name}${tag}`, expiresAt: new Date(Date.now() + 86_400_000), ...fields };
      const columns = Object.keys(base).map((column) => `"${column}"`);
      await q(`INSERT INTO quicksystems.shop_invites (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(base));
    };
    await invite("bound", { email: null, discordUsername: `old_${tag}`, discordUserId: discordId });
    await invite("other", { email: null, discordUsername: `someone_${tag}`, discordUserId: `4${digits()}` });

    const [{ e }] = await q(`SELECT quicksystems.account_data_export($1) AS e`, [user]);
    assert.deepEqual(e.shopInvitesReceived.map((row) => row.id), [`inv_bound${tag}`]);
    assert.equal(JSON.stringify(e.shopInvitesReceived).includes(`tok_bound${tag}`), false);

    const [{ r }] = await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [user]);
    assert.equal(r.status, "ok");
    assert.equal(r.removed.shopInvites, 1);
    const left = await q(`SELECT id FROM quicksystems.shop_invites WHERE "shopId" = $1 ORDER BY id`, [shop.id]);
    assert.deepEqual(left.map((row) => row.id), [`inv_other${tag}`]);
  });
});

test("deletion clears only the user's own throttle rows, never global or other users' budgets", { skip }, async () => {
  await rolledBack(async (q) => {
    const user = `a${tag}`;
    await seller(q, user);
    const others = [
      "admin-login:all",
      "admin-login:failed",
      `admin-login:${user}all`,
      `session-site:web_${user}:198.51.100.1`,
      `account-deletion:${user}x`,
      `x${user}`,
    ];
    const own = ["account-deletion", "account-export", "upload", "shop-invite", "stripe-scan", "redeliver:user", "webhook-test:user", "payouts:offer:user", "payouts:cancel:user"]
      .map((scope) => `${scope}:${user}`);
    for (const key of [...others, ...own]) {
      await q(`INSERT INTO quicksystems.rate_limits (key, count, "resetAt") VALUES ($1, 3, now() + interval '1 hour') ON CONFLICT (key) DO UPDATE SET count = 3`, [key]);
    }
    const [{ r }] = await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [user]);
    assert.equal(r.status, "ok");
    assert.equal(r.removed.rateLimits, own.length);
    const left = (await q(`SELECT key FROM quicksystems.rate_limits WHERE key = ANY($1) ORDER BY key`, [[...others, ...own]])).map((row) => row.key);
    assert.deepEqual(left, [...others].sort());
  });
});
