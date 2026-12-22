import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

const DAY_MS = 24 * 60 * 60 * 1000;
const BUYER = "123456789012345678";
const CODES = {
  OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
  CODE_PENDING: "Assigning a code to this order.",
  LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
};
const RELATIONS = {
  sale: { seller: ["user", "sellerId"], website: ["website", "websiteId"], guild: ["guild", "guildId"] },
  website: { owner: ["user", "ownerId"] },
  guild: { owner: ["user", "ownerId"] },
};
const SALE_DEFAULTS = {
  delivered: false,
  deliveredAt: null,
  refundedAt: null,
  deliveryAttempts: 0,
  roleGranted: true,
  roleExpiresAt: null,
  roleRemovedAt: null,
  disputeId: null,
  disputeStatus: null,
  disputeReason: null,
  disputedAt: null,
  disputeClosedAt: null,
  disputeOutcome: null,
};

function transactional(db, faults) {
  const queue = new Map();
  const acquire = async (key, held) => {
    if (held.includes(key)) return;
    while (queue.has(key)) await queue.get(key).promise;
    let release;
    const promise = new Promise((resolve) => {
      release = resolve;
    });
    queue.set(key, { promise, release });
    held.push(key);
  };
  const release = (key) => {
    const entry = queue.get(key);
    queue.delete(key);
    entry?.release();
  };
  const locks = [];
  const make = (held) => {
    const client = new Proxy(db.prisma, {
      get(target, key) {
        if (key === "$executeRaw") {
          return async (strings, ...values) => {
            const sql = strings.join("?");
            if (sql.includes("pg_advisory_xact_lock")) {
              locks.push(values[0]);
              if (held) await acquire(values[0], held);
            }
            return 0;
          };
        }
        if (key === "$transaction") {
          return async (work) => {
            const mine = [];
            const snapshot = structuredClone(db.tables);
            try {
              return await work(make(mine));
            } catch (error) {
              for (const name of Object.keys(db.tables)) db.tables[name] = snapshot[name] ?? [];
              throw error;
            } finally {
              mine.forEach(release);
            }
          };
        }
        if (key === "sale") {
          const model = target.sale;
          return {
            ...model,
            updateMany: async (args) => {
              if (faults.roleEnd > 0 && args.data?.roleExpiresAt) {
                faults.roleEnd -= 1;
                throw new Error("connection reset");
              }
              return model.updateMany(args);
            },
          };
        }
        return target[key];
      },
    });
    return client;
  };
  return { prisma: make(null), locks };
}

