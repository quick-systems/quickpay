import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

const DAY_MS = 24 * 60 * 60 * 1000;
const CODES = {
  OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
  CODE_PENDING: "Assigning a code to this order.",
  LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
};
const BUYER = "123456789012345678";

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
  disputeId: null,
  disputeStatus: null,
  disputeReason: null,
  disputedAt: null,
  disputeClosedAt: null,
  disputeOutcome: null,
};

async function world({ product = {}, application = "ca_platform", platformApp = "ca_platform" } = {}) {
  const db = memoryPrisma(
    {
      user: [{ id: "seller_1", stripeAccountId: "acct_1" }],
      guild: [{
        id: "guild_1", ownerId: "seller_1", previousOwnerId: null, ownerChangedAt: null,
        roles: [{ id: "role_1", position: 1, managed: false, permissions: "0" }], botRolePosition: 10,
      }],
      guildProduct: [{
        id: "product_1", guildId: "guild_1", grantRoleId: "role_1", deliveryMessage: "Thanks", useCodes: false,
        roleDurationDays: null, perUserLimit: null, price: 25, currency: "PLN", active: true, ...product,
      }],
      website: [{ id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/hook", webhookSecret: "whsec" }],
      payLink: [],
      sale: [],
    },
    RELATIONS,
    { sale: SALE_DEFAULTS }
  );
  const { prisma } = db;
  const notifications = [];
  const webhooks = [];
  const codePool = [];
  const charges = new Map();
  const state = { application, platformApp };
  let event;

  const stripe = {
    paymentIntents: {
      retrieve: async () => ({
        application_fee_amount: 50,
        application: state.application,
        ...(state.refunded ? { latest_charge: { id: "ch_1", amount: 2500, amount_refunded: 2500, refunded: true } } : {}),
      }),
    },
    charges: {
      retrieve: async (id, _params, options) => {
        if (options?.stripeAccount !== "acct_1" || !charges.has(id)) throw new Error(`Unknown charge ${id}`);
        return charges.get(id);
      },
    },
  };
  const productCodes = { ...CODES, claimCodeForSale: async () => codePool.shift() ?? null };
  const deliveries = await loadModule("src/lib/deliveries.js", {
    "@/lib/prisma": { prisma },
    "@/lib/product-codes": productCodes,
  });
  const webhook = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => state.platformApp,
      constructWebhookEvent: () => event,
    },
    "@/lib/notify": { notifyGuild: async (...args) => notifications.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => { webhooks.push(args); return { ok: true }; } },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/product-codes": productCodes,
    "@/lib/deliveries": deliveries,
    "@/lib/subscription": { isQuickpayPro: () => false },
  });
  const botAuth = { checkBotSecret: () => true };
  const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma } });
  const queue = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
    "@/lib/notices": notices,
    "@/lib/roles": await loadModule("src/lib/roles.js", {}),
  });
  const complete = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
  });
  const purchases = await loadModule("src/app/api/bot/purchases/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": botAuth,
    "@/lib/deliveries": deliveries,
  });

  const send = async (next) => {
    event = next;
    return webhook.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };

  const pay = (metadata = { guild_id: "guild_1", product_id: "product_1", product_name: "VIP", discord_user_id: BUYER }, type = "checkout.session.completed") =>
    send({
      type,
      account: "acct_1",
      data: { object: {
        id: "cs_1", created: Math.floor(Date.now() / 1000), mode: "payment", payment_status: "paid", payment_intent: "pi_1",
        amount_total: 2500, currency: "pln", metadata,
      } },
    });

  const dispute = (type, { status = "needs_response", reason = "fraudulent", id = "dp_1", account = "acct_1", ...rest } = {}) =>
    send({
      type: `charge.dispute.${type}`,
      account,
      data: { object: { id, object: "dispute", payment_intent: "pi_1", charge: "ch_1", status, reason, created: Math.floor(Date.now() / 1000) - 60, ...rest } },
    });

  // Stripe's charge is refunded before its event is sent; the webhook reads the charge.
  const refund = () => {
    state.refunded = true;
    return send({ type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: true } } });
  };

  const poll = async () => (await queue.GET(new Request("https://quickpay.example"))).json();

  const deliver = async (saleId, body = {}) =>
    (await complete.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId, ...body }) }))).json();

  const listPurchases = async () => {
    const url = new URL(`https://quickpay.example/api/bot/purchases?guild_id=guild_1&user_id=${BUYER}`);
    return (await purchases.GET({ nextUrl: url, headers: new Headers() })).json();
  };

  const sale = () => db.tables.sale[0];
  const disputeAlerts = () => notifications.filter(([, key]) => key === "disputes");

  return {
    db, state, notifications, webhooks, codePool, charges, send, pay, dispute, refund, poll, deliver, listPurchases,
    sale, disputeAlerts, deliveries,
  };
}

