import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { after, before, test } from "node:test";

import pg from "pg";

import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const QUICKSHOP = new URL("../../quickshop/src/", import.meta.url);
const hasQuickshop = existsSync(QUICKSHOP);

const tag = randomBytes(5).toString("hex");
const digits = () => String(BigInt(`0x${randomBytes(7).toString("hex")}`)).padStart(17, "1").slice(0, 17);
const id = (prefix, name) => `${prefix}_t${tag}${name}`;

const U = { a: id("user", "a"), b: id("user", "b"), c: id("user", "c"), d: id("user", "d") };
const D = { a: `1${digits()}`, b: `2${digits()}`, c: `3${digits()}`, d: `4${digits()}`, other: `5${digits()}` };
const EMAIL = { a: `alice.${tag}@example.test`, b: `bob.${tag}@example.test`, c: `carol.${tag}@example.test`, d: `dave.${tag}@example.test` };
const NAME = { a: `Alice ${tag}`, b: `Bob ${tag}`, c: `Carol ${tag}`, d: `Dave ${tag}` };
const HANDLE = { a: `alice_${tag}`, b: `bob_${tag}`, c: `carol_${tag}`, d: `dave_${tag}` };
const TOKEN = { a: `sess_${tag}_a`, aOld: `sess_${tag}_a_old`, aStale: `sess_${tag}_a_stale`, b: `sess_${tag}_b`, c: `sess_${tag}_c`, d: `sess_${tag}_d` };
const G1 = `9${digits()}`;
const G2 = `8${digits()}`;
const W = { a: id("web", "a"), b: id("web", "b") };
const SHOP = id("shop", "b");
const SECRETS = {
  webhookSecret: `whsec_${tag}_a`,
  credential: `key_${tag}_a`,
  refresh: `rt_${tag}_a`,
  access: `at_${tag}_a`,
  domain: `alice-${tag}.example`,
  webhookUrl: `https://hooks.alice-${tag}.example/qp`,
  redirect: `https://alice-${tag}.example/thanks`,
};

let pool;
let prisma;
const revokes = [];

const q = async (sql, params = []) => (await pool.query(sql, params)).rows;