async function world({ product = {}, guild = {}, users = [] } = {}) {
  const db = memoryPrisma(
    {
      user: [{ id: "seller_1", stripeAccountId: "acct_1" }, ...users],
      guild: [{
        id: "guild_1", ownerId: "seller_1", previousOwnerId: null, ownerChangedAt: null,
        roles: [{ id: "role_1", position: 1, managed: false, permissions: "0" }], botRolePosition: 10, ...guild,
      }],
      guildProduct: [{
        id: "product_1", guildId: "guild_1", grantRoleId: "role_1", deliveryMessage: null, useCodes: false,
        roleDurationDays: 30, perUserLimit: null, price: 25, currency: "PLN", active: true, ...product,
      }],
      website: [{ id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/hook", webhookSecret: "whsec" }],
      payLink: [],
      sale: [],
      saleDispute: [],
    },
    RELATIONS,
    { sale: SALE_DEFAULTS }
  );
  const faults = { roleEnd: 0 };
  const { prisma, locks } = transactional(db, faults);
  const notifications = [];
  const webhooks = [];
  const refundedIntents = new Set();
  const disputedIntents = new Map();
  const state = { platform: true, sessions: new Map(), codes: [], claims: 0 };
  const stamp = () => Math.floor(Date.now() / 1000);
  const stripe = {
    checkout: {
      sessions: {
        list: async ({ payment_intent: intent }, options) => {
          assert.equal(options?.stripeAccount, "acct_1");
          if (state.sessions.has(intent)) return { data: [state.sessions.get(intent)].filter(Boolean) };
          const n = intent.replace(/^pi_/, "");
          return { data: [{
            id: `cs_${n}`, created: stamp(), mode: "payment", payment_status: "paid", payment_intent: intent,
            amount_total: 2500, currency: "pln",
            metadata: { guild_id: "guild_1", product_id: "product_1", product_name: "VIP", discord_user_id: BUYER },
          }] };
        },
      },
    },
    paymentIntents: {
      retrieve: async (id) => ({
        id,
        application: state.platform ? "ca_platform" : "ca_other",
        application_fee_amount: 50,
        latest_charge: { id: `ch_${id}`, refunded: refundedIntents.has(id), disputed: disputedIntents.has(id) },
      }),
    },
    disputes: {
      list: async ({ charge }, options) => {
        assert.equal(options?.stripeAccount, "acct_1");
        return { data: disputedIntents.get(charge.replace(/^ch_/, "")) ?? [] };
      },
    },
    charges: { retrieve: async () => { throw new Error("no charge lookups expected"); } },
  };
  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": CODES });
  const webhook = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => "ca_platform",
      constructWebhookEvent: (payload) => JSON.parse(payload),
    },
    "@/lib/notify": { notifyGuild: async (...args) => notifications.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => { webhooks.push(args); return { ok: true }; } },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/product-codes": { ...CODES, claimCodeForSale: async () => { state.claims += 1; return state.codes.shift() ?? null; } },
    "@/lib/deliveries": deliveries,
    "@/lib/subscription": { isQuickpayPro: () => false },
  });
  const queue = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
    "@/lib/notices": { dueNotices: async () => [] },
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
  });
  const complete = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
  });

  const send = (event) =>
    webhook.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: JSON.stringify(event) }));
  const now = () => Math.floor(Date.now() / 1000);
  const pay = (n, { metadata = {}, amount = 2500, type = "checkout.session.completed" } = {}) =>
    send({
      type,
      created: now(),
      account: "acct_1",
      data: { object: {
        id: `cs_${n}`, created: now(), mode: "payment", payment_status: "paid", payment_intent: `pi_${n}`,
        amount_total: amount, currency: "pln",
        metadata: { guild_id: "guild_1", product_id: "product_1", product_name: "VIP", discord_user_id: BUYER, ...metadata },
      } },
    });
  // Stripe's charge is refunded before its event is sent; the webhook reads the charge.
  const refund = (n, { created = now() } = {}) => {
    refundedIntents.add(`pi_${n}`);
    return send({ type: "charge.refunded", created, account: "acct_1", data: { object: { payment_intent: `pi_${n}`, refunded: true } } });
  };
  const dispute = (type, n, { id = `dp_${n}`, status = "needs_response", created = now() } = {}) =>
    send({
      type: `charge.dispute.${type}`,
      created,
      account: "acct_1",
      data: { object: { id, object: "dispute", payment_intent: `pi_${n}`, status, reason: "fraudulent", created: now() - 60 } },
    });
  const deliver = async (saleId) =>
    (await complete.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId }) }))).json();
  const poll = async () => (await queue.GET(new Request("https://quickpay.example"))).json();
  const sale = (n) => db.tables.sale.find((row) => row.paymentIntentId === `pi_${n}`);

  return { db, faults, locks, notifications, webhooks, refundedIntents, disputedIntents, state, send, pay, refund, dispute, deliver, poll, sale };
}

const days = (ms) => Math.round(ms / DAY_MS);

test("a refund shortens a stacked later sale even while that sale waits for redelivery", async () => {
  const w = await world();
  await w.pay(1);
  await w.pay(2);
  await w.deliver(w.sale(1).id);
  await w.deliver(w.sale(2).id);
  const stackedEnd = w.sale(2).roleExpiresAt.getTime();
  assert.equal(days(stackedEnd - Date.now()), 60);

  w.sale(2).delivered = false;
  assert.equal((await w.refund(1)).status, 200);
  assert.equal(days(w.sale(2).roleExpiresAt.getTime() - Date.now()), 30);
  assert.ok(w.sale(1).roleExpiresAt.getTime() <= Date.now());
});

