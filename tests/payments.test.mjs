import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

async function harness() {
  const sales = new Map();
  const webhooks = [];
  const notifications = [];
  const changes = [];
  const intents = [];
  const subscriptions = new Map();
  let event;
  let signatureValid = true;
  const user = { id: "user_1", stripeSubscriptionId: null };
  const website = {
    id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/webhook",
    webhookSecret: "test", owner: { stripeAccountId: "acct_1" },
  };
  const prisma = {
    sale: {
      findUnique: async ({ where }) => sales.get(where.paymentIntentId) ?? null,
      create: async ({ data }) => {
        if (sales.has(data.paymentIntentId)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
        const sale = { ...data, id: "sale_1", createdAt: new Date(), refundedAt: null,
          seller: { stripeAccountId: "acct_1" }, website: data.websiteId ? website : null };
        sales.set(data.paymentIntentId, sale);
        return sale;
      },
      updateMany: async ({ where, data }) => {
        const sale = [...sales.values()].find((s) => s.id === where.id && s.refundedAt === where.refundedAt);
        if (!sale) return { count: 0 };
        Object.assign(sale, data);
        return { count: 1 };
      },
    },
    website: { findUnique: async () => website },
    guild: {
      findUnique: async () => ({ id: "guild_1", ownerId: "seller_1", owner: { stripeAccountId: "acct_1" } }),
      findFirst: async ({ where }) => where.owner.stripeAccountId === "acct_1" ? { id: "guild_1" } : null,
    },
    guildProduct: { findFirst: async () => ({ grantRoleId: "role_1", deliveryMessage: "Thanks" }) },
    user: {
      findFirst: async () => ({ ...user }),
      updateMany: async ({ where, data }) => {
        if (where.stripeSubscriptionId !== user.stripeSubscriptionId) return { count: 0 };
        changes.push({ where, data });
        Object.assign(user, data);
        return { count: 1 };
      },
    },
  };
  const stripe = {
    paymentIntents: { retrieve: async (...args) => { intents.push(args); return { application_fee_amount: 50 }; } },
    subscriptions: { retrieve: async (id) => {
      if (!subscriptions.has(id)) throw new Error(`Unknown subscription ${id}`);
      return subscriptions.get(id);
    } },
  };
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe, isStripeConfigured: () => true, isWebhookConfigured: () => true,
      constructWebhookEvent: () => { if (!signatureValid) throw new Error("Invalid signature"); return event; },
    },
    "@/lib/notify": { notifyGuild: async (...args) => notifications.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => { webhooks.push(args); return { ok: true }; } },
    "@/lib/pay-link": { markCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
  });
  return {
    sales, webhooks, notifications, changes, intents, subscriptions, user, prisma,
    rejectSignature: () => { signatureValid = false; },
    send: async (next) => {
      event = next;
      return route.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
    },
  };
}

function checkout(type = "checkout.session.completed", overrides = {}, account = "acct_1") {
  return { type, account, data: { object: {
    id: "cs_1", mode: "payment", payment_status: "paid", payment_intent: "pi_1",
    amount_total: 1000, currency: "usd", metadata: { website_id: "web_1" }, ...overrides,
  } } };
}

test("unpaid checkout does not record or fulfill a purchase", async () => {
  const h = await harness();
  assert.equal((await h.send(checkout(undefined, { payment_status: "unpaid" }))).status, 200);
  assert.equal(h.sales.size, 0);
  assert.equal(h.webhooks.length, 0);
});

test("delayed success records a sale exactly once and reads the connected account fee", async () => {
  const h = await harness();
  await h.send(checkout(undefined, { payment_status: "unpaid" }));
  const paid = checkout("checkout.session.async_payment_succeeded");
  assert.equal((await h.send(paid)).status, 200);
  await h.send(paid);
  await h.send(checkout());
  assert.equal(h.sales.size, 1);
  assert.equal(h.webhooks.length, 1);
  assert.equal(h.sales.get("pi_1").applicationFeeAmount, 50);
  assert.equal(h.intents[0][1].stripeAccount, "acct_1");
});

test("simultaneous success events cannot duplicate a sale or notification", async () => {
  const h = await harness();
  const results = await Promise.all([h.send(checkout()), h.send(checkout())]);
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(h.sales.size, 1);
  assert.equal(h.webhooks.length, 1);
});

test("website purchases reject missing or mismatched connected accounts", async () => {
  const h = await harness();
  await h.send(checkout(undefined, {}, null));
  await h.send(checkout(undefined, {}, "acct_other"));
  assert.equal(h.sales.size, 0);
});

test("guild delivery is queued only after delayed payment succeeds", async () => {
  const h = await harness();
  const metadata = { guild_id: "guild_1", product_id: "product_1", discord_user_id: "buyer_1" };
  await h.send(checkout(undefined, { metadata, payment_status: "unpaid" }));
  assert.equal(h.sales.size, 0);
  await h.send(checkout("checkout.session.async_payment_succeeded", { metadata }));
  assert.equal(h.sales.get("pi_1").delivered, false);
  assert.equal(h.sales.get("pi_1").grantRoleId, "role_1");
  assert.equal(h.notifications.length, 1);
});

