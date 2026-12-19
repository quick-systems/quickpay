import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const SERVER = "500000000000000001";
const plain = (value) => JSON.parse(JSON.stringify(value));

function rawDb({ blockers = [], subscriptionRows = [], buyerCount = 0, exported = { account: { id: "user_1" } }, extras = {}, teamExtras = {} } = {}) {
  const seen = [];
  return {
    seen,
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join("?");
      seen.push({ sql, values });
      if (sql.includes("account_deletion_blockers")) return [{ blockers }];
      if (sql.includes("account_data_export")) return [{ data: exported }];
      if (sql.includes("GROUP BY r.\"guildId\"")) return subscriptionRows;
      if (sql.includes("a.\"provider\" = 'discord'") && sql.includes("count(*)")) return [{ count: buyerCount }];
      if (sql.includes("'roleSubscriptionPlans'")) return [{ data: extras }];
      if (sql.includes("'teamMemberships'")) return [{ data: teamExtras }];
      throw new Error(`unexpected sql ${sql}`);
    },
  };
}

const lib = (prisma) => loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma } }, { process: { env: {} } });

test("members still paying for role subscriptions block deletion, with a count and the servers to cancel them in", async () => {
  const db = rawDb({
    blockers: [{ code: "pending_withdrawals", count: 1 }],
    subscriptionRows: [
      { id: SERVER, name: "Kotki", count: 2 },
      { id: "500000000000000002", name: null, count: 1 },
    ],
  });
  const blockers = plain(await (await lib(db)).deletionBlockers("user_1"));
  assert.deepEqual(blockers, [
    { code: "pending_withdrawals", count: 1 },
    {
      code: "role_subscriptions",
      count: 3,
      items: [
        { id: SERVER, name: "Kotki", count: 2 },
        { id: "500000000000000002", name: null, count: 1 },
      ],
    },
  ]);
  const query = db.seen.find((call) => call.sql.includes("GROUP BY"));
  assert.match(query.sql, /r\."sellerId" = \? AND r\."status" = ANY/);
  assert.deepEqual(plain(query.values), ["user_1", ["active", "trialing", "past_due"]]);

  const free = plain(await (await lib(rawDb())).deletionBlockers("user_1"));
  assert.deepEqual(free, []);
});

test("a buyer is warned that deleting the account does not cancel their subscriptions", async () => {
  assert.deepEqual(plain(await (await lib(rawDb({ buyerCount: 2 }))).deletionWarnings("user_1")), [{ code: "buyer_subscriptions", count: 2 }]);
  assert.deepEqual(plain(await (await lib(rawDb())).deletionWarnings("user_1")), []);
});

test("the data export adds subscriptions, website discount codes and affiliates to the SQL export", async () => {
  const extras = { roleSubscriptionPlans: [{ id: "rsp_1" }], roleSubscriptionsSold: [], roleSubscriptions: [], websiteDiscountCodes: [], affiliates: [], affiliateOf: [] };
  const teamExtras = { teamMemberships: [{ sellerId: "seller_9", role: "viewer" }], teamMembers: [], teamInvites: [], teamActivity: [], exportSchedules: [], webhookDeliveries: [], affiliateVisits: [] };
  const db = rawDb({ extras, teamExtras });
  const exported = plain(await (await lib(db)).exportAccountData("user_1"));
  assert.deepEqual(exported, { account: { id: "user_1" }, ...extras, ...teamExtras });
  // Secrets are never part of the export.
  const quickpaySql = db.seen.find((call) => call.sql.includes("'teamMemberships'")).sql;
  assert.doesNotMatch(quickpaySql, /tokenHash|"payload"|"content"/);
  const gone = { $queryRaw: async (strings) => (strings.join("?").includes("account_data_export") ? [{ data: null }] : assert.fail("no extras for a missing account")) };
  assert.equal(await (await lib(gone)).exportAccountData("user_gone"), null);
});