test("a refunded sale that is itself waiting for redelivery still takes its time back from the stack", async () => {
  const w = await world();
  await w.pay(1);
  await w.pay(2);
  await w.deliver(w.sale(1).id);
  await w.deliver(w.sale(2).id);
  w.sale(1).delivered = false;
  await w.refund(1);
  assert.equal(days(w.sale(2).roleExpiresAt.getTime() - Date.now()), 30);
});

test("concurrent refunds on one stack are serialised and both shifts land", async () => {
  const w = await world();
  for (const n of [1, 2, 3]) await w.pay(n);
  for (const n of [1, 2, 3]) await w.deliver(w.sale(n).id);
  assert.equal(days(w.sale(3).roleExpiresAt.getTime() - Date.now()), 90);
  const [a, b] = await Promise.all([w.refund(1), w.refund(2)]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(days(w.sale(3).roleExpiresAt.getTime() - Date.now()), 30);
  assert.ok(w.locks.every((key) => typeof key === "string"));
  assert.ok(w.locks.includes(`role-stack:guild_1:${BUYER}:role_1`));
});

test("a role end that fails rolls the refund marker back so the retried event ends the role", async () => {
  const w = await world({ product: { roleDurationDays: null } });
  await w.pay(1);
  await w.deliver(w.sale(1).id);
  w.faults.roleEnd = 1;
  assert.equal((await w.refund(1)).status, 500);
  assert.equal(w.sale(1).refundedAt, null);
  assert.equal(w.sale(1).roleExpiresAt, null);
  assert.equal((await w.refund(1)).status, 200);
  assert.ok(w.sale(1).refundedAt instanceof Date);
  assert.ok(w.sale(1).roleExpiresAt.getTime() <= Date.now());
  assert.deepEqual([...(await w.poll()).revocations.map((r) => r.sale_id)], [w.sale(1).id]);
  assert.equal((await w.refund(1)).status, 200);
  assert.equal(w.notifications.filter(([, key]) => key === "refund").length, 1);
});

test("a lost dispute whose role end fails is retried instead of being acknowledged", async () => {
  const w = await world({ product: { roleDurationDays: null } });
  await w.pay(1);
  await w.deliver(w.sale(1).id);
  await w.dispute("created", 1);
  w.faults.roleEnd = 1;
  assert.equal((await w.dispute("closed", 1, { status: "lost" })).status, 500);
  assert.equal(w.sale(1).disputeClosedAt, null);
  assert.equal(w.db.tables.saleDispute[0].closedAt ?? null, null);
  assert.equal((await w.dispute("closed", 1, { status: "lost" })).status, 200);
  assert.equal(w.sale(1).disputeOutcome, "lost");
  assert.ok(w.sale(1).roleExpiresAt.getTime() <= Date.now());
  assert.equal(w.notifications.filter(([, , body]) => body.title === "Dispute lost").length, 1);
});

test("a refund that arrives before its sale is retried, and a sale recorded after a refund is never delivered", async () => {
  const w = await world();
  assert.equal((await w.refund(1)).status, 500);
  const stale = Math.floor((Date.now() - 4 * DAY_MS) / 1000);
  assert.equal((await w.refund(1, { created: stale })).status, 200);
  w.state.platform = false;
  assert.equal((await w.refund(9)).status, 200);
  w.state.platform = true;

  w.refundedIntents.add("pi_1");
  assert.equal((await w.pay(1)).status, 200);
  assert.ok(w.sale(1).refundedAt instanceof Date);
  assert.deepEqual((await w.poll()).deliveries, []);
  assert.equal(w.notifications.some(([, key]) => key === "paymentSuccess"), false);
  assert.equal((await w.refund(1)).status, 200);

  w.refundedIntents.add("pi_2");
  await w.pay(2, { metadata: { guild_id: undefined, product_id: undefined, discord_user_id: undefined, website_id: "web_1", button_name: "Plan" } });
  assert.ok(w.sale(2).refundedAt instanceof Date);
  assert.equal(w.webhooks.some((args) => args[2] === "payment.completed"), false);
});

test("a lost dispute that arrives before its sale is retried while the event is fresh", async () => {
  const w = await world();
  assert.equal((await w.dispute("closed", 1, { status: "lost" })).status, 500);
  const stale = Math.floor((Date.now() - 4 * DAY_MS) / 1000);
  assert.equal((await w.dispute("closed", 1, { status: "lost", created: stale })).status, 200);
});

test("a dispute already on the charge when the sale is recorded holds it at once, and a lost one is never delivered", async () => {
  const w = await world({ product: { roleDurationDays: null } });
  const created = Math.floor(Date.now() / 1000) - 120;
  w.disputedIntents.set("pi_3", [{ id: "dp_3", status: "needs_response", reason: "fraudulent", created }]);
  assert.equal((await w.pay(3)).status, 200);
  assert.equal(w.sale(3).disputeId, "dp_3");
  assert.equal(w.sale(3).disputeClosedAt, null);
  assert.deepEqual((await w.poll()).deliveries, []);
  await w.dispute("created", 3, { id: "dp_3" });
  assert.equal(w.notifications.filter(([, , body]) => body.title === "Payment disputed").length, 1);
  await w.dispute("closed", 3, { id: "dp_3", status: "won" });
  assert.equal(w.sale(3).disputeOutcome, "won");
  assert.deepEqual([...(await w.poll()).deliveries.map((d) => d.sale_id)], [w.sale(3).id]);

  w.disputedIntents.set("pi_4", [
    { id: "dp_4a", status: "won", reason: "fraudulent", created: created - 60 },
    { id: "dp_4b", status: "lost", reason: "fraudulent", created },
  ]);
  assert.equal((await w.pay(4)).status, 200);
  assert.equal(w.sale(4).disputeOutcome, "lost");
  assert.ok(!(await w.poll()).deliveries.some((d) => d.sale_id === w.sale(4).id));
  assert.equal((await w.dispute("closed", 4, { id: "dp_4b", status: "lost" })).status, 200);
  assert.equal(w.notifications.filter(([, , body]) => body.title === "Dispute lost").length, 1);
  assert.equal(w.db.tables.saleDispute.filter((row) => row.saleId === w.sale(4).id).length, 2);
});

test("a second dispute on a payment whose first dispute closed reopens the hold and its loss revokes", async () => {
  const w = await world({ product: { roleDurationDays: null } });
  await w.pay(1);
  await w.dispute("created", 1, { id: "dp_a" });
  await w.dispute("closed", 1, { id: "dp_a", status: "warning_closed" });
  assert.equal(w.sale(1).disputeOutcome, "other");
  assert.deepEqual([...(await w.poll()).deliveries.map((d) => d.sale_id)], [w.sale(1).id]);

  await w.dispute("created", 1, { id: "dp_b" });
  assert.equal(w.sale(1).disputeId, "dp_b");
  assert.equal(w.sale(1).disputeClosedAt, null);
  assert.deepEqual((await w.poll()).deliveries, []);

  await w.dispute("closed", 1, { id: "dp_b", status: "lost" });
  assert.equal(w.sale(1).disputeOutcome, "lost");
  await w.dispute("closed", 1, { id: "dp_b", status: "lost" });
  await w.dispute("created", 1, { id: "dp_b" });
  assert.equal(w.notifications.filter(([, , body]) => body.title === "Payment disputed").length, 2);
  assert.equal(w.notifications.filter(([, , body]) => body.title === "Dispute lost").length, 1);
  assert.equal(w.db.tables.saleDispute.length, 2);
});

test("while a later dispute is still open, winning the earlier one keeps the order held, and a loss stays final", async () => {
  const w = await world({ product: { roleDurationDays: null } });
  await w.pay(1);
  await w.dispute("created", 1, { id: "dp_a" });
  await w.dispute("created", 1, { id: "dp_b" });
  await w.dispute("closed", 1, { id: "dp_a", status: "won" });
  assert.equal(w.sale(1).disputeId, "dp_b");
  assert.equal(w.sale(1).disputeClosedAt, null);
  assert.deepEqual((await w.poll()).deliveries, []);
  assert.match(w.notifications.at(-1)[2].description, /still open/);

  await w.dispute("closed", 1, { id: "dp_b", status: "lost" });
  assert.equal(w.sale(1).disputeOutcome, "lost");
  assert.deepEqual((await w.poll()).deliveries, []);
});

test("a guild sale without a pay link must match the product, its price and the current payee", async () => {
  const cheap = await world();
  await cheap.pay(1, { amount: 200 });
  assert.equal(cheap.db.tables.sale.length, 0);

  const paused = await world({ product: { active: false } });
  await paused.pay(1);
  assert.equal(paused.db.tables.sale.length, 0);

  const moved = await world({
    guild: { ownerId: "seller_2", previousOwnerId: "seller_1", ownerChangedAt: new Date(Date.now() + 60_000) },
    users: [{ id: "seller_2", stripeAccountId: "acct_2" }],
  });
  await moved.pay(1, { metadata: { seller_id: "seller_1" } });
  assert.equal(moved.db.tables.sale.length, 0);

  const foreign = await world({ guild: { id: "guild_1" }, product: { guildId: "guild_other" } });
  await foreign.pay(1);
  assert.equal(foreign.db.tables.sale.length, 0);

  const fine = await world();
  await fine.pay(1);
  assert.equal(fine.db.tables.sale.length, 1);
});

test("concurrent delayed payments cannot exceed the per-buyer limit", async () => {
  const w = await world({ product: { perUserLimit: 1, roleDurationDays: null } });
  await Promise.all([
    w.pay(1, { type: "checkout.session.async_payment_succeeded" }),
    w.pay(2, { type: "checkout.session.async_payment_succeeded" }),
  ]);
  const errors = w.db.tables.sale.map((row) => row.deliveryError ?? null).sort();
  assert.deepEqual(errors, [null, CODES.LIMIT_EXCEEDED].sort());
  assert.ok(w.locks.includes(`bot-checkout:guild_1:${BUYER}`));
  assert.equal((await w.poll()).deliveries.length, 1);
});

test("an unsafe stored role is never handed out and an unsynced server holds the grant", async () => {
  const staff = await world({ guild: { roles: [{ id: "role_1", position: 1, managed: false, permissions: "8" }] }, product: { deliveryMessage: "hi" } });
  await staff.pay(1);
  const { deliveries } = await staff.poll();
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].grant_role_id, null);
  assert.equal(staff.sale(1).roleGranted, false);
  assert.ok(staff.sale(1).roleRemovedAt instanceof Date);

  const unsynced = await world({ guild: { roles: null } });
  await unsynced.pay(1);
  assert.deepEqual((await unsynced.poll()).deliveries, []);
  assert.ok(unsynced.sale(1).nextAttemptAt > new Date());

  const above = await world({ guild: { botRolePosition: 1 } });
  await above.pay(1);
  assert.deepEqual((await above.poll()).deliveries, []);
  assert.equal(above.sale(1).roleRemovedAt, null);
});