async function seed() {
  const now = new Date();
  const old = new Date(Date.now() - 40 * 24 * 3600 * 1000);
  await q(`INSERT INTO quicksystems.users (id, name, email, "emailVerified", image, "accountType", "stripeAccountId", "stripeCustomerId", "stripeSubscriptionId", "deleteToken", "discordUsername", "updatedAt")
           VALUES ($1, $2, $3, now(), $4, 'PRO', $5, $6, $7, $8, $9, now())`,
    [U.a, NAME.a, EMAIL.a, `https://cdn.discordapp.com/avatars/${D.a}/abc.png`, `acct_${tag}a`, `cus_${tag}a`, `sub_${tag}a`, `deltok_${tag}.1`, HANDLE.a]);
  await q(`INSERT INTO quicksystems.users (id, name, email, image, "stripeAccountId", "stripeCustomerId", "discordUsername", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
    [U.b, NAME.b, EMAIL.b, `https://cdn.discordapp.com/avatars/${D.b}/b.png`, `acct_${tag}b`, `cus_${tag}b`, HANDLE.b]);
  await q(`INSERT INTO quicksystems.users (id, name, email, image, "discordUsername", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())`,
    [U.c, NAME.c, EMAIL.c, `https://cdn.discordapp.com/avatars/${D.c}/c.png`, HANDLE.c]);
  await q(`INSERT INTO quicksystems.users (id, name, email, "discordUsername", "stripeAccountId", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())`,
    [U.d, NAME.d, EMAIL.d, HANDLE.d, `acct_${tag}d`]);

  const account = (user, discord, scope, refresh, access) =>
    q(`INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId", refresh_token, access_token, scope) VALUES ($1, $2, 'oauth', 'discord', $3, $4, $5, $6)`,
      [id("acc", user), U[user], discord, refresh, access, scope]);
  await account("a", D.a, "identify email guilds guilds.members.read", SECRETS.refresh, SECRETS.access);
  await account("b", D.b, "identify email guilds guilds.members.read", `rt_${tag}_b`, `at_${tag}_b`);
  await account("c", D.c, "identify email", `rt_${tag}_c`, `at_${tag}_c`);
  await account("d", D.d, "identify email", null, `at_${tag}_d`);

  const session = (key, user, createdAt) =>
    q(`INSERT INTO quicksystems.sessions (id, "sessionToken", "userId", expires, "createdAt") VALUES ($1, $2, $3, now() + interval '30 days', $4)`,
      [id("ses", key), TOKEN[key], U[user], createdAt]);
  await session("a", "a", now);
  await session("aOld", "a", old);
  await session("aStale", "a", new Date(Date.now() - 11 * 60 * 1000));
  await session("b", "b", now);
  await session("c", "c", now);
  await session("d", "d", now);

  await q(`INSERT INTO quicksystems.verification_tokens (identifier, token, expires) VALUES ($1, $2, now() + interval '1 day')`, [EMAIL.a, `vt_${tag}_a`]);
  const keyHash = (key) => createHash("sha256").update(key, "utf8").digest("hex");
  await q(`INSERT INTO quicksystems.credentials (id, "userId", "keyHash", "keyPrefix", label) VALUES ($1, $2, $3, $4, 'server'), ($5, $6, $7, $8, 'b'), ($9, $10, $11, $12, 'c')`,
    [id("cred", "a"), U.a, keyHash(SECRETS.credential), SECRETS.credential.slice(0, 8), id("cred", "b"), U.b, keyHash(`key_${tag}_b`), "key_b", id("cred", "c"), U.c, keyHash(`key_${tag}_c`), "key_c"]);
  await q(`INSERT INTO quicksystems.withdrawals (id, "userId", amount, status) VALUES ($1, $2, 50.00, 'PAID'), ($3, $2, 10.00, 'PENDING'), ($4, $5, 20.00, 'PAID'), ($6, $7, 5.00, 'PAID')`,
    [id("with", "a1"), U.a, id("with", "a2"), id("with", "b1"), U.b, id("with", "c1"), U.c]);

  await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "ownerId", "pendingOwnerId", "pendingOwnerAt", "webhookUrl", "updatedAt") VALUES ($1, 'Bob Server', true, $2, $3, now(), 'https://discord.com/api/webhooks/1/x', now())`, [G1, U.b, U.a]);
  await q(`INSERT INTO quicksystems.guilds (id, name, "botAdded", "ownerId", "previousOwnerId", "ownerChangedAt", "updatedAt") VALUES ($1, 'Former Carol Server', true, $2, $3, now(), now())`, [G2, U.b, U.c]);
  await q(`INSERT INTO quicksystems.guild_products (id, "guildId", name, price, currency, "updatedAt") VALUES ($1, $2, 'VIP', 30.00, 'PLN', now())`, [id("gprod", "1"), G1]);
  await q(`INSERT INTO quicksystems.guild_payout_events (id, "guildId", action, "actorId", "fromUserId", "toUserId") VALUES ($1, $2, 'offer', $3, $3, $4)`, [id("gpev", "1"), G1, U.b, U.a]);

  await q(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "redirectUrl", subscribed, "webhookUrl", "webhookSecret", "updatedAt") VALUES ($1, $2, $3, $4, true, $5, $6, now()), ($7, $8, $9, null, true, null, null, now())`,
    [W.a, U.a, SECRETS.domain, SECRETS.redirect, SECRETS.webhookUrl, SECRETS.webhookSecret, W.b, U.b, `bob-${tag}.example`]);
  await q(`INSERT INTO quicksystems.checkout_buttons (id, "websiteId", name, price, "redirectUrl", "updatedAt") VALUES ($1, $2, 'Rank', 25.00, $3, now()), ($4, $5, 'Bob rank', 9.00, null, now())`,
    [id("btn", "a"), W.a, `${SECRETS.redirect}/button`, id("btn", "b"), W.b]);

  const sale = (key, seller, fields) => {
    const columns = ["id", '"sellerId"', ...Object.keys(fields).map((name) => `"${name}"`)];
    const values = [id("sale", key), U[seller], ...Object.values(fields)];
    return q(`INSERT INTO quicksystems.sales (${columns.join(", ")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")})`, values);
  };
  await sale("a1", "a", { source: "WEBSITE", websiteId: W.a, buttonId: id("btn", "a"), itemName: "Rank", amount: 25, currency: "PLN", applicationFeeAmount: 125, customerEmail: `buyer1.${tag}@example.test`, paymentIntentId: `pi_${tag}_a1` });
  await sale("a2", "a", { source: "WEBSITE", websiteId: W.a, itemName: "Rank", amount: 10, applicationFeeAmount: 50, refundedAt: now, paymentIntentId: `pi_${tag}_a2` });
  await sale("a3", "a", { source: "WEBSITE", websiteId: W.a, itemName: "Rank", amount: 15, applicationFeeAmount: 75, paymentIntentId: `pi_${tag}_a3`, disputeId: `dp_${tag}`, disputeStatus: "needs_response", disputedAt: now });
  await sale("b1", "b", { source: "GUILD", guildId: G1, itemName: "VIP", amount: 30, applicationFeeAmount: 150, discordUserId: D.a, customerEmail: EMAIL.a, deliveryCode: `CODE-${tag}`, delivered: true, paymentIntentId: `pi_${tag}_b1` });
  await sale("b2", "b", { source: "GUILD", guildId: G1, itemName: "VIP", amount: 12, applicationFeeAmount: 60, discordUserId: D.c, paymentIntentId: `pi_${tag}_b2` });
  await sale("b3", "b", { source: "GUILD", guildId: G1, itemName: "VIP", amount: 8, discordUserId: D.other, paymentIntentId: `pi_${tag}_b3` });
  await sale("c1", "c", { source: "GUILD", guildId: G2, itemName: "Old item", amount: 40, applicationFeeAmount: 200, discordUserId: D.other, paymentIntentId: `pi_${tag}_c1` });
  await sale("d1", "d", { source: "GUILD", itemName: "Thing", amount: 7, paymentIntentId: `pi_${tag}_d1` });
  await q(`INSERT INTO quicksystems.product_codes (id, "productId", code, "saleId", "soldAt") VALUES ($1, $2, $3, $4, now())`, [id("pcode", "1"), id("gprod", "1"), `CODE-${tag}`, id("sale", "b1")]);

  await q(`INSERT INTO quicksystems.shops (id, "ownerId", name, logo, "networkIp", "updatedAt") VALUES ($1, $2, 'Bob Shop', 'https://r2.example/logo.png', 'play.bob.example', now())`, [SHOP, U.b]);
  await q(`INSERT INTO quicksystems.categories (id, "shopId", name) VALUES ($1, $2, 'Ranks')`, [id("cat", "1"), SHOP]);
  await q(`INSERT INTO quicksystems.products (id, "shopId", name, price, "categoryId", "updatedAt") VALUES ($1, $2, 'MVP', 20.00, $3, now())`, [id("prod", "1"), SHOP, id("cat", "1")]);
  await q(`INSERT INTO quicksystems.promo_codes (id, "shopId", code, "discountPercent") VALUES ($1, $2, $3, 10)`, [id("code", "1"), SHOP, `SAVE${tag}`]);
  await q(`INSERT INTO quicksystems.vouchers (id, "shopId", "productId", code, "redeemedByNick") VALUES ($1, $2, $3, $4, 'SomeNick')`, [id("vouch", "1"), SHOP, id("prod", "1"), `V${tag}`]);
  await q(`INSERT INTO quicksystems.orders (id, "shopId", "productId", "productName", price, currency, nickname, "customerEmail", "paymentIntentId", "applicationFeeAmount", delivered) VALUES
           ($1, $4, $5, 'MVP', 20.00, 'PLN', 'AliceMC', $6, $7, 100, true),
           ($2, $4, $5, 'MVP', 20.00, 'PLN', 'CarolMC', $8, $9, 100, false),
           ($3, $4, $5, 'MVP', 18.00, 'PLN', 'Stranger', $10, $11, 90, true)`,
    [id("order", "1"), id("order", "2"), id("order", "3"), SHOP, id("prod", "1"), EMAIL.a, `pi_${tag}_o1`, EMAIL.c, `pi_${tag}_o2`, `stranger.${tag}@example.test`, `pi_${tag}_o3`]);
  await q(`INSERT INTO quicksystems.shop_members (id, "shopId", "userId", "invitedById") VALUES ($1, $3, $4, $6), ($2, $3, $5, $6)`, [id("member", "a"), id("member", "c"), SHOP, U.a, U.c, U.b]);
  await q(`INSERT INTO quicksystems.shop_invites (id, "shopId", email, "discordUsername", token, "invitedById", "acceptedAt", "expiresAt") VALUES
           ($1, $5, $6, null, $9, $13, null, now() + interval '7 days'),
           ($2, $5, null, $7, $10, $13, now(), now() + interval '7 days'),
           ($3, $5, null, $8, $11, $13, now(), now() + interval '7 days'),
           ($4, $5, $14, null, $12, $15, null, now() + interval '7 days')`,
    [id("inv", "a1"), id("inv", "a2"), id("inv", "c1"), id("inv", "z1"), SHOP, EMAIL.a.toUpperCase(), HANDLE.a, HANDLE.c, `itok_${tag}_1`, `itok_${tag}_2`, `itok_${tag}_3`, `itok_${tag}_4`, U.b, `zed.${tag}@example.test`, U.a]);

  await q(`INSERT INTO quicksystems.pay_links (id, url, "expiresAt", "sessionId", "guildId", "discordUserId", status, "sellerId") VALUES
           ($1, 'https://checkout.stripe.com/a', now() - interval '1 hour', $2, null, $3, 'EXPIRED', $4),
           ($5, 'https://checkout.stripe.com/b', now() + interval '1 hour', $6, $7, $8, 'PENDING', $9)`,
    [id("pl", "a"), `cs_${tag}_a`, D.other, U.a, id("pl", "b"), `cs_${tag}_b`, G1, D.a, U.b]);
  await q(`INSERT INTO quicksystems.user_notices (id, "discordUserId", kind, title, body) VALUES ($1, $5, 'k', 't', 'b'), ($2, $5, 'k', 't', 'b'), ($3, $6, 'k', 't', 'b'), ($4, $7, 'k', 't', 'b')`,
    [id("ntc", "a1"), id("ntc", "a2"), id("ntc", "c1"), id("ntc", "b1"), D.a, D.c, D.b]);
  await q(`INSERT INTO quicksystems.rate_limits (key, count, "resetAt") VALUES ($1, 1, now() + interval '1 hour'), ($2, 1, now() + interval '1 hour'), ($3, 1, now() + interval '1 hour'), ($4, 1, now() + interval '1 hour')`,
    [`shop-invite:${U.a}`, `account-deletion:${U.c}`, `bot-checkout:${G1}:${D.a}`, `shop-invite:${U.b}`]);
}