test("quickpay and quickshop share the account extras byte for byte and both deletion pages explain the new blocker", async () => {
  const mine = await readFile(new URL("../src/lib/account-extras.js", import.meta.url), "utf8");
  const other = await readFile(new URL("../../quickshop/src/lib/account-extras.js", import.meta.url), "utf8").catch(() => null);
  if (other !== null) assert.equal(mine, other);
  const quickpayPage = await readFile(new URL("../src/components/dash/DeleteAccount.js", import.meta.url), "utf8");
  assert.match(quickpayPage, /case "role_subscriptions"/);
  assert.match(quickpayPage, /\?tab=subscriptions/);
  assert.match(quickpayPage, /buyer_subscriptions/);
  const quickshopPage = await readFile(new URL("../../quickshop/src/app/app/account/delete/page.js", import.meta.url), "utf8").catch(() => null);
  if (quickshopPage !== null) {
    assert.match(quickshopPage, /case 'role_subscriptions'/);
    assert.match(quickshopPage, /buyer_subscriptions/);
  }
});

async function payoutsRoute({ staying = [], permissions, financial = null, guild = {} }) {
  const changes = [];
  const asked = [];
  const db = memoryPrisma({
    user: [
      { id: "user_old", stripeAccountId: "acct_old", deletedAt: null, deletionRequestedAt: null },
      { id: "user_new", stripeAccountId: "acct_new", deletedAt: null, deletionRequestedAt: null },
    ],
    account: [{ id: "acc_new", userId: "user_new", provider: "discord", providerAccountId: "600000000000000002" }],
    guild: [{ id: SERVER, name: "Kotki", locale: "en", ownerId: "user_old", pendingOwnerId: null, pendingOwnerAt: null, ...guild }],
  });
  const prisma = new Proxy(db.prisma, {
    get(target, key) {
      if (key === "$transaction") return async (work) => (changes.push("transaction"), work(target));
      return target[key];
    },
  });
  const route = await loadModule("src/app/api/guilds/[id]/payouts/route.js", {
    "@/lib/handover-subscriptions": {
      subscriptionsStaying: async (guildId, sellerId) => (asked.push([guildId, sellerId]), staying),
      subscriptionsStayMessage: (count) => `${count} stay`,
    },
    "@/lib/session": { getSession: async () => ({ user: { id: permissions.userId } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: permissions.userId } }) }),
    "@/lib/prisma": { prisma },
    "@/lib/api": {
      ok: (data, init) => Response.json({ error: false, ...data }, init),
      fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
    },
    "@/lib/guilds": {
      checkGuildManager: async () => ({ guild: { id: SERVER, ownerId: "user_old", pendingOwnerId: guild.pendingOwnerId ?? null, pendingOwnerAt: guild.pendingOwnerAt ?? null, isDiscordOwner: true }, unavailable: false }),
      financialGuild: async () => financial,
      freshChargesEnabled: async () => true,
      payoutPermissions: () => permissions,
      transferIsLive: () => true,
    },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/pay-link": { expireSellerCheckouts: async () => 0 },
    "@/lib/notices": { discordIdsFor: async () => new Map(), plainServerName: (name) => name },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/payout-events": { canSeePayoutEvents: () => true, payoutEventsFor: async () => [], recordPayoutChange: async () => {} },
    "@/lib/legal": { legalGate: async () => null, SELLER_DOCUMENTS: ["terms", "seller_terms", "dpa"] },
  }, { URL, Math, Symbol, process: { env: {} } });
  const post = async (body) => {
    const response = await route.POST(
      new Request(`https://quickpay.test/api/guilds/${SERVER}/payouts`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      { params: Promise.resolve({ id: SERVER }) }
    );
    return { status: response.status, body: await response.json() };
  };
  return { post, changes, asked };
}

const STAYING = [{ id: "rsub_1", product: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "700000000000000001" }];