test("dispute before delivery: the order is held while open and released when the seller wins", async () => {
  const w = await world();
  await w.pay();
  const saleId = w.sale().id;
  assert.deepEqual((await w.poll()).deliveries.map((d) => d.sale_id), [saleId]);

  assert.equal((await w.dispute("created")).status, 200);
  assert.equal(w.sale().disputeId, "dp_1");
  assert.equal(w.sale().disputeStatus, "needs_response");
  assert.equal(w.sale().disputeReason, "fraudulent");
  assert.ok(w.sale().disputedAt instanceof Date);
  assert.equal(w.sale().delivered, false);
  assert.equal(w.sale().roleExpiresAt ?? null, null);
  assert.deepEqual((await w.poll()).deliveries, []);
  assert.equal(w.disputeAlerts().length, 1);
  assert.match(w.disputeAlerts()[0][2].description, /held until the dispute closes/);

  await w.dispute("closed", { status: "won" });
  assert.equal(w.sale().disputeOutcome, "won");
  assert.ok(w.sale().disputeClosedAt instanceof Date);
  assert.deepEqual((await w.poll()).deliveries.map((d) => d.sale_id), [saleId]);
  assert.equal(w.sale().roleExpiresAt ?? null, null);
  assert.deepEqual((await w.poll()).revocations, []);
  assert.equal(w.disputeAlerts().length, 2);
  assert.equal(w.disputeAlerts()[1][2].title, "Dispute won");
});

test("dispute after delivery keeps access while open; losing it ends a timed role like a refund", async () => {
  const w = await world({ product: { roleDurationDays: 30 } });
  await w.pay();
  const saleId = w.sale().id;
  await w.deliver(saleId);
  const expires = w.sale().roleExpiresAt;
  assert.ok(expires.getTime() > Date.now() + 29 * DAY_MS);

  await w.dispute("created");
  assert.equal(w.sale().roleExpiresAt.getTime(), expires.getTime());
  assert.equal(w.sale().delivered, true);
  assert.deepEqual((await w.poll()).revocations, []);

  await w.dispute("closed", { status: "lost" });
  assert.equal(w.sale().disputeOutcome, "lost");
  assert.ok(w.sale().roleExpiresAt.getTime() <= Date.now());
  const { revocations, deliveries } = await w.poll();
  assert.deepEqual(revocations.map((r) => [r.sale_id, r.role_id, r.dispute_lost]), [[saleId, "role_1", true]]);
  assert.deepEqual(deliveries, []);
  assert.equal(w.disputeAlerts().at(-1)[2].title, "Dispute lost");
  assert.match(w.disputeAlerts().at(-1)[2].description, /role from this order is being removed/);
});

test("losing a dispute over a permanent role schedules its removal", async () => {
  const w = await world();
  await w.pay();
  await w.deliver(w.sale().id);
  assert.equal(w.sale().roleExpiresAt ?? null, null);
  await w.dispute("closed", { status: "lost" });
  assert.ok(w.sale().roleExpiresAt.getTime() <= Date.now());
  assert.deepEqual((await w.poll()).revocations.map((r) => r.sale_id), [w.sale().id]);
});

test("dispute lost before delivery: never delivered, and a delivery already in flight is undone", async () => {
  const w = await world({ product: { roleDurationDays: 7 } });
  await w.pay();
  const saleId = w.sale().id;
  await w.dispute("created");
  await w.dispute("closed", { status: "lost" });
  assert.equal(w.sale().delivered, false);
  assert.deepEqual((await w.poll()).deliveries, []);
  assert.deepEqual(
    (await w.poll()).revocations.map((r) => [r.sale_id, r.delivered, r.dispute_lost, r.role_granted]),
    [[saleId, false, true, false]]
  );
  assert.match(w.disputeAlerts().at(-1)[2].description, /will not be delivered/);

  const late = await w.deliver(saleId);
  assert.equal(late.error, true);
  assert.equal(late.held, true);
  assert.equal(late.reason, "dispute_lost");
  assert.equal(w.sale().delivered, false);
  assert.equal(w.sale().deliveredAt, null);
  assert.ok(w.sale().roleExpiresAt.getTime() <= Date.now());
  assert.deepEqual((await w.poll()).revocations.map((r) => r.sale_id), [saleId]);
});