async function cleanup() {
  const like = `%t${tag}%`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER users_block_delete`);
    await client.query(`DELETE FROM quicksystems.product_codes WHERE id LIKE $1`, [like]);
    await client.query(`DELETE FROM quicksystems.sales WHERE id LIKE $1`, [like]);
    await client.query(`DELETE FROM quicksystems.orders WHERE id LIKE $1`, [like]);
    await client.query(`DELETE FROM quicksystems.shops WHERE id LIKE $1`, [like]);
    await client.query(`DELETE FROM quicksystems.guild_payout_events WHERE "guildId" = ANY($1)`, [[G1, G2]]);
    await client.query(`DELETE FROM quicksystems.guilds WHERE id = ANY($1)`, [[G1, G2]]);
    await client.query(`DELETE FROM quicksystems.pay_links WHERE id LIKE $1`, [like]);
    await client.query(`DELETE FROM quicksystems.user_notices WHERE "discordUserId" = ANY($1)`, [Object.values(D)]);
    await client.query(`DELETE FROM quicksystems.rate_limits WHERE key LIKE $1 OR key LIKE $2`, [like, `%${G1}%`]);
    await client.query(`DELETE FROM quicksystems.verification_tokens WHERE token LIKE $1`, [`vt_${tag}%`]);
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

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

const stripeCalls = [];
const subscriptionStatus = new Map();
const stripeMock = {
  isStripeConfigured: () => true,
  getStripe: () => ({
    accounts: { update: async (accountId, params) => { stripeCalls.push({ accountId, params }); return {}; } },
    subscriptions: { retrieve: async (subscriptionId) => ({ id: subscriptionId, status: subscriptionStatus.get(subscriptionId) ?? "active" }) },
  }),
};

const fetchMock = async (target, init) => {
  revokes.push({ target, init });
  return new Response("{}", { status: 200 });
};

const ENV = {
  quickpay: { DISCORD_CLIENT_ID: "qp_id", DISCORD_CLIENT_SECRET: "qp_secret", QUICKSHOP_DISCORD_CLIENT_ID: "qs_id", QUICKSHOP_DISCORD_CLIENT_SECRET: "qs_secret" },
  quickshop: { DISCORD_CLIENT_ID: "qs_id", DISCORD_CLIENT_SECRET: "qs_secret", QUICKPAY_DISCORD_CLIENT_ID: "qp_id", QUICKPAY_DISCORD_CLIENT_SECRET: "qp_secret" },
};

const globals = (app = "quickpay") => ({
  process: { env: ENV[app] },
  fetch: fetchMock,
  btoa,
  URL,
  URLSearchParams,
  AbortSignal,
  Math,
});

async function quickpayRoute(userId) {
  const lib = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma } }, globals());
  const limiter = await loadModule("src/lib/rate-limit.js", { "node:crypto": await import("node:crypto"), "@/lib/housekeeping": await import("../src/lib/housekeeping.js"), "@/lib/prisma": { prisma } }, globals());
  const secretBox = await loadModule("src/lib/secret-box.js", { "node:crypto": await import("node:crypto") }, { ...globals(), Buffer });
  const githubRevoke = await loadModule("src/lib/github-revoke.js", { "@/lib/secret-box": secretBox }, { ...globals(), Buffer, console });
  return loadModule("src/app/api/account/deletion/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: userId } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: userId } }) }),
    "@/lib/prisma": { prisma },
    "@/lib/github-revoke": githubRevoke,
    "@/lib/api": api,
    "@/lib/rate-limit": limiter,
    "@/lib/stripe": stripeMock,
    "@/lib/account-deletion": lib,
  }, globals());
}

async function quickshopRoute(userId) {
  const proPlan = await loadModule("../quickshop/src/lib/pro-plan.js", {}, globals("quickshop"));
  const lib = await loadModule("../quickshop/src/lib/account-deletion.js", { "@/lib/prisma": { prisma }, "@/lib/pro-plan": proPlan }, globals("quickshop"));
  const sameOrigin = await loadModule("../quickshop/src/lib/same-origin.js", {}, globals("quickshop"));
  const limiter = await loadModule("../quickshop/src/lib/ratelimit.js", {
    "node:crypto": await import("node:crypto"),
    "node:net": await import("node:net"),
    "@/lib/prisma": { prisma },
    "@/lib/custom-domain-server": { trustedClientIp: () => null },
  }, globals("quickshop"));
  const crypto = await import("node:crypto");
  const secretBox = await loadModule("../quickshop/src/lib/secret-box.js", { "node:crypto": crypto }, { ...globals("quickshop"), Buffer });
  const githubRevoke = await loadModule("../quickshop/src/lib/github-revoke.js", { "@/lib/secret-box": secretBox }, { ...globals("quickshop"), Buffer, console });
  return loadModule("../quickshop/src/app/api/account/deletion/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/github-revoke": githubRevoke,
    "@/lib/api": {
      ...api,
      requireUser: async () => {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        return !user || user.deletedAt ? { error: api.fail("Not signed in", 401) } : { user };
      },
    },
    "@/lib/ratelimit": limiter,
    "@/lib/same-origin": sameOrigin,
    "@/lib/stripe": stripeMock,
    "@/lib/account-deletion": lib,
  }, globals("quickshop"));
}

function deletionRequest(app, token, confirm) {
  const host = app === "quickpay" ? "quickpay.test" : "quickshop.test";
  const request = new Request(`https://${host}/api/account/deletion`, {
    method: "POST",
    headers: { "content-type": "application/json", host, origin: `https://${host}`, cookie: `__Secure-next-auth.session-token=${token}` },
    body: JSON.stringify({ confirm }),
  });
  Object.defineProperty(request, "nextUrl", { value: new URL(request.url) });
  return request;
}