test("a refund or dispute on a payment quickpay never records is acknowledged instead of retried for days", async () => {
  const w = await world();
  w.state.sessions.set("pi_shop", { id: "cs_shop", mode: "payment", amount_total: 2500, currency: "pln", metadata: { shop_id: "shop_1", order_id: "o_1" } });
  assert.equal((await w.refund("shop")).status, 200);
  assert.equal((await w.dispute("created", "shop")).status, 200);
  assert.equal((await w.dispute("closed", "shop", { status: "lost" })).status, 200);

  w.state.sessions.set("pi_none", null);
  assert.equal((await w.refund("none")).status, 200);

  w.state.sessions.set("pi_cheap", { id: "cs_cheap", mode: "payment", amount_total: 200, currency: "pln", metadata: { guild_id: "guild_1", product_id: "product_1" } });
  assert.equal((await w.refund("cheap")).status, 200);

  w.state.sessions.set("pi_gone", { id: "cs_gone", mode: "payment", amount_total: 2500, currency: "pln", metadata: { guild_id: "guild_missing", product_id: "product_1" } });
  assert.equal((await w.refund("gone")).status, 200);

  w.db.tables.user.push({ id: "seller_9", stripeAccountId: "acct_9" });
  w.db.tables.website.push({ id: "web_9", ownerId: "seller_9", webhookUrl: null, webhookSecret: null });
  w.state.sessions.set("pi_site", { id: "cs_site", mode: "payment", amount_total: 2500, currency: "pln", metadata: { website_id: "web_9" } });
  assert.equal((await w.refund("site")).status, 200);

  w.state.sessions.set("pi_mine", { id: "cs_mine", mode: "payment", amount_total: 1000, currency: "pln", metadata: { website_id: "web_1" } });
  assert.equal((await w.refund("mine")).status, 500);
  assert.equal((await w.dispute("created", "mine")).status, 500);
  assert.equal((await w.refund(5)).status, 500);
});

