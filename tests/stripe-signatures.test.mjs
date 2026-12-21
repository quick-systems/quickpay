import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { loadModule } from "./helpers.mjs";

test("both endpoint signing secrets verify real Stripe signatures; tampering is rejected", async () => {
  const stripe = new Stripe("sk_test_local_signature_test");
  const env = {
    STRIPE_SECRET_KEY: "sk_test_local_signature_test",
    STRIPE_WEBHOOK_SECRET: "whsec_platform_test",
    STRIPE_WEBHOOK_SECRET_CONNECT: "whsec_connect_test",
  };
  const { constructWebhookEvent } = await loadModule("src/lib/stripe.js", {
    stripe: { default: Stripe },
  }, { process: { env } });
  const payload = JSON.stringify({ id: "evt_test", type: "checkout.session.async_payment_succeeded", data: { object: {} } });
  for (const secret of [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_WEBHOOK_SECRET_CONNECT]) {
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    assert.equal(constructWebhookEvent(payload, signature).id, "evt_test");
    assert.throws(() => constructWebhookEvent(`${payload} `, signature));
  }
  const wrong = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_wrong" });
  assert.throws(() => constructWebhookEvent(payload, wrong));
});

test("bot delivery queue filters held sales in the query and never re-grants an ended role", async () => {
  let query;
  let lease;
  const lib = await loadModule("src/lib/deliveries.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/product-codes": { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" },
  });
  const past = new Date(Date.now() - 1000);
  const future = new Date(Date.now() + 60_000);
  const { GET } = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/prisma": { prisma: {
      sale: { findMany: async (args) => { query = args; return [
        { id: "s1", deliveryCode: "KEY", grantRoleId: "r1", roleDurationDays: 30, roleExpiresAt: past, roleRemovedAt: past },
        { id: "s2", deliveryCode: null, grantRoleId: "r1", roleDurationDays: 30, roleExpiresAt: future, roleRemovedAt: null, payLinkId: "pl_2" },
        { id: "s3", deliveryCode: null, grantRoleId: "r1", roleDurationDays: null, roleExpiresAt: null, roleRemovedAt: null },
      ]; }, updateMany: async (args) => { lease = args; return { count: args.where.id.in.length }; } },
      payLink: { findMany: async () => [] },
      guild: { findMany: async () => [{ id: undefined, roles: [{ id: "r1", position: 1, managed: false, permissions: "0" }], botRolePosition: 5 }] },
    } },
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
    "@/lib/deliveries": {
      DELIVERY_LEASE_MS: lib.DELIVERY_LEASE_MS,
      MAX_DELIVERY_ATTEMPTS: 40,
      ROLES_WAITING: lib.ROLES_WAITING,
      ROLE_ABOVE_BOT: lib.ROLE_ABOVE_BOT,
      notHeldWhere: lib.notHeldWhere,
      notDisputedWhere: lib.notDisputedWhere,
      roleHasEnded: lib.roleHasEnded,
      dueRevocations: async () => [],
    },
    "@/lib/notices": { dueNotices: async () => [] },
  });
  const response = await GET(new Request("https://quickpay.example"));
  assert.equal(response.status, 200);
  const where = query.where;
  assert.equal(where.refundedAt, null);
  assert.equal(where.delivered, false);
  assert.equal(where.deliveryAttempts.lt, 40);
  assert.deepEqual(JSON.parse(JSON.stringify(where.AND[0])), {
    OR: [{ deliveryCode: { not: null } }, { deliveryError: null }, { deliveryError: { notIn: ["OUT", "PENDING", "LIMIT"] } }],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(where.AND.at(-1))), {
    OR: [{ disputeId: null }, { disputeClosedAt: { not: null }, disputeOutcome: { in: ["won", "other"] } }],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(query.orderBy)), [
    { nextAttemptAt: { sort: "asc", nulls: "first" } },
    { createdAt: "asc" },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(lease.where)), { id: { in: ["s1", "s2", "s3"] }, delivered: false }, "every order handed out is leased");
  assert.ok(lease.data.nextAttemptAt.getTime() - Date.now() > lib.DELIVERY_LEASE_MS - 5_000);
  const body = await response.json();
  assert.deepEqual(body.deliveries.map((d) => d.grant_role_id), [null, "r1", "r1"]);
  assert.equal(body.deliveries[0].role_duration_days, null);
  assert.equal(body.deliveries[1].pay_link_id, "pl_2");
});