async function userFootprint(key) {
  const user = U[key];
  const discord = D[key];
  return {
    sessions: await q(`SELECT id FROM quicksystems.sessions WHERE "userId" = $1 ORDER BY id`, [user]),
    accounts: await q(`SELECT id, refresh_token, access_token FROM quicksystems.accounts WHERE "userId" = $1 OR "providerAccountId" = $2 ORDER BY id`, [user, discord]),
    credentials: await q(`SELECT id, "keyHash" FROM quicksystems.credentials WHERE "userId" = $1 ORDER BY id`, [user]),
    verification: await q(`SELECT token FROM quicksystems.verification_tokens WHERE lower(identifier) = lower($1)`, [EMAIL[key]]),
    memberships: await q(`SELECT id FROM quicksystems.shop_members WHERE "userId" = $1 ORDER BY id`, [user]),
    invites: await q(`SELECT id FROM quicksystems.shop_invites WHERE lower(email) = lower($1) OR lower("discordUsername") = lower($2) ORDER BY id`, [EMAIL[key], HANDLE[key]]),
    notices: await q(`SELECT id FROM quicksystems.user_notices WHERE "discordUserId" = $1 ORDER BY id`, [discord]),
    handovers: await q(`SELECT id FROM quicksystems.guilds WHERE "pendingOwnerId" = $1`, [user]),
    user: (await q(`SELECT name, email, image, "emailVerified", "discordUsername", "deleteToken", "deletedAt", "deletionRequestedAt", "stripeAccountId", "stripeCustomerId", "stripeSubscriptionId", "accountType" FROM quicksystems.users WHERE id = $1`, [user]))[0],
  };
}

async function ledger() {
  const like = `%t${tag}%`;
  const digest = async (table, extra = "") =>
    (await q(`SELECT count(*)::int AS n, coalesce(string_agg(md5(row_to_json(t)::text), ',' ORDER BY t.id), '') AS rows FROM quicksystems.${table} t WHERE t.id LIKE $1 ${extra}`, [like]))[0];
  return {
    sales: await digest("sales"),
    salesTotals: (await q(`SELECT count(*)::int AS n, sum(amount)::text AS amount, sum("applicationFeeAmount")::int AS fees, count("refundedAt")::int AS refunds FROM quicksystems.sales WHERE id LIKE $1`, [like]))[0],
    salesBySeller: await q(`SELECT "sellerId", count(*)::int AS n, sum(amount)::text AS amount FROM quicksystems.sales WHERE id LIKE $1 GROUP BY "sellerId" ORDER BY 1`, [like]),
    orders: await digest("orders"),
    ordersTotals: (await q(`SELECT count(*)::int AS n, sum(price)::text AS amount, sum("applicationFeeAmount")::int AS fees FROM quicksystems.orders WHERE id LIKE $1`, [like]))[0],
    withdrawals: await digest("withdrawals"),
    withdrawalTotals: await q(`SELECT "userId", status::text, sum(amount)::text AS amount FROM quicksystems.withdrawals WHERE id LIKE $1 GROUP BY 1, 2 ORDER BY 1, 2`, [like]),
    payLinks: await digest("pay_links"),
    productCodes: await digest("product_codes"),
    payoutEventsBefore: await digest("guild_payout_events"),
  };
}