test("a duplicate completion for a refunded code sale binds no code, and a delivered code sale without one is re-queued", async () => {
  const w = await world({ product: { useCodes: true, grantRoleId: null, roleDurationDays: null } });
  w.refundedIntents.add("pi_1");
  await w.pay(1);
  assert.ok(w.sale(1).refundedAt instanceof Date);
  w.state.codes.push("CODE-1");
  await w.pay(1);
  assert.equal(w.sale(1).deliveryCode ?? null, null);
  assert.equal(w.state.claims, 0);
  assert.deepEqual(w.state.codes, ["CODE-1"]);

  w.state.codes.length = 0;
  await w.pay(2);
  assert.equal(w.sale(2).deliveryError, CODES.OUT_OF_CODES);
  w.sale(2).refundedAt = new Date();
  w.state.codes.push("CODE-2");
  const claims = w.state.claims;
  await w.pay(2);
  assert.equal(w.sale(2).deliveryCode ?? null, null);
  assert.equal(w.state.claims, claims);
  assert.deepEqual(w.state.codes, ["CODE-2"]);

  w.state.codes.length = 0;
  await w.pay(3);
  Object.assign(w.sale(3), { delivered: true, deliveredAt: new Date(), deliveryError: null, deliveryAttempts: 7 });
  await w.pay(3);
  assert.equal(w.sale(3).delivered, false);
  assert.equal(w.sale(3).deliveryError, CODES.OUT_OF_CODES);
  assert.equal(w.sale(3).deliveryAttempts, 0);

  await w.pay(4, { metadata: { discord_user_id: undefined } });
  assert.equal(w.sale(4).delivered, true);
  await w.pay(4, { metadata: { discord_user_id: undefined } });
  assert.equal(w.sale(4).deliveryError ?? null, null);
  assert.equal(w.sale(4).delivered, true);
});