test("connected account subscription events cannot change platform membership", async () => {
  const h = await harness();
  await h.send(checkout(undefined, { mode: "subscription", subscription: "sub_foreign", metadata: { userId: "user_1", plan: "pro" } }));
  for (const type of ["customer.subscription.updated", "customer.subscription.deleted"]) {
    await h.send({ type, account: "acct_other", data: { object: { id: "sub_foreign", status: "active", metadata: { userId: "user_1" } } } });
  }
  assert.equal(h.changes.length, 0);
});

test("platform delayed subscription success activates Pro, but unpaid completion does not", async () => {
  const h = await harness();
  h.subscriptions.set("sub_1", { id: "sub_1", status: "active", customer: "cus_1", metadata: { userId: "user_1" } });
  const session = { mode: "subscription", subscription: "sub_1", metadata: { userId: "user_1", plan: "pro" } };
  await h.send(checkout(undefined, { ...session, payment_status: "unpaid" }, null));
  assert.equal(h.changes.length, 0);
  await h.send(checkout("checkout.session.async_payment_succeeded", session, null));
  assert.equal(h.user.accountType, "PRO");
  assert.equal(h.user.stripeSubscriptionId, "sub_1");
});

test("stale subscription updates use current Stripe state and preserve recovery linkage", async () => {
  const h = await harness();
  h.user.stripeSubscriptionId = "sub_1";
  h.subscriptions.set("sub_1", { id: "sub_1", status: "past_due", metadata: { userId: "user_1" } });
  await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active" } } });
  assert.equal(h.user.accountType, "BASIC");
  assert.equal(h.user.stripeSubscriptionId, "sub_1");
  h.subscriptions.get("sub_1").status = "active";
  await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "past_due" } } });
  assert.equal(h.user.accountType, "PRO");
});

test("cancellation of an old subscription cannot revoke a replacement", async () => {
  const h = await harness();
  h.user.stripeSubscriptionId = "sub_new";
  h.user.accountType = "PRO";
  await h.send({ type: "customer.subscription.deleted", data: { object: { id: "sub_old", status: "canceled", metadata: { userId: "user_1" } } } });
  assert.equal(h.user.accountType, "PRO");
  assert.equal(h.changes.length, 0);
});

test("a new paid checkout can replace a canceled subscription", async () => {
  const h = await harness();
  h.user.stripeSubscriptionId = "sub_old";
  h.subscriptions.set("sub_old", { id: "sub_old", status: "canceled" });
  h.subscriptions.set("sub_new", { id: "sub_new", status: "active" });
  await h.send(checkout(undefined, { mode: "subscription", subscription: "sub_new", metadata: { userId: "user_1", plan: "pro" } }, null));
  assert.equal(h.user.stripeSubscriptionId, "sub_new");
});

test("full refunds notify once; partial and wrong-account refunds do not mark a sale refunded", async () => {
  const h = await harness();
  await h.send(checkout());
  const refund = { type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: false } } };
  await h.send(refund);
  assert.equal(h.sales.get("pi_1").refundedAt, null);
  refund.data.object.refunded = true;
  await h.send({ ...refund, account: "acct_other" });
  assert.equal(h.sales.get("pi_1").refundedAt, null);
  await Promise.all([h.send(refund), h.send(refund)]);
  assert.ok(h.sales.get("pi_1").refundedAt);
  assert.equal(h.webhooks.filter((args) => args[2] === "payment.refunded").length, 1);
});

test("invalid signature is rejected before any database work", async () => {
  const h = await harness();
  h.rejectSignature();
  assert.equal((await h.send(checkout())).status, 400);
  assert.equal(h.sales.size, 0);
});

test("database failures request a Stripe retry", async () => {
  const h = await harness();
  h.prisma.sale.create = async () => { throw new Error("Database temporarily unavailable"); };
  assert.equal((await h.send(checkout())).status, 500);
});

test("dashboard refund uses idempotency and leaves completion to the webhook", async () => {
  const refunds = [];
  const { POST } = await loadModule("src/app/api/sales/[id]/refund/route.js", {
    "@/lib/prisma": { prisma: {
      sale: { findFirst: async () => ({ id: "sale_1", amount: 10, paymentIntentId: "pi_1" }) },
      user: { findUnique: async () => ({ stripeAccountId: "acct_1" }) },
    } },
    "@/lib/session": { getSession: async () => ({ user: { id: "seller_1" } }) },
    "@/lib/api": { ok: (data) => Response.json(data), fail: (message, status = 400) => Response.json({ message }, { status }) },
    "@/lib/stripe": { isStripeConfigured: () => true, getStripe: () => ({ refunds: { create: async (...args) => refunds.push(args) } }) },
  });
  const response = await POST(new Request("https://quickpay.example"), { params: Promise.resolve({ id: "sale_1" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).pending, true);
  assert.equal(refunds[0][1].idempotencyKey, "sale-refund-sale_1");
});