async function otherParties() {
  return {
    bob: await q(`SELECT row_to_json(u)::text AS r FROM quicksystems.users u WHERE id = $1`, [U.b]),
    bobSessions: await q(`SELECT row_to_json(s)::text AS r FROM quicksystems.sessions s WHERE "userId" = $1`, [U.b]),
    bobAccounts: await q(`SELECT row_to_json(a)::text AS r FROM quicksystems.accounts a WHERE "userId" = $1`, [U.b]),
    bobCredentials: await q(`SELECT row_to_json(c)::text AS r FROM quicksystems.credentials c WHERE "userId" = $1`, [U.b]),
    bobWebsite: await q(`SELECT row_to_json(w)::text AS r FROM quicksystems.websites w WHERE id = $1`, [W.b]),
    bobButtons: await q(`SELECT row_to_json(b)::text AS r FROM quicksystems.checkout_buttons b WHERE "websiteId" = $1`, [W.b]),
    shop: await q(`SELECT row_to_json(s)::text AS r FROM quicksystems.shops s WHERE id = $1`, [SHOP]),
    catalogue: await q(`SELECT 'p' || row_to_json(p)::text AS r FROM quicksystems.products p WHERE "shopId" = $1
                        UNION ALL SELECT 'c' || row_to_json(c)::text FROM quicksystems.categories c WHERE "shopId" = $1
                        UNION ALL SELECT 'pc' || row_to_json(pc)::text FROM quicksystems.promo_codes pc WHERE "shopId" = $1
                        UNION ALL SELECT 'v' || row_to_json(v)::text FROM quicksystems.vouchers v WHERE "shopId" = $1 ORDER BY 1`, [SHOP]),
    strangerInvite: await q(`SELECT row_to_json(i)::text AS r FROM quicksystems.shop_invites i WHERE id = $1`, [id("inv", "z1")]),
    guildProducts: await q(`SELECT row_to_json(g)::text AS r FROM quicksystems.guild_products g WHERE "guildId" = ANY($1)`, [[G1, G2]]),
    g2: await q(`SELECT row_to_json(g)::text AS r FROM quicksystems.guilds g WHERE id = $1`, [G2]),
    g1Owner: await q(`SELECT "ownerId", "previousOwnerId", name, "webhookUrl", "botAdded" FROM quicksystems.guilds WHERE id = $1`, [G1]),
    bobNotices: await q(`SELECT row_to_json(n)::text AS r FROM quicksystems.user_notices n WHERE id = $1`, [id("ntc", "b1")]),
    otherRateLimit: await q(`SELECT key FROM quicksystems.rate_limits WHERE key = $1`, [`shop-invite:${U.b}`]),
  };
}

async function textColumns() {
  return q(`SELECT table_name, column_name FROM information_schema.columns
            WHERE table_schema = 'quicksystems' AND data_type IN ('text', 'character varying', 'jsonb', 'json') AND table_name <> '_prisma_migrations'
            ORDER BY 1, 2`);
}