test("a website sale recorded on an already disputed charge records the dispute and tells the seller's backend", async () => {
  const w = await world();
  const created = Math.floor(Date.now() / 1000) - 120;
  const site = { guild_id: undefined, product_id: undefined, discord_user_id: undefined, website_id: "web_1", button_name: "Plan" };
  w.disputedIntents.set("pi_7", [{ id: "dp_7", status: "lost", reason: "fraudulent", created }]);
  assert.equal((await w.pay(7, { metadata: site })).status, 200);
  assert.equal(w.sale(7).disputeId, "dp_7");
  assert.equal(w.sale(7).disputeOutcome, "lost");
  assert.deepEqual(w.webhooks.map((args) => args[2]), ["payment.completed", "payment.dispute_closed"]);
  assert.equal(w.webhooks[1][3].outcome, "lost");
  assert.equal(w.webhooks[1][3].dispute_id, "dp_7");
  await w.dispute("closed", 7, { id: "dp_7", status: "lost" });
  assert.equal(w.webhooks.length, 2);

  w.disputedIntents.set("pi_8", [{ id: "dp_8", status: "needs_response", reason: "fraudulent", created }]);
  await w.pay(8, { metadata: site });
  assert.equal(w.sale(8).disputeClosedAt, null);
  assert.deepEqual(w.webhooks.slice(2).map((args) => args[2]), ["payment.completed", "payment.disputed"]);
  await w.dispute("created", 8, { id: "dp_8" });
  assert.equal(w.webhooks.length, 4);
  await w.dispute("closed", 8, { id: "dp_8", status: "won" });
  assert.equal(w.webhooks.at(-1)[2], "payment.dispute_closed");
  assert.equal(w.webhooks.at(-1)[3].outcome, "won");
});