test("duplicate dispute events notify once and keep one record", async () => {
  const w = await world();
  await w.pay({ website_id: "web_1", button_name: "Pro plan" });
  await Promise.all([w.dispute("created"), w.dispute("created")]);
  await w.dispute("created");
  await w.dispute("updated", { status: "under_review" });
  await w.dispute("updated", { status: "under_review" });
  assert.equal(w.sale().disputeStatus, "under_review");
  await Promise.all([w.dispute("closed", { status: "lost" }), w.dispute("closed", { status: "lost" })]);
  await w.dispute("closed", { status: "lost" });
  const events = w.webhooks.map((args) => args[2]);
  assert.deepEqual(events.filter((e) => e !== "payment.completed"), ["payment.disputed", "payment.dispute_closed"]);
  const closed = w.webhooks.find((args) => args[2] === "payment.dispute_closed")[3];
  assert.equal(closed.outcome, "lost");
  assert.equal(closed.dispute_id, "dp_1");
  assert.equal(closed.sale_id, w.sale().id);
  assert.equal(closed.website_id, "web_1");
  assert.equal(closed.payment_intent, "pi_1");
  assert.equal(w.sale().disputeOutcome, "lost");
});

test("out of order: a close that arrives first is final, and later created or updated events change nothing", async () => {
  const w = await world();
  await w.pay();
  await w.dispute("closed", { status: "lost" });
  const closedAt = w.sale().disputeClosedAt;
  const roleEnd = w.sale().roleExpiresAt;
  await w.dispute("created", { status: "needs_response" });
  await w.dispute("updated", { status: "under_review" });
  assert.equal(w.sale().disputeStatus, "lost");
  assert.equal(w.sale().disputeOutcome, "lost");
  assert.equal(w.sale().disputeClosedAt, closedAt);
  assert.equal(w.sale().roleExpiresAt, roleEnd);
  assert.equal(w.disputeAlerts().length, 1);
  assert.equal(w.disputeAlerts()[0][2].title, "Dispute lost");

  const early = await world();
  await early.pay();
  await early.dispute("updated", { status: "under_review" });
  await early.dispute("created", { status: "needs_response" });
  assert.equal(early.sale().disputeId, "dp_1");
  assert.equal(early.disputeAlerts().length, 1);
  assert.deepEqual((await early.poll()).deliveries, []);
});

test("a refund during an open dispute ends the role once; the later close does not end it again", async () => {
  const w = await world({ product: { roleDurationDays: 30 } });
  await w.pay();
  await w.deliver(w.sale().id);
  await w.dispute("created");
  await w.refund();
  const refundedEnd = w.sale().roleExpiresAt;
  assert.ok(w.sale().refundedAt instanceof Date);
  assert.ok(refundedEnd.getTime() <= Date.now());
  await w.dispute("closed", { status: "lost" });
  assert.equal(w.sale().roleExpiresAt, refundedEnd);
  assert.equal(w.sale().disputeOutcome, "lost");
  assert.doesNotMatch(w.disputeAlerts().at(-1)[2].description, /being removed/);

  const won = await world();
  await won.pay();
  await won.dispute("created");
  await won.refund();
  await won.dispute("closed", { status: "won" });
  assert.deepEqual((await won.poll()).deliveries, []);
  assert.match(won.disputeAlerts().at(-1)[2].description, /refunded, so nothing more is delivered/);
});

test("a delivered code cannot be taken back, so a lost dispute records that and stops showing it", async () => {
  const w = await world({ product: { grantRoleId: null, useCodes: true } });
  w.codePool.push("KEY-123");
  await w.pay();
  assert.equal(w.sale().deliveryCode, "KEY-123");
  await w.deliver(w.sale().id);
  assert.equal((await w.listPurchases()).purchases[0].code, "KEY-123");
  await w.dispute("closed", { status: "lost" });
  assert.match(w.sale().deliveryError, /cannot be taken back/);
  assert.match(w.disputeAlerts().at(-1)[2].description, /code was already delivered/);
  const [purchase] = (await w.listPurchases()).purchases;
  assert.equal(purchase.code, null);
  assert.equal(purchase.dispute_lost, true);
});