async function occurrences(needle) {
  const found = [];
  for (const { table_name: table, column_name: column } of await textColumns()) {
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM quicksystems."${table}" WHERE strpos(lower("${column}"::text), lower($1)) > 0`, [needle]);
    if (n > 0) found.push(`${table}.${column}`);
  }
  return found.sort();
}

let blockedBefore;
let ledgerBefore;
let partiesBefore;

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 6 });
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 6 }) });
  const [{ applied }] = await q(`SELECT count(*)::int AS applied FROM quicksystems._prisma_migrations WHERE migration_name = '20261126030000_account_deletion'`);
  assert.equal(applied, 1, "apply every migration with scripts/migrate.mjs first");
  await seed();
});

after(async () => {
  if (skip) return;
  try {
    await cleanup();
  } finally {
    await prisma?.$disconnect();
    await pool?.end();
  }
});

test("blockers are listed for every reason and a blocked deletion changes nothing", { skip }, async () => {
  const blockers = async (user) => (await q(`SELECT quicksystems.account_deletion_blockers($1) AS b`, [user]))[0].b;
  assert.deepEqual((await blockers(U.a)).map((b) => b.code), ["pro_subscription", "open_disputes", "pending_withdrawals"]);
  assert.deepEqual(await blockers(U.b), [
    { code: "guild_payouts", items: [G1, G2].sort().map((gid) => ({ id: gid, name: gid === G1 ? "Bob Server" : "Former Carol Server" })) },
    { code: "shops", items: [{ id: SHOP, name: "Bob Shop" }] },
  ]);
  assert.deepEqual(await blockers(U.c), []);
  assert.deepEqual(await blockers(U.d), []);

  blockedBefore = await userFootprint("a");
  const route = await quickpayRoute(U.a);
  const response = await route.POST(deletionRequest("quickpay", TOKEN.a, `DELETE ${HANDLE.a}`));
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).blockers.map((b) => b.code), ["pro_subscription", "open_disputes", "pending_withdrawals"]);
  assert.deepEqual(await userFootprint("a"), blockedBefore);
  assert.equal(revokes.length, 0, "a blocked deletion must not revoke Discord tokens");

  const direct = (await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.b]))[0].r;
  assert.equal(direct.status, "blocked");
  assert.equal((await q(`SELECT count(*)::int AS n FROM quicksystems.account_deletions WHERE "userId" = ANY($1)`, [[U.a, U.b]]))[0].n, 0);

  await q(`UPDATE quicksystems.users SET "accountType" = 'BASIC' WHERE id = $1`, [U.a]);
  assert.deepEqual((await blockers(U.a)).map((b) => b.code), ["pro_subscription", "open_disputes", "pending_withdrawals"]);
  await q(`UPDATE quicksystems.users SET "stripeSubscriptionStatus" = 'active' WHERE id = $1`, [U.a]);
  assert.ok((await blockers(U.a)).some((b) => b.code === "pro_subscription"), "a live subscription blocks even when the plan reads BASIC");
  subscriptionStatus.set(`sub_${tag}a`, "canceled");
  await q(`UPDATE quicksystems.users SET "stripeSubscriptionStatus" = 'canceled' WHERE id = $1`, [U.a]);
  await q(`UPDATE quicksystems.sales SET "disputeClosedAt" = now(), "disputeStatus" = 'won', "disputeOutcome" = 'won' WHERE id = $1`, [id("sale", "a3")]);
  await q(`UPDATE quicksystems.withdrawals SET status = 'PAID', "processedAt" = now() WHERE id = $1`, [id("with", "a2")]);
  assert.deepEqual(await blockers(U.a), []);

  ledgerBefore = await ledger();
  partiesBefore = await otherParties();
});

test("(1)(3) deleting through quickpay removes the right data in both apps and every session and token", { skip }, async () => {
  const route = await quickpayRoute(U.a);
  const wrong = await route.POST(deletionRequest("quickpay", TOKEN.a, "DELETE"));
  assert.equal(wrong.status, 422);
  for (const token of [TOKEN.aOld, TOKEN.aStale, TOKEN.b, `missing_${tag}`]) {
    const stale = await route.POST(deletionRequest("quickpay", token, `DELETE ${HANDLE.a}`));
    assert.equal(stale.status, 403, token);
    assert.equal((await stale.json()).reauth, true);
  }

  const response = await route.POST(deletionRequest("quickpay", TOKEN.a, `DELETE ${HANDLE.a}`));
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.status, "ok");
  assert.deepEqual(body.discord, [{ app: "quickpay", status: "revoked" }]);
  assert.equal(body.stripe, "cleared");
  assert.deepEqual(JSON.parse(JSON.stringify(stripeCalls)), [{ accountId: `acct_${tag}a`, params: { metadata: { quickpay_user: "", quickshop_user: "" } } }]);
  assert.equal(revokes.length, 1);
  assert.equal(new URLSearchParams(revokes[0].init.body).get("token"), SECRETS.refresh);
  assert.equal(revokes[0].init.headers.Authorization, `Basic ${btoa("qp_id:qp_secret")}`);

  const footprint = await userFootprint("a");
  for (const key of ["sessions", "accounts", "credentials", "verification", "memberships", "invites", "notices", "handovers"]) {
    assert.deepEqual(footprint[key], [], key);
  }
  assert.ok(footprint.user.deletedAt);
  assert.ok(footprint.user.deletionRequestedAt);

  const website = (await q(`SELECT domain, "redirectUrl", "webhookUrl", "webhookSecret", "ownerId" FROM quicksystems.websites WHERE id = $1`, [W.a]))[0];
  assert.deepEqual(website, { domain: `deleted-${W.a}.invalid`, redirectUrl: null, webhookUrl: null, webhookSecret: null, ownerId: U.a });
  assert.deepEqual(await q(`SELECT "redirectUrl" FROM quicksystems.checkout_buttons WHERE id = $1`, [id("btn", "a")]), [{ redirectUrl: null }]);
  assert.deepEqual(await q(`SELECT key FROM quicksystems.rate_limits WHERE strpos(key, $1) > 0`, [U.a]), []);

  const events = await q(`SELECT action, "actorId", "fromUserId", "toUserId" FROM quicksystems.guild_payout_events WHERE "guildId" = $1 ORDER BY action`, [G1]);
  assert.deepEqual(events, [
    { action: "decline", actorId: U.a, fromUserId: U.b, toUserId: U.a },
    { action: "offer", actorId: U.b, fromUserId: U.b, toUserId: U.a },
  ]);
  const ownerNotice = await q(`SELECT kind, body FROM quicksystems.user_notices WHERE "discordUserId" = $1 AND kind = 'payouts_offer_declined'`, [D.b]);
  assert.equal(ownerNotice.length, 1);
  assert.match(ownerNotice[0].body, /Bob Server was declined/);

  const record = await q(`SELECT status, "requestedVia", "discordRevoked", "completedAt" FROM quicksystems.account_deletions WHERE "userId" = $1`, [U.a]);
  assert.equal(record.length, 1);
  assert.equal(record[0].status, "completed");
  assert.equal(record[0].requestedVia, "quickpay");
  assert.ok(record[0].completedAt);
  assert.equal(JSON.stringify(record[0].discordRevoked).includes(SECRETS.refresh), false);
});

test("(2)(11) a failure inside the quickshop deletion leaves no partial state and the retry completes", { skip: skip || (!hasQuickshop && "quickshop repo not found next to quickpay") }, async () => {
  const intact = await userFootprint("c");
  const fn = `test_fail_deletion_${tag}`;
  await q(`CREATE FUNCTION quicksystems.${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
           BEGIN
             IF NEW."deletedAt" IS NOT NULL AND NEW.id = '${U.c}' THEN RAISE EXCEPTION 'injected failure mid deletion'; END IF;
             RETURN NEW;
           END $$`);
  await q(`CREATE TRIGGER ${fn} BEFORE UPDATE ON quicksystems.users FOR EACH ROW EXECUTE FUNCTION quicksystems.${fn}()`);
  try {
    const route = await quickshopRoute(U.c);
    const failed = await route.POST(deletionRequest("quickshop", TOKEN.c, `DELETE ${HANDLE.c}`));
    assert.equal(failed.status, 500, JSON.stringify(await failed.clone().json()));
    assert.deepEqual(await userFootprint("c"), intact, "the rolled back transaction must leave every row in place");
    const rows = await q(`SELECT status, error FROM quicksystems.account_deletions WHERE "userId" = $1`, [U.c]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "failed");
    assert.match(rows[0].error, /injected failure/);
  } finally {
    await q(`DROP TRIGGER IF EXISTS ${fn} ON quicksystems.users`);
    await q(`DROP FUNCTION IF EXISTS quicksystems.${fn}()`);
  }

  revokes.length = 0;
  const route = await quickshopRoute(U.c);
  const response = await route.POST(deletionRequest("quickshop", TOKEN.c, `DELETE ${HANDLE.c}`));
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.status, "ok");
  assert.equal(body.github, "none");
  assert.equal(revokes[0].init.headers.Authorization, `Basic ${btoa("qs_id:qs_secret")}`);

  const footprint = await userFootprint("c");
  for (const key of ["sessions", "accounts", "credentials", "memberships", "invites", "notices"]) {
    assert.deepEqual(footprint[key], [], key);
  }
  assert.ok(footprint.user.deletedAt);
  assert.deepEqual(await q(`SELECT key FROM quicksystems.rate_limits WHERE strpos(key, $1) > 0`, [U.c]), []);
  const records = await q(`SELECT status, "requestedVia" FROM quicksystems.account_deletions WHERE "userId" = $1 ORDER BY "createdAt", id`, [U.c]);
  assert.deepEqual(records.map((r) => r.status).sort(), ["completed", "failed"]);
  assert.ok(records.every((r) => r.requestedVia === "quickshop"));
  const g2 = (await q(`SELECT "ownerId", "previousOwnerId" FROM quicksystems.guilds WHERE id = $1`, [G2]))[0];
  assert.deepEqual(g2, { ownerId: U.b, previousOwnerId: U.c });
});

test("(10) concurrent executions on two connections delete exactly once", { skip }, async () => {
  const first = await pool.connect();
  const second = await pool.connect();
  try {
    const [{ pid }] = (await second.query("SELECT pg_backend_pid() AS pid")).rows;
    await first.query("BEGIN");
    const one = (await first.query(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [U.d])).rows[0].r;
    assert.equal(one.status, "ok");
    const pending = second.query(`SELECT quicksystems.account_deletion_execute($1, 'quickshop') AS r`, [U.d]);
    let waiting = false;
    for (let i = 0; i < 100 && !waiting; i++) {
      const [{ blocked }] = await q(`SELECT coalesce(wait_event_type = 'Lock', false) AS blocked FROM pg_stat_activity WHERE pid = $1`, [pid]);
      waiting = blocked;
      if (!waiting) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(waiting, "the second execution must wait on the user row lock");
    await first.query("COMMIT");
    const two = (await pending).rows[0].r;
    assert.equal(two.status, "already_deleted");
  } finally {
    first.release();
    second.release();
  }

  const statuses = (await Promise.all([U.d, U.d, U.d].map((user) => q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [user]))))
    .map((rows) => rows[0].r.status);
  assert.deepEqual(statuses, ["already_deleted", "already_deleted", "already_deleted"]);
  const records = await q(`SELECT status FROM quicksystems.account_deletions WHERE "userId" = $1`, [U.d]);
  assert.deepEqual(records, [{ status: "completed" }]);
  assert.deepEqual(await q(`SELECT id FROM quicksystems.sessions WHERE "userId" = $1`, [U.d]), []);
});

test("(9) running the deletion again is idempotent and changes nothing", { skip }, async () => {
  const snapshot = async () => ({ a: await userFootprint("a"), c: await userFootprint("c"), ledger: await ledger(), parties: await otherParties(), records: await q(`SELECT row_to_json(d)::text AS r FROM quicksystems.account_deletions d WHERE "userId" = ANY($1) ORDER BY id`, [Object.values(U)]) });
  const beforeRerun = await snapshot();
  for (const [user, via] of [[U.a, "quickpay"], [U.a, "quickshop"], [U.c, "quickpay"], [U.d, "quickshop"]]) {
    const result = (await q(`SELECT quicksystems.account_deletion_execute($1, $2) AS r`, [user, via]))[0].r;
    assert.equal(result.status, "already_deleted");
  }
  const route = await quickpayRoute(U.a);
  assert.equal((await route.POST(deletionRequest("quickpay", TOKEN.a, `DELETE ${HANDLE.a}`))).status, 401);
  assert.deepEqual(await snapshot(), beforeRerun);
});

test("(4) no unnecessary personal data of the deleted accounts remains", { skip }, async () => {
  for (const key of ["a", "c", "d"]) {
    const user = (await userFootprint(key)).user;
    assert.equal(user.name, null);
    assert.equal(user.email, `deleted+${U[key]}@deleted.invalid`);
    assert.equal(user.image, null);
    assert.equal(user.emailVerified, null);
    assert.equal(user.discordUsername, null);
    assert.equal(user.deleteToken, null);
  }

  const allowed = {
    [EMAIL.a]: ["orders.customerEmail", "sales.customerEmail"],
    [D.a]: ["pay_links.discordUserId", "rate_limits.key", "sales.discordUserId"],
    [NAME.a]: [],
    [HANDLE.a]: [],
    [SECRETS.domain]: [],
    [SECRETS.webhookSecret]: [],
    [SECRETS.credential]: [],
    [SECRETS.refresh]: [],
    [SECRETS.access]: [],
    [TOKEN.a]: [],
    [TOKEN.aOld]: [],
    [TOKEN.aStale]: [],
    [`deltok_${tag}`]: [],
    [EMAIL.c]: ["orders.customerEmail"],
    [D.c]: ["sales.discordUserId"],
    [NAME.c]: [],
    [HANDLE.c]: [],
    [`key_${tag}_c`]: [],
    [`rt_${tag}_c`]: [],
    [EMAIL.d]: [],
    [D.d]: [],
    [HANDLE.d]: [],
  };
  for (const [needle, expected] of Object.entries(allowed)) {
    assert.deepEqual(await occurrences(needle), expected, `leftover copies of ${needle}`);
  }
});

test("(5)(13) financial history is byte for byte unchanged and other sellers' orders and settlements are intact", { skip }, async () => {
  const now = await ledger();
  assert.deepEqual(now.sales, ledgerBefore.sales);
  assert.deepEqual(now.salesTotals, ledgerBefore.salesTotals);
  assert.deepEqual(now.salesTotals, { n: 8, amount: "147.00", fees: 660, refunds: 1 });
  assert.deepEqual(now.salesBySeller, ledgerBefore.salesBySeller);
  assert.deepEqual(now.orders, ledgerBefore.orders);
  assert.deepEqual(now.ordersTotals, { n: 3, amount: "58.00", fees: 290 });
  assert.deepEqual(now.withdrawals, ledgerBefore.withdrawals);
  assert.deepEqual(now.withdrawalTotals, ledgerBefore.withdrawalTotals);
  assert.deepEqual(now.payLinks, ledgerBefore.payLinks);
  assert.deepEqual(now.productCodes, ledgerBefore.productCodes);
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM quicksystems.guild_payout_events WHERE "guildId" = ANY($1)`, [[G1, G2]]);
  assert.equal(n, 2, "only the declined handover is added to the payout audit");
  const oldEvent = await q(`SELECT action, "actorId", "fromUserId", "toUserId" FROM quicksystems.guild_payout_events WHERE id = $1`, [id("gpev", "1")]);
  assert.deepEqual(oldEvent, [{ action: "offer", actorId: U.b, fromUserId: U.b, toUserId: U.a }]);
  const sellers = await q(`SELECT s.id, u.id AS seller, u."stripeAccountId" FROM quicksystems.sales s JOIN quicksystems.users u ON u.id = s."sellerId" WHERE s.id = ANY($1) ORDER BY s.id`,
    [[id("sale", "a1"), id("sale", "c1")]]);
  assert.deepEqual(sellers.map((row) => row.stripeAccountId), [`acct_${tag}a`, null]);
});