test("handing payouts over asks for an explicit confirmation while subscriptions would stay on the current Stripe account", async () => {
  const owner = { userId: "user_old", isFinancialOwner: true, canClaim: false, canAccept: false };
  const offer = await payoutsRoute({ staying: STAYING, permissions: owner, financial: { id: SERVER, ownerId: "user_old", botAdded: true } });
  const refused = await offer.post({ action: "offer", discordUserId: "600000000000000002" });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.subscriptions, 1);
  assert.equal(refused.body.message, "1 stay");
  assert.equal(offer.changes.length, 0);
  assert.deepEqual(plain(offer.asked), [[SERVER, "user_old"]]);
  const confirmed = await offer.post({ action: "offer", discordUserId: "600000000000000002", confirmSubscriptions: true });
  assert.equal(confirmed.status, 200);
  assert.equal(offer.changes.length, 1);

  const claimer = { userId: "user_new", isFinancialOwner: false, isDiscordOwner: true, canClaim: true, canAccept: false };
  const claim = await payoutsRoute({ staying: STAYING, permissions: claimer });
  assert.equal((await claim.post({ action: "claim", confirm: true })).status, 409);
  assert.equal(claim.changes.length, 0);
  assert.equal((await claim.post({ action: "claim", confirm: true, confirmSubscriptions: true })).status, 200);

  const accepter = { userId: "user_new", isFinancialOwner: false, canClaim: false, canAccept: true };
  const pending = { pendingOwnerId: "user_new", pendingOwnerAt: new Date() };
  const accept = await payoutsRoute({ staying: STAYING, permissions: accepter, guild: pending });
  assert.equal((await accept.post({ action: "accept" })).status, 409);
  assert.equal((await accept.post({ action: "accept", confirmSubscriptions: true })).status, 200);

  const none = await payoutsRoute({ staying: [], permissions: accepter, guild: pending });
  assert.equal((await none.post({ action: "accept" })).status, 200);
});

test("the subscriptions that stay are the ones still billing the current payout account in that server", async () => {
  const db = memoryPrisma({
    roleSubscription: [
      { id: "rsub_1", guildId: SERVER, sellerId: "user_old", status: "active", productName: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "1", currentPeriodEnd: new Date("2027-01-01T00:00:00Z"), cancelAtPeriodEnd: false, createdAt: new Date(1) },
      { id: "rsub_2", guildId: SERVER, sellerId: "user_old", status: "past_due", productName: "VIP", interval: "year", amount: 99, currency: "EUR", discordUserId: "2", currentPeriodEnd: null, cancelAtPeriodEnd: true, createdAt: new Date(2) },
      { id: "rsub_3", guildId: SERVER, sellerId: "user_old", status: "canceled", productName: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "3", createdAt: new Date(3) },
      { id: "rsub_4", guildId: SERVER, sellerId: "someone", status: "active", productName: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "4", createdAt: new Date(4) },
      { id: "rsub_5", guildId: "other", sellerId: "user_old", status: "active", productName: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "5", createdAt: new Date(5) },
    ],
  });
  const handover = await loadModule("src/lib/handover-subscriptions.js", { "@/lib/prisma": { prisma: db.prisma } });
  assert.deepEqual(plain(await handover.subscriptionsStaying(SERVER, "user_old")), [
    { id: "rsub_1", product: "VIP", interval: "month", amount: 9.99, currency: "EUR", discordUserId: "1", currentPeriodEnd: "2027-01-01T00:00:00.000Z", cancelAtPeriodEnd: false },
    { id: "rsub_2", product: "VIP", interval: "year", amount: 99, currency: "EUR", discordUserId: "2", currentPeriodEnd: null, cancelAtPeriodEnd: true },
  ]);
  assert.deepEqual(plain(await handover.subscriptionsStaying(SERVER, null)), []);
  assert.match(handover.subscriptionsStayMessage(2), /^2 role subscriptions in this server keep renewing on the current Stripe account/);
});