test("an undelivered code stays hidden from the buyer while the dispute is open", async () => {
  const w = await world({ product: { grantRoleId: null, useCodes: true } });
  w.codePool.push("KEY-456");
  await w.pay();
  await w.dispute("created");
  const [purchase] = (await w.listPurchases()).purchases;
  assert.equal(purchase.code, null);
  assert.equal(purchase.disputed, true);
  await w.dispute("closed", { status: "won" });
  assert.equal((await w.listPurchases()).purchases[0].code, "KEY-456");
});

test("a late or retried checkout event never overwrites the dispute record", async () => {
  const w = await world();
  await w.pay();
  await w.dispute("created");
  const before = { ...w.sale() };
  await w.pay(undefined, "checkout.session.async_payment_succeeded");
  await w.pay();
  assert.equal(w.db.tables.sale.length, 1);
  for (const key of ["disputeId", "disputeStatus", "disputeReason", "disputedAt", "disputeClosedAt", "disputeOutcome", "delivered"]) {
    assert.equal(w.sale()[key], before[key], key);
  }
  assert.deepEqual((await w.poll()).deliveries, []);
});

test("a dispute on another account's payment, or on a payment quickpay did not create, changes nothing", async () => {
  const w = await world();
  await w.pay();
  await w.dispute("created", { account: "acct_other" });
  assert.equal(w.sale().disputeId, null);

  const foreign = await world({ application: "ca_someone_else" });
  const response = await foreign.dispute("created", { payment_intent: "pi_unknown" });
  assert.equal(response.status, 200);
  assert.equal(foreign.notifications.length, 0);
});

test("a dispute that beats its sale to the webhook is retried until the sale exists", async () => {
  const w = await world();
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    assert.equal((await w.dispute("created")).status, 500);
    w.state.platformApp = null;
    assert.equal((await w.dispute("created")).status, 500);
  } finally {
    console.error = original;
  }
  assert.ok(errors.some((line) => line.includes("STRIPE_CONNECT_APPLICATION_ID")));
  w.state.platformApp = "ca_platform";
  await w.pay();
  assert.equal((await w.dispute("created")).status, 200);
  assert.equal(w.sale().disputeId, "dp_1");
});

test("a dispute without a payment intent is matched through its charge on the connected account", async () => {
  const w = await world();
  await w.pay();
  w.charges.set("ch_1", { id: "ch_1", payment_intent: "pi_1" });
  await w.dispute("created", { payment_intent: null });
  assert.equal(w.sale().disputeId, "dp_1");

  const expanded = await world();
  await expanded.pay();
  await expanded.dispute("created", { payment_intent: null, charge: { id: "ch_1", payment_intent: { id: "pi_1" } } });
  assert.equal(expanded.sale().disputeId, "dp_1");
});

test("dispute alerts are on by default but respect a seller who turned them off", async () => {
  const notify = await loadModule("src/lib/notify.js", {
    "@/lib/prisma": { prisma: { guild: { findUnique: async ({ where }) => ({
      notifyOnSale: true,
      webhookUrl: "https://discord.com/api/webhooks/1/x",
      notifications: where.id === "off" ? { disputes: false } : where.id === "legacy" ? { paymentSuccess: true } : null,
    }) } } },
  }, { AbortSignal, fetch: async (url) => { sent.push(url); return new Response("{}"); } });
  const sent = [];
  await notify.notifyGuild("default", "disputes", { title: "t", description: "d" });
  await notify.notifyGuild("legacy", "disputes", { title: "t", description: "d" });
  await notify.notifyGuild("off", "disputes", { title: "t", description: "d" });
  assert.equal(sent.length, 2);
});

test("a delivered code is hidden from /purchases while its payment is disputed", async () => {
  const w = await world({ product: { grantRoleId: null, useCodes: true } });
  w.codePool.push("KEY-789");
  await w.pay();
  await w.deliver(w.sale().id);
  assert.equal((await w.listPurchases()).purchases[0].code, "KEY-789");
  await w.dispute("created");
  const [open] = (await w.listPurchases()).purchases;
  assert.equal(open.disputed, true);
  assert.equal(open.delivered, true);
  assert.equal(open.code, null);
  await w.dispute("closed", { status: "won" });
  assert.equal((await w.listPurchases()).purchases[0].code, "KEY-789");
});