const codes = { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" };

async function completeHarness(sale, { covering = null, refundDuringUpdate = false } = {}) {
  const writes = [];
  const prisma = { $transaction: async (fn) => fn(prisma), $executeRaw: async () => 0, sale: {
    findUnique: async () => ({ ...sale }),
    findFirst: async () => covering,
    updateMany: async ({ where, data }) => {
      if (refundDuringUpdate && where.refundedAt === null) {
        sale.refundedAt = new Date();
        return { count: 0 };
      }
      if (where.delivered === false && sale.delivered) return { count: 0 };
      writes.push(data);
      Object.assign(sale, data);
      return { count: 1 };
    },
  } };
  const lib = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": codes });
  const { POST } = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": lib,
  });
  const call = async (body) => (await POST(new Request("https://quickpay.example", {
    method: "POST", body: JSON.stringify({ sale_id: sale.id, ...body }),
  }))).json();
  return { call, writes, sale };
}

const pendingSale = (extra = {}) => ({
  id: "sale_1", delivered: false, deliveredAt: null, guildId: "g1", discordUserId: "u1", grantRoleId: "r1",
  roleDurationDays: null, roleExpiresAt: null, roleRemovedAt: null, roleGranted: true, refundedAt: null,
  deliveryCode: null, deliveryError: null, ...extra,
});

test("a poll that fails after picking its orders leases none of them, so they are handed out again on the next poll", async () => {
  let lease = null;
  const lib = await loadModule("src/lib/deliveries.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/product-codes": { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" },
  });
  const { GET } = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/prisma": { prisma: {
      sale: {
        findMany: async () => [{ id: "s1", deliveryCode: "KEY", grantRoleId: null, roleDurationDays: null, roleExpiresAt: null, roleRemovedAt: null }],
        updateMany: async (args) => { lease = args; return { count: 1 }; },
      },
      payLink: { findMany: async () => [] },
      guild: { findMany: async () => [] },
    } },
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
    "@/lib/deliveries": {
      DELIVERY_LEASE_MS: lib.DELIVERY_LEASE_MS,
      MAX_DELIVERY_ATTEMPTS: 40,
      ROLES_WAITING: lib.ROLES_WAITING,
      ROLE_ABOVE_BOT: lib.ROLE_ABOVE_BOT,
      notHeldWhere: lib.notHeldWhere,
      notDisputedWhere: lib.notDisputedWhere,
      roleHasEnded: lib.roleHasEnded,
      dueRevocations: async () => [],
    },
    "@/lib/notices": { dueNotices: async () => { throw new Error("database went away"); } },
  });
  await assert.rejects(() => GET(new Request("https://quickpay.example")), /database went away/);
  assert.equal(lease, null, "nothing the bot never received is held back");
});

test("a refund that lands while the bot delivers still ends the role", async () => {
  const early = await completeHarness(pendingSale({ refundedAt: new Date() }));
  const body = await early.call({});
  assert.equal(body.refunded, true);
  assert.ok(early.sale.roleExpiresAt instanceof Date);
  assert.equal(early.sale.delivered, true);

  const racing = await completeHarness(pendingSale(), { refundDuringUpdate: true });
  assert.equal((await racing.call({})).refunded, true);
  assert.ok(racing.sale.roleExpiresAt instanceof Date);
});

test("a role the buyer already had outside quickpay is not counted as granted", async () => {
  const outside = await completeHarness(pendingSale());
  await outside.call({ role_already_held: true });
  assert.equal(outside.sale.roleGranted, false);

  const stacked = await completeHarness(pendingSale(), { covering: { roleGranted: true } });
  await stacked.call({ role_already_held: true });
  assert.equal(stacked.sale.roleGranted, true);

  const resent = await completeHarness(pendingSale({ deliveredAt: new Date() }));
  await resent.call({ role_already_held: true });
  assert.equal(resent.sale.roleGranted, true);
});