test("(6)(7)(8) other users, other sellers and other accounts keep their data", { skip }, async () => {
  const now = await otherParties();
  for (const key of ["bob", "bobSessions", "bobAccounts", "bobCredentials", "bobWebsite", "bobButtons", "shop", "catalogue", "strangerInvite", "guildProducts", "g2", "g1Owner", "bobNotices", "otherRateLimit"]) {
    assert.deepEqual(now[key], partiesBefore[key], key);
  }
  assert.equal(JSON.parse(now.g2[0].r).ownerId, U.b);
  const members = await q(`SELECT "userId" FROM quicksystems.shop_members WHERE "shopId" = $1`, [SHOP]);
  assert.deepEqual(members, []);
  const invites = await q(`SELECT id FROM quicksystems.shop_invites WHERE "shopId" = $1 ORDER BY id`, [SHOP]);
  assert.deepEqual(invites, [{ id: id("inv", "z1") }]);
  const bobSale = await q(`SELECT "discordUserId", "customerEmail", "deliveryCode" FROM quicksystems.sales WHERE id = $1`, [id("sale", "b1")]);
  assert.deepEqual(bobSale, [{ discordUserId: D.a, customerEmail: EMAIL.a, deliveryCode: `CODE-${tag}` }]);
  assert.deepEqual(await q(`SELECT count(*)::int AS n FROM quicksystems.sessions WHERE "userId" = $1`, [U.b]), [{ n: 1 }]);
  const bobLive = await q(`SELECT quicksystems.account_data_export($1) AS e`, [U.b]);
  const exported = bobLive[0].e;
  assert.equal(exported.account.id, U.b);
  assert.equal(exported.shops[0].orders.length, 3);
  assert.equal(exported.guilds.length, 2);
  assert.equal(exported.sales.length, 3);
  const raw = JSON.stringify(exported);
  for (const secret of [`rt_${tag}_b`, `at_${tag}_b`, `key_${tag}_b`, TOKEN.b, `itok_${tag}`, "discord.com/api/webhooks"]) {
    assert.equal(raw.includes(secret), false, `export leaks ${secret}`);
  }
});