test("completion refuses a sale whose dispute opened after the poll, and releases it once the seller wins", async () => {
  const w = await world({ product: { grantRoleId: null, useCodes: true } });
  w.codePool.push("KEY-RACE");
  await w.pay();
  const saleId = w.sale().id;
  const [listed] = (await w.poll()).deliveries;
  assert.equal(listed.delivery_code, "KEY-RACE");

  await w.dispute("created");
  const refused = await w.deliver(saleId);
  assert.equal(refused.error, true);
  assert.equal(refused.held, true);
  assert.equal(refused.reason, "disputed");
  assert.equal(w.sale().delivered, false);
  assert.equal(w.sale().deliveredAt, null);

  await w.dispute("closed", { status: "won" });
  assert.deepEqual((await w.poll()).deliveries.map((d) => d.sale_id), [saleId]);
  const done = await w.deliver(saleId);
  assert.equal(done.error, false);
  assert.equal(done.held, undefined);
  assert.equal(done.refunded, undefined);
  assert.equal(w.sale().delivered, true);
});

test("completion takes the sale lock and rechecks the dispute after it, so a dispute that commits first holds the sale", async () => {
  const w = await world();
  await w.pay();
  const saleId = w.sale().id;
  const locks = [];
  w.db.prisma.$executeRaw = async (_strings, ...values) => {
    locks.push(values[0]);
    if (values[0] === `sale:${saleId}`) Object.assign(w.sale(), { disputeId: "dp_race", disputedAt: new Date() });
    return 0;
  };
  const refused = await w.deliver(saleId, { role_already_held: false });
  assert.ok(locks.includes(`sale:${saleId}`));
  assert.equal(refused.held, true);
  assert.equal(refused.reason, "disputed");
  assert.equal(w.sale().delivered, false);
});

test("an open dispute on an already delivered sale answers held, so the bot sends nothing again", async () => {
  const w = await world({ product: { grantRoleId: null, useCodes: true } });
  w.codePool.push("KEY-AGAIN");
  await w.pay();
  const saleId = w.sale().id;
  await w.deliver(saleId);
  await w.dispute("created");
  const retry = await w.deliver(saleId);
  assert.equal(retry.error, false);
  assert.equal(retry.held, true);
  assert.equal(retry.reason, "disputed");
  assert.equal(w.sale().delivered, true);
});

test("a refund during an open dispute is answered as refunded without marking the sale delivered", async () => {
  const w = await world();
  await w.pay();
  const saleId = w.sale().id;
  await w.dispute("created");
  await w.refund();
  const late = await w.deliver(saleId);
  assert.equal(late.refunded, true);
  assert.equal(w.sale().delivered, false);
  assert.deepEqual((await w.poll()).revocations.map((r) => [r.sale_id, r.delivered]), [[saleId, false]]);
});

test("a lost dispute on an undelivered sale is listed for removal unless quickpay knows it never granted the role", async () => {
  const w = await world({ product: { roleDurationDays: 30 } });
  await w.pay();
  const saleId = w.sale().id;
  await w.deliver(saleId);
  Object.assign(w.sale(), { delivered: false });
  await w.dispute("created");
  await w.dispute("closed", { status: "lost" });
  const [listed] = (await w.poll()).revocations;
  assert.deepEqual([listed.sale_id, listed.delivered, listed.dispute_lost, listed.role_granted], [saleId, false, true, true]);

  const revocations = await loadModule("src/app/api/bot/revocations/complete/route.js", {
    "@/lib/prisma": { prisma: w.db.prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
  });
  const ack = await revocations.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId }) }));
  assert.equal(ack.status, 200);
  assert.ok(w.sale().roleRemovedAt instanceof Date);
  assert.deepEqual((await w.poll()).revocations, []);

  const known = await world();
  await known.pay();
  Object.assign(known.sale(), { roleGranted: false });
  await known.dispute("closed", { status: "lost" });
  assert.deepEqual((await known.poll()).revocations, []);
  assert.ok(known.sale().roleRemovedAt instanceof Date);
});