test("a sale still waiting for its code cannot be marked delivered", async () => {
  const h = await completeHarness(pendingSale({ deliveryError: "PENDING" }));
  assert.equal((await h.call({})).error, true);
  assert.equal(h.writes.length, 0);
});

test("revocations skip roles quickpay never granted and wait for a pending renewal", async () => {
  const marked = [];
  const due = [
    { id: "a", guildId: "g", discordUserId: "u", grantRoleId: "r", roleGranted: false },
    { id: "b", guildId: "g", discordUserId: "u", grantRoleId: "r2", roleGranted: true },
    { id: "c", guildId: "g", discordUserId: "u", grantRoleId: "r3", roleGranted: true },
  ];
  const prisma = { sale: {
    findMany: async ({ where }) => (where.delivered === false ? [] : due),
    findFirst: async ({ where }) => (where.delivered === false && where.grantRoleId === "r2" ? { id: "renewal" } : null),
    updateMany: async ({ where, data }) => { (data.roleRemovedAt ? marked : pushed).push(where.id ?? where.grantRoleId); return { count: 1 }; },
  } };
  const pushed = [];
  const { dueRevocations } = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": codes });
  const revoke = await dueRevocations(new Date());
  assert.deepEqual([...revoke.map((s) => s.id)], ["c"]);
  assert.deepEqual(marked, ["a"]);
  assert.deepEqual(pushed, ["r2"]);
});

test("connected-account retrieves send Stripe-Account as a header, not as a query parameter", async () => {
  const { default: Stripe } = await import("stripe");
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), account: new Headers(init?.headers ?? {}).get("stripe-account") });
    return new Response(JSON.stringify({ id: "pi_1", object: "payment_intent" }), {
      status: 200,
      headers: { "content-type": "application/json", "request-id": "req_test" },
    });
  };
  const stripe = new Stripe("sk_test_offline", { httpClient: Stripe.createFetchHttpClient(fakeFetch), maxNetworkRetries: 0 });

  await stripe.paymentIntents.retrieve("pi_1", {}, { stripeAccount: "acct_1" });
  assert.equal(calls[0].account, "acct_1");
  assert.ok(!calls[0].url.includes("stripeAccount"));

  await stripe.paymentIntents.retrieve("pi_1", { stripeAccount: "acct_1" });
  assert.equal(calls[1].account, null);
  assert.ok(calls[1].url.includes("stripeAccount"));
});

test("rows skipped as renewing cannot pin the global revocation window", async () => {
  const { memoryPrisma } = await import("./memory-prisma.mjs");
  const now = new Date();
  const old = (minutes) => new Date(now.getTime() - minutes * 60_000);
  const sale = [];
  for (let i = 0; i < 120; i += 1) {
    sale.push({ id: `stuck_${String(i).padStart(3, "0")}`, source: "GUILD", guildId: "attacker", discordUserId: "u1", grantRoleId: "r1",
      roleRemovedAt: null, roleExpiresAt: old(1000 - i), delivered: false, refundedAt: old(2000), roleGranted: true });
  }
  sale.push({ id: "held_order", source: "GUILD", guildId: "attacker", discordUserId: "u1", grantRoleId: "r1", delivered: false, createdAt: now,
    refundedAt: null, deliveryAttempts: 0, deliveryError: null, deliveryCode: null, disputeId: null, roleGranted: true });
  sale.push({ id: "victim_due", source: "GUILD", guildId: "victim", discordUserId: "u2", grantRoleId: "r9", roleRemovedAt: null,
    roleExpiresAt: old(5), delivered: true, refundedAt: null, roleGranted: true });
  const { prisma } = memoryPrisma({ sale });
  const { dueRevocations } = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": codes });
  const revoke = await dueRevocations(now);
  assert.deepEqual([...revoke.map((s) => s.id)], ["victim_due"]);

  sale.find((row) => row.id === "held_order").deliveryError = codes.OUT_OF_CODES;
  const { prisma: heldDb } = memoryPrisma({ sale });
  const held = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma: heldDb }, "@/lib/product-codes": codes });
  const next = await held.dueRevocations(now);
  assert.equal(next.length, 50);
  assert.equal(next[0].id, "stuck_000");
});