test("(12) a deleted account cannot sign in again or reuse an old session", { skip }, async () => {
  const { PrismaAdapter } = await import("@next-auth/prisma-adapter");
  const apps = [
    await loadModule("src/lib/auth.js", {
      "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
      "@next-auth/prisma-adapter": { PrismaAdapter },
      "@/lib/prisma": { prisma },
      "@/lib/discord-username": await loadModule("src/lib/discord-username.js"),
    }, { process: { env: {} }, BigInt }),
  ];
  if (hasQuickshop) {
    apps.push(await loadModule("../quickshop/src/lib/auth.js", {
      "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
      "@next-auth/prisma-adapter": { PrismaAdapter },
      "@/lib/prisma": { prisma },
      "@/lib/mail": { sendMail: async () => {}, isMailConfigured: () => false },
      "@/lib/email-templates": { renderWelcome: () => "" },
      "@/lib/stripe": { getBaseUrl: () => "http://localhost" },
    }, { process: { env: {} }, BigInt }));
  }

  await q(`INSERT INTO quicksystems.sessions (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, now() + interval '1 day')`, [id("ses", "straggler"), `straggler_${tag}`, U.a]);
  await q(`INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`, [id("acc", "stale"), U.a, D.a]);
  try {
    for (const { authOptions } of apps) {
      const adapter = authOptions.adapter;
      assert.equal(await adapter.getSessionAndUser(TOKEN.a), null, "the deleted session row is gone");
      assert.equal(await adapter.getSessionAndUser(TOKEN.aOld), null);
      assert.equal(await adapter.getSessionAndUser(`straggler_${tag}`), null, "a session that slipped in for the tombstone is refused");
      assert.equal((await adapter.getSessionAndUser(TOKEN.b)).user.id, U.b);
      const signIn = (providerAccountId, profile) => authOptions.callbacks.signIn({ account: { provider: "discord", providerAccountId }, profile });
      assert.notEqual(await signIn(D.a, { email: EMAIL.a, verified: true }), true, "a stale link to the tombstone cannot sign in");
    }
  } finally {
    await q(`DELETE FROM quicksystems.accounts WHERE id = $1`, [id("acc", "stale")]);
    await q(`DELETE FROM quicksystems.sessions WHERE id = $1`, [id("ses", "straggler")]);
  }

  for (const { authOptions } of apps) {
    const adapter = authOptions.adapter;
    assert.equal(await adapter.getUserByAccount({ provider: "discord", providerAccountId: D.a }), null);
    assert.equal(await adapter.getUserByEmail(EMAIL.a), null);
    assert.equal(await authOptions.callbacks.signIn({ account: { provider: "discord", providerAccountId: D.a }, profile: { email: EMAIL.a, verified: true } }), true,
      "the same Discord account may sign up again, as a new empty user");
  }
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM quicksystems.users WHERE lower(email) = lower($1)`, [EMAIL.a]);
  assert.equal(n, 0);

  const created = await apps[0].authOptions.adapter.createSession({ sessionToken: `fresh_${tag}`, userId: U.b, expires: new Date(Date.now() + 86400000) });
  try {
    const [{ fresh }] = await q(`SELECT abs(extract(epoch FROM (now() - "createdAt"))) < 60 AS fresh FROM quicksystems.sessions WHERE "sessionToken" = $1`, [created.sessionToken]);
    assert.equal(fresh, true, "new sessions get their login time from the database clock");
  } finally {
    await q(`DELETE FROM quicksystems.sessions WHERE "sessionToken" = $1`, [`fresh_${tag}`]);
  }
});

test("users rows can never be hard deleted, by SQL or by Prisma", { skip }, async () => {
  await assert.rejects(q(`DELETE FROM quicksystems.users WHERE id = $1`, [U.b]), /never deleted/);
  await assert.rejects(prisma.user.delete({ where: { id: U.b } }), /never deleted/);
  await assert.rejects(prisma.user.deleteMany({ where: { id: U.c } }), /never deleted/);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await assert.rejects(client.query(`TRUNCATE quicksystems.users CASCADE`), /never deleted/);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  assert.deepEqual(await q(`SELECT count(*)::int AS n FROM quicksystems.users WHERE id = ANY($1)`, [Object.values(U)]), [{ n: 4 }]);
  await assert.rejects(q(`SELECT quicksystems.account_deletion_execute($1, 'admin')`, [U.b]), /unknown deletion origin/);
  assert.deepEqual((await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [`user_missing_${tag}`]))[0].r, { status: "not_found" });
});
