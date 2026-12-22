import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const DAY = 24 * 60 * 60;
const BUYER = "123456789012345678";
const CODES = {
  OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
  CODE_PENDING: "Assigning a code to this order.",
  LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
};
const process = { env: {} };
const unix = () => Math.floor(Date.now() / 1000);
const plain = (value) => JSON.parse(JSON.stringify(value));
const pause = () => new Promise((resolve) => setTimeout(resolve, 3));

const SALE_DEFAULTS = {
  delivered: false,
  deliveredAt: null,
  refundedAt: null,
  deliveryAttempts: 0,
  deliveryError: null,
  deliveryCode: null,
  nextAttemptAt: null,
  roleGranted: true,
  roleExpiresAt: null,
  roleRemovedAt: null,
  roleDurationDays: null,
  disputeId: null,
  disputeClosedAt: null,
  disputeOutcome: null,
};

const META = {
  quickpay: "role_subscription",
  guild_id: "guild_1",
  product_id: "rsp_1",
  product_name: "VIP",
  role_id: "role_1",
  discord_user_id: BUYER,
  seller_id: "seller_1",
  pay_link_id: "pl_1",
  interval: "month",
};

function subscription(id, overrides = {}) {
  const start = unix() - 60;
  return {
    id,
    object: "subscription",
    status: "active",
    application: "ca_platform",
    application_fee_percent: 5,
    metadata: { ...META },
    customer: { id: "cus_1", email: "buyer@example.test" },
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    ended_at: null,
    items: { data: [{ current_period_start: start, current_period_end: start + 30 * DAY, price: { unit_amount: 999, currency: "eur", recurring: { interval: "month" } } }] },
    ...overrides,
  };
}

async function world({ graceDays = 3, seller = {} } = {}) {
  const db = memoryPrisma(
    {
      user: [{ id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, ...seller }],
      guild: [{ id: "guild_1", ownerId: "seller_1", locale: "en", roles: [{ id: "role_1", position: 1, managed: false, permissions: "0" }], botRolePosition: 10 }],
      roleSubscriptionProduct: [{ id: "rsp_1", guildId: "guild_1", name: "VIP", grantRoleId: "role_1", graceDays, monthlyPrice: 9.99, yearlyPrice: 99, currency: "EUR", active: true }],
      roleSubscription: [],
      sale: [],
      saleDispute: [],
      payLink: [{ id: "pl_1", sessionId: "cs_1", guildId: "guild_1", sellerId: "seller_1", productId: "rsp_1", discordUserId: BUYER, status: "PENDING", discountCodeId: null, discountReleased: false, expiresAt: new Date(Date.now() + 60 * 60 * 1000) }],
    },
    {
      sale: { seller: ["user", "sellerId"], website: ["website", "websiteId"], roleSubscription: ["roleSubscription", "roleSubscriptionId"] },
    },
    { sale: SALE_DEFAULTS, roleSubscription: { stripeCustomerId: null, customerEmail: null } }
  );
  const prisma = db.prisma;
  const notifications = [];
  const calls = [];
  const state = { subs: new Map(), invoices: new Map(), refunded: new Set(), sessions: new Map() };

  const stripe = {
    subscriptions: {
      retrieve: async (id, params, options) => {
        assert.equal(options?.stripeAccount, "acct_1");
        const sub = state.subs.get(id);
        if (!sub) throw Object.assign(new Error("No such subscription"), { code: "resource_missing" });
        return structuredClone(sub);
      },
      update: async (id, params, options) => {
        calls.push(["subscriptions.update", id, params, options.stripeAccount]);
        Object.assign(state.subs.get(id), params);
        return state.subs.get(id);
      },
      cancel: async (id, params, options) => {
        calls.push(["subscriptions.cancel", id, params, options.stripeAccount, options.idempotencyKey]);
        Object.assign(state.subs.get(id), { status: "canceled", canceled_at: unix(), ended_at: unix() });
        return structuredClone(state.subs.get(id));
      },
    },
    invoices: {
      retrieve: async (id) => structuredClone(state.invoices.get(id)),
      update: async (id, params, options) => {
        calls.push(["invoices.update", id, params, options.stripeAccount]);
        return { id, ...params };
      },
      list: async (params, options) => {
        assert.equal(options?.stripeAccount, "acct_1");
        const data = [...state.invoices.values()].filter(
          (invoice) => invoice.parent?.subscription_details?.subscription === params.subscription && (!params.status || invoice.status === params.status)
        );
        return { data: structuredClone(data).reverse() };
      },
    },
    invoicePayments: {
      list: async (params) => {
        if (params.invoice) {
          const invoice = state.invoices.get(params.invoice);
          return { data: invoice?.pi ? [{ payment: { type: "payment_intent", payment_intent: invoice.pi } }] : [] };
        }
        const invoice = [...state.invoices.values()].find((candidate) => candidate.pi === params.payment.payment_intent);
        return { data: invoice ? [{ invoice: structuredClone(invoice) }] : [] };
      },
    },
    paymentIntents: {
      retrieve: async (id) => ({
        id,
        application: "ca_platform",
        application_fee_amount: 50,
        latest_charge: { id: `ch_${id}`, refunded: state.refunded.has(id), disputed: false },
      }),
    },
    checkout: {
      sessions: {
        list: async () => ({ data: [] }),
        retrieve: async (id, params, options) => {
          calls.push(["checkout.sessions.retrieve", id, options?.stripeAccount]);
          const session = state.sessions.get(id);
          if (!session) throw Object.assign(new Error("No such checkout session"), { code: "resource_missing" });
          return structuredClone(session);
        },
      },
    },
    disputes: { list: async () => ({ data: [] }) },
    creditNotes: { list: async () => ({ data: [] }) },
    refunds: { list: async () => ({ data: [] }) },
  };

  const stripeModule = {
    getStripe: () => stripe,
    isStripeConfigured: () => true,
    isWebhookConfigured: () => true,
    platformApplicationId: () => "ca_platform",
    constructWebhookEvent: (payload) => JSON.parse(payload),
    getBaseUrl: () => "https://quickpay.example",
  };
  const fees = await loadModule("src/lib/fees.js", {}, { process });
  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": CODES });
  const notify = { notifyGuild: async (...args) => notifications.push(args) };
  const payLink = await loadModule("src/lib/pay-link.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": stripeModule,
    "@/lib/product-codes": { releaseCode: async () => {} },
    "node:crypto": await import("node:crypto"),
  }, { process });
  const sync = await loadModule(
    "src/lib/role-subscription-sync.js",
    { "@/lib/prisma": { prisma }, "@/lib/stripe": stripeModule, "@/lib/fees": fees, "@/lib/notify": notify, "@/lib/deliveries": deliveries, "@/lib/pay-link": payLink },
    { process }
  );
  const webhook = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": stripeModule,
    "@/lib/notify": notify,
    "@/lib/deliver-webhook": { deliverWebhook: async () => ({ ok: true }) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/product-codes": { ...CODES, claimCodeForSale: async () => null },
    "@/lib/deliveries": deliveries,
    "@/lib/role-subscription-sync": sync,
  }, { process });
  const queue = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/jobs": { kickJobs: () => false },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
    "@/lib/notices": { dueNotices: async () => [] },
  });
  const complete = await loadModule("src/app/api/bot/deliveries/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/deliveries": deliveries,
  });
  const revoked = await loadModule("src/app/api/bot/revocations/complete/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
  });

  const send = (type, object) =>
    webhook.POST(new Request("https://quickpay.example/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ id: `evt_${Math.random()}`, type, created: unix(), account: "acct_1", data: { object } }),
    }));
  send.raw = (event) =>
    webhook.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: JSON.stringify(event) }));
  const invoice = (n, overrides = {}) => {
    const value = {
      id: `in_${n}`,
      object: "invoice",
      status: "paid",
      amount_paid: 999,
      amount_due: 999,
      total: 999,
      currency: "eur",
      customer_email: "buyer@example.test",
      application_fee_amount: 50,
      billing_reason: n === 1 ? "subscription_create" : "subscription_cycle",
      parent: { subscription_details: { subscription: "sub_1" } },
      pi: `pi_${n}`,
      ...overrides,
    };
    state.invoices.set(value.id, value);
    return value;
  };
  const subscribe = async () => {
    state.subs.set("sub_1", subscription("sub_1"));
    invoice(1);
    return send("checkout.session.completed", {
      id: "cs_1",
      object: "checkout.session",
      mode: "subscription",
      payment_status: "paid",
      subscription: "sub_1",
      invoice: "in_1",
      metadata: { ...META },
    });
  };
  const renew = async (n) => {
    await pause();
    const sub = state.subs.get("sub_1");
    const end = sub.items.data[0].current_period_end;
    sub.items.data[0].current_period_start = end;
    sub.items.data[0].current_period_end = end + 30 * DAY;
    const paid = invoice(n);
    return send("invoice.paid", structuredClone(paid));
  };
  const poll = async () => (await queue.GET(new Request("https://quickpay.example"))).json();
  const deliver = async (saleId) =>
    (await complete.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId }) }))).json();
  const removed = (saleId) => revoked.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: saleId }) }));
  const sale = (n) => db.tables.sale.find((row) => row.invoiceId === `in_${n}`);
  const row = () => db.tables.roleSubscription[0];
  const update = (patch) => {
    Object.assign(state.subs.get("sub_1"), patch);
    return send("customer.subscription.updated", { id: "sub_1", object: "subscription", metadata: { ...META } });
  };

  return { db, state, calls, notifications, stripe, send, invoice, subscribe, renew, poll, deliver, removed, sale, row, update, sync };
}

test("the first paid invoice records the subscription and a sale the bot delivers, once", async () => {
  const w = await world();
  assert.equal((await w.subscribe()).status, 200);
  assert.equal((await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_1")))).status, 200);

  assert.equal(w.db.tables.roleSubscription.length, 1);
  assert.equal(w.db.tables.sale.length, 1);
  const row = w.row();
  assert.equal(row.status, "active");
  assert.equal(row.stripeCustomerId, "cus_1");
  assert.equal(row.customerEmail, "buyer@example.test");
  assert.equal(row.interval, "month");
  assert.equal(row.amount, 9.99);
  assert.equal(row.currency, "EUR");

  const first = w.sale(1);
  assert.equal(first.paymentIntentId, "pi_1");
  assert.equal(first.grantRoleId, "role_1");
  assert.equal(first.roleSubscriptionId, row.id);
  assert.equal(first.applicationFeeAmount, 50);
  assert.equal(first.payLinkId, "pl_1");
  const periodEnd = w.state.subs.get("sub_1").items.data[0].current_period_end * 1000;
  assert.equal(first.roleExpiresAt.getTime(), periodEnd + 3 * DAY * 1000);
  assert.deepEqual(w.notifications.map(([, kind, body]) => [kind, body.title]), [["paymentSuccess", "New subscriber"]]);

  const { deliveries } = await w.poll();
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].grant_role_id, "role_1");
  assert.equal(deliveries[0].silent, false);
  assert.equal(deliveries[0].subscription.id, row.id);
  assert.equal(deliveries[0].subscription.interval, "month");
  assert.equal((await w.deliver(first.id)).error, false);
  assert.equal(w.sale(1).delivered, true);
});

test("a subscription paid after the seller deleted their account is canceled and never recorded or delivered", async () => {
  const w = await world({ seller: { deletedAt: new Date() } });
  assert.equal((await w.subscribe()).status, 200);
  assert.equal((await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_1")))).status, 200);

  assert.equal(w.state.subs.get("sub_1").status, "canceled", "Stripe stops billing the buyer");
  const cancels = w.calls.filter(([name]) => name === "subscriptions.cancel");
  assert.equal(cancels.length, 1, "canceled once, even with two events");
  assert.equal(cancels[0][3], "acct_1");
  assert.equal(cancels[0][4], "role-subscription-deleted-seller:sub_1");
  assert.equal(w.db.tables.roleSubscription.length, 0);
  assert.equal(w.db.tables.sale.length, 0);
  assert.deepEqual(w.notifications, []);
  assert.equal((await w.poll()).deliveries.length, 0);
});

test("a subscription recorded just before the seller's deletion is canceled at its next event and its role ends", async () => {
  const w = await world();
  await w.subscribe();
  assert.equal(w.row().status, "active");
  w.db.tables.user[0].deletedAt = new Date();

  assert.equal((await w.renew(2)).status, 200);
  assert.equal(w.state.subs.get("sub_1").status, "canceled");
  assert.equal(w.row().status, "canceled");
  assert.equal(w.sale(2), undefined, "the renewal is not sold for the deleted account");
});

test("a subscription whose metadata the seller changed to another server, product or buyer is never recorded", async () => {
  for (const change of [{ guild_id: "guild_2" }, { product_id: "rsp_other" }, { discord_user_id: "999999999999999999" }, { pay_link_id: "pl_missing" }, { pay_link_id: "" }]) {
    const w = await world();
    w.db.tables.guild.push({ id: "guild_2", ownerId: "seller_2", locale: "en", roles: [], botRolePosition: 10 });
    w.db.tables.roleSubscriptionProduct.push({ id: "rsp_other", guildId: "guild_2", name: "Staff", grantRoleId: "role_9", graceDays: 3, monthlyPrice: 1, yearlyPrice: 10, currency: "EUR", active: true });
    w.state.subs.set("sub_1", subscription("sub_1", { metadata: { ...META, ...change } }));
    w.invoice(1);
    await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_1")));
    assert.equal(w.db.tables.roleSubscription.length, 0, JSON.stringify(change));
    assert.equal(w.db.tables.sale.length, 0, JSON.stringify(change));
  }
});

test("a renewal is delivered without a DM and the earlier invoice never outlasts it", async () => {
  const w = await world();
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  await w.renew(2);

  const { deliveries } = await w.poll();
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].sale_id, w.sale(2).id);
  assert.equal(deliveries[0].silent, true);
  await w.deliver(w.sale(2).id);
  assert.ok(w.sale(1).roleExpiresAt <= w.sale(2).roleExpiresAt);
  assert.equal(w.notifications.at(-1)[2].title, "Subscription renewed");
});

test("a failed renewal keeps the role for the grace period, then the bot removes it", async () => {
  const w = await world({ graceDays: 3 });
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  const items = w.state.subs.get("sub_1").items.data[0];
  items.current_period_start = unix() - 2 * DAY;
  await w.update({ status: "past_due" });
  assert.equal(w.row().status, "past_due");
  const end = w.sale(1).roleExpiresAt.getTime();
  assert.ok(Math.abs(end - (items.current_period_start + 3 * DAY) * 1000) < 1000);
  assert.equal((await w.poll()).revocations.length, 0);

  items.current_period_start = unix() - 4 * DAY;
  await w.update({ status: "past_due" });
  const { revocations } = await w.poll();
  assert.equal(revocations.length, 1);
  assert.equal(revocations[0].role_id, "role_1");
  assert.equal(revocations[0].subscription, "payment_failed");
  assert.equal(revocations[0].refunded, false);
});

test("a late payment after the role was removed delivers it again with a DM", async () => {
  const w = await world({ graceDays: 0 });
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  await w.update({ status: "past_due" });
  const [revocation] = (await w.poll()).revocations;
  await w.removed(revocation.sale_id);
  assert.ok(w.sale(1).roleRemovedAt);

  w.state.subs.get("sub_1").status = "active";
  await w.renew(2);
  const { deliveries } = await w.poll();
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].silent, false);
  assert.ok(w.sale(2).roleExpiresAt > new Date());
});

test("canceling at period end keeps the role to the period end, and the end of the subscription removes it", async () => {
  const w = await world();
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  await w.update({ cancel_at_period_end: true });
  const periodEnd = w.state.subs.get("sub_1").items.data[0].current_period_end * 1000;
  assert.equal(w.sale(1).roleExpiresAt.getTime(), periodEnd);
  assert.equal(w.row().cancelAtPeriodEnd, true);

  Object.assign(w.state.subs.get("sub_1"), { status: "canceled", ended_at: unix() });
  await w.send("customer.subscription.deleted", { id: "sub_1", object: "subscription", metadata: { ...META } });
  assert.equal(w.row().status, "canceled");
  assert.ok(w.row().endedAt);
  const { revocations } = await w.poll();
  assert.equal(revocations.length, 1);
  assert.equal(revocations[0].subscription, "ended");
});

test("an unpaid subscription loses the role at once", async () => {
  const w = await world({ graceDays: 14 });
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  await w.update({ status: "unpaid" });
  assert.ok(w.sale(1).roleExpiresAt <= new Date());
  assert.equal((await w.poll()).revocations[0].subscription, "payment_failed");
});

test("refunding the current invoice ends the role like a one-time purchase, and later updates do not bring it back", async () => {
  const w = await world();
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  await w.renew(2);
  await w.deliver(w.sale(2).id);

  w.state.refunded.add("pi_2");
  const response = await w.send("charge.refunded", { object: "charge", payment_intent: "pi_2", refunded: true });
  assert.equal(response.status, 200);
  assert.ok(w.sale(2).refundedAt);
  assert.ok(w.sale(2).roleExpiresAt <= new Date());

  await w.update({ status: "active" });
  assert.ok(w.sale(2).roleExpiresAt <= new Date());
  assert.ok(w.sale(1).roleExpiresAt <= new Date());
  const { revocations } = await w.poll();
  assert.ok(revocations.some((r) => r.sale_id === w.sale(2).id && r.refunded === true));
});

test("a refund that arrives before its invoice is recorded asks Stripe to retry", async () => {
  const w = await world();
  await w.subscribe();
  w.invoice(7);
  const response = await w.send("charge.refunded", { object: "charge", payment_intent: "pi_7", refunded: true });
  assert.equal(response.status, 500);
});

test("an invoice already refunded when it is recorded is never delivered", async () => {
  const w = await world();
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  w.state.refunded.add("pi_2");
  await w.renew(2);
  assert.ok(w.sale(2).refundedAt);
  assert.equal((await w.poll()).deliveries.length, 0);
});

test("subscriptions the seller runs outside quickpay are ignored", async () => {
  const w = await world();
  w.state.subs.set("sub_9", subscription("sub_9", { metadata: { plan: "gold" } }));
  w.invoice(9, { parent: { subscription_details: { subscription: "sub_9" } } });
  assert.equal((await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_9")))).status, 200);
  await w.send("customer.subscription.updated", { id: "sub_9", object: "subscription", metadata: {} });
  w.state.subs.set("sub_8", subscription("sub_8", { application: "ca_someone_else" }));
  await w.send("customer.subscription.updated", { id: "sub_8", object: "subscription", metadata: { ...META } });
  assert.equal(w.db.tables.roleSubscription.length, 0);
  assert.equal(w.db.tables.sale.length, 0);
});

test("a subscription paid to an account that is not the seller's is not recorded", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1", { metadata: { ...META, seller_id: "someone_else" } }));
  w.invoice(1);
  await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_1")));
  assert.equal(w.db.tables.roleSubscription.length, 0);
  assert.equal(w.db.tables.sale.length, 0);
});

test("each renewal pays the platform fee of the seller's current plan", async () => {
  const w = await world({ seller: { accountType: "BASIC", feePercentOverride: 1.5 } });
  await w.subscribe();
  await w.send("invoice.created", { id: "in_3", object: "invoice", status: "draft", amount_due: 2000, application_fee_amount: 100, parent: { subscription_details: { subscription: "sub_1" } } });
  assert.deepEqual(plain(w.calls), [
    ["subscriptions.update", "sub_1", { application_fee_percent: 1.5 }, "acct_1"],
    ["invoices.update", "in_3", { application_fee_amount: 30 }, "acct_1"],
  ]);

  w.calls.length = 0;
  await w.send("invoice.created", { id: "in_4", object: "invoice", status: "open", amount_due: 2000, application_fee_amount: 100, parent: { subscription_details: { subscription: "sub_1" } } });
  await w.send("invoice.created", { id: "in_5", object: "invoice", status: "draft", amount_due: 2000, application_fee_amount: 30, parent: { subscription_details: { subscription: "sub_1" } } });
  assert.deepEqual(plain(w.calls), []);
});

test("a granted Network plan stops the platform fee on the next renewal", async () => {
  const w = await world({ seller: { accountType: "BASIC", grantedPlan: "NETWORK", grantedPlanUntil: null } });
  await w.subscribe();
  await w.send("invoice.created", { id: "in_3", object: "invoice", status: "draft", amount_due: 2000, application_fee_amount: 100, parent: { subscription_details: { subscription: "sub_1" } } });
  assert.deepEqual(plain(w.calls), [
    ["subscriptions.update", "sub_1", { application_fee_percent: 0 }, "acct_1"],
    ["invoices.update", "in_3", { application_fee_amount: 0 }, "acct_1"],
  ]);
});

test("subscription events wait for STRIPE_CONNECT_APPLICATION_ID instead of being dropped", async () => {
  const sync = { handleRoleSubscriptionEvent: async () => assert.fail("must not run"), awaitedRoleSubscriptionPayment: async () => false };
  const webhook = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => true, isWebhookConfigured: () => true, platformApplicationId: () => null, constructWebhookEvent: (payload) => JSON.parse(payload) },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/deliver-webhook": { deliverWebhook: async () => ({}) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/product-codes": { ...CODES, claimCodeForSale: async () => null },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/role-subscription-sync": sync,
  }, { process });
  const response = await webhook.POST(new Request("https://quickpay.example", {
    method: "POST",
    body: JSON.stringify({ type: "invoice.paid", account: "acct_1", data: { object: { id: "in_1" } } }),
  }));
  assert.equal(response.status, 500);
});

test("the role end follows the subscription status, grace period and scheduled cancellation", async () => {
  const pure = await loadModule("src/lib/role-subscriptions.js", {});
  const now = new Date("2026-12-13T12:00:00Z");
  const at = (iso) => Math.floor(Date.parse(iso) / 1000);
  const sub = (status, extra = {}) => ({
    status,
    items: { data: [{ current_period_start: at("2026-12-10T00:00:00Z"), current_period_end: at("2027-01-10T00:00:00Z") }] },
    ...extra,
  });
  assert.equal(pure.roleEndFor(sub("active"), { now }).toISOString(), "2027-01-13T00:00:00.000Z");
  assert.equal(pure.roleEndFor(sub("trialing"), { now }).toISOString(), "2027-01-13T00:00:00.000Z");
  assert.equal(pure.roleEndFor(sub("active", { cancel_at_period_end: true }), { now }).toISOString(), "2027-01-10T00:00:00.000Z");
  assert.equal(pure.roleEndFor(sub("active", { cancel_at: at("2026-12-20T00:00:00Z") }), { now }).toISOString(), "2026-12-20T00:00:00.000Z");
  assert.equal(pure.roleEndFor(sub("past_due"), { graceDays: 7, now }).toISOString(), "2026-12-17T00:00:00.000Z");
  assert.equal(pure.roleEndFor(sub("past_due"), { graceDays: 1, now }).getTime(), now.getTime());
  for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) {
    assert.equal(pure.roleEndFor(sub(status), { graceDays: 30, now }).getTime(), now.getTime(), status);
  }
  assert.deepEqual(
    JSON.parse(JSON.stringify(pure.mrrByCurrency([
      { status: "active", interval: "month", amount: 10, currency: "EUR" },
      { status: "past_due", interval: "year", amount: 120, currency: "EUR" },
      { status: "canceled", interval: "month", amount: 10, currency: "EUR" },
      { status: "active", interval: "month", amount: 25, currency: "PLN" },
    ]))),
    [{ currency: "EUR", amount: 20, count: 2 }, { currency: "PLN", amount: 25, count: 1 }]
  );
  assert.equal(pure.revocationKind("past_due"), "payment_failed");
  assert.equal(pure.revocationKind("canceled"), "ended");
  assert.equal(pure.priceLookupKey({ id: "rsp_1", currency: "JPY", monthlyPrice: 500, yearlyPrice: 5000 }, "year"), "quickpay_rsp_1_year_jpy_5000");
});

test("subscription products need a safe role, valid prices and a grace period up to 30 days", async () => {
  const pure = await loadModule("src/lib/role-subscriptions.js", {});
  const guild = { id: "guild_1", roles: [{ id: "123456", position: 1, managed: false, permissions: "0" }, { id: "999999", position: 2, managed: false, permissions: "8" }], botRolePosition: 5 };
  const ok = pure.parseSubscriptionProductInput({ name: " VIP ", monthlyPrice: 9.99, yearlyPrice: "", currency: "eur", grantRoleId: "123456", graceDays: 7 }, guild);
  assert.deepEqual(JSON.parse(JSON.stringify(ok.data)), { name: "VIP", description: null, currency: "EUR", monthlyPrice: 9.99, yearlyPrice: null, grantRoleId: "123456", graceDays: 7, active: true });
  assert.match(pure.parseSubscriptionProductInput({ name: "VIP", monthlyPrice: 9.99, currency: "EUR", grantRoleId: "999999" }, guild).error, /Administrator/);
  assert.match(pure.parseSubscriptionProductInput({ name: "VIP", monthlyPrice: 9.99, currency: "EUR", grantRoleId: "" }, guild).error, /role/);
  assert.match(pure.parseSubscriptionProductInput({ name: "VIP", monthlyPrice: 1, currency: "EUR", grantRoleId: "123456" }, guild).error, /at least 2.00 EUR/);
  assert.match(pure.parseSubscriptionProductInput({ name: "VIP", monthlyPrice: 5, yearlyPrice: 1, currency: "EUR", grantRoleId: "123456" }, guild).error, /Yearly price/);
  assert.match(pure.parseSubscriptionProductInput({ name: "VIP", monthlyPrice: 5, currency: "EUR", grantRoleId: "123456", graceDays: 31 }, guild).error, /Grace period/);
  const partial = pure.parseSubscriptionProductInput({ currency: "JPY" }, guild, { partial: true, current: { monthlyPrice: 500, yearlyPrice: 5000.5 } });
  assert.match(partial.error, /Yearly price in JPY must be a whole number/);
});

async function checkoutWorld({ live = [], owner = {}, invoices = false } = {}) {
  const db = memoryPrisma({
    user: [{ id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: 2.5, deletedAt: null, deletionRequestedAt: null, ...owner }],
    guild: [{ id: "guild_1", ownerId: "seller_1", locale: "pl" }],
    roleSubscriptionProduct: [{ id: "rsp_1", guildId: "guild_1", name: "VIP", description: null, grantRoleId: "role_1", monthlyPrice: 9.99, yearlyPrice: 99, currency: "EUR", active: true }],
    roleSubscription: live,
    payLink: [],
  }, { roleSubscriptionProduct: { guild: ["guild", "guildId"] }, guild: { owner: ["user", "ownerId"] } });
  const sessions = [];
  const created = { products: [], prices: [] };
  const stripe = {
    accounts: { retrieve: async () => ({ metadata: invoices ? { quicksystems_buyer_invoices: "on" } : {} }) },
    products: {
      retrieve: async () => { throw Object.assign(new Error("missing"), { code: "resource_missing" }); },
      create: async (params) => (created.products.push(params), { id: params.id, ...params }),
    },
    prices: {
      list: async () => ({ data: [] }),
      create: async (params, options) => (created.prices.push([params, options.stripeAccount]), { id: "price_1" }),
    },
    checkout: {
      sessions: {
        create: async (params, options) => {
          sessions.push([params, options.stripeAccount]);
          return { id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1", expires_at: unix() + DAY };
        },
      },
    },
  };
  const fees = await loadModule("src/lib/fees.js", {}, { process });
  const checkout = await loadModule("src/lib/role-subscription-checkout.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/stripe": { getStripe: () => stripe, getBaseUrl: () => "https://quickpay.example" },
    "@/lib/fees": fees,
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/pay-link": {
      createPayLink: async ({ id }) => `https://quickpay.example/pay/${id}`,
      markCheckout: async () => true,
      newPayLinkId: () => "pl_new",
    },
    "@/lib/guilds": { guildSellerState: async (seller) => (seller?.stripeAccountId ? "ready" : "no_stripe") },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
  }, { process });
  const start = async (body) => {
    const response = await checkout.startRoleSubscriptionCheckout({ guildId: "guild_1", productId: "rsp_1", buyerId: BUYER, ...body });
    return { status: response.status, body: await response.json() };
  };
  return { db, sessions, created, start };
}

test("subscribing opens Stripe Checkout in subscription mode on the seller's account with the plan fee as a percent", async () => {
  const w = await checkoutWorld();
  const { status, body } = await w.start({ interval: "year" });
  assert.equal(status, 200);
  assert.equal(body.url, "https://quickpay.example/pay/pl_new");
  const [[params, account]] = w.sessions;
  assert.equal(account, "acct_1");
  assert.equal(params.mode, "subscription");
  assert.equal(params.locale, "pl");
  assert.deepEqual(plain(params.line_items), [{ price: "price_1", quantity: 1 }]);
  assert.equal(params.subscription_data.application_fee_percent, 2.5);
  assert.equal(params.subscription_data.metadata.quickpay, "role_subscription");
  assert.equal(params.subscription_data.metadata.discord_user_id, BUYER);
  assert.equal(params.subscription_data.metadata.role_id, "role_1");
  assert.equal(params.metadata.pay_link_id, "pl_new");
  assert.equal("payment_method_types" in params, false);
  assert.equal("tax_id_collection" in params, false);
  assert.deepEqual(plain(w.created.prices[0]), [{
    product: "quickpay_rsp_1",
    currency: "eur",
    unit_amount: 9900,
    recurring: { interval: "year" },
    lookup_key: "quickpay_rsp_1_year_eur_9900",
    transfer_lookup_key: true,
    metadata: { quickpay: "role_subscription", product_id: "rsp_1" },
  }, "acct_1"]);
});

test("buyer invoices collect billing details on the subscription checkout, and a returning buyer keeps their customer", async () => {
  const w = await checkoutWorld({
    invoices: true,
    live: [{ id: "rsub_old", productId: "rsp_other", stripeAccountId: "acct_1", discordUserId: BUYER, stripeCustomerId: "cus_9", status: "canceled", createdAt: new Date() }],
  });
  await w.start({});
  const [[params]] = w.sessions;
  assert.deepEqual(plain(params.tax_id_collection), { enabled: true });
  assert.equal(params.billing_address_collection, "required");
  assert.equal(params.customer, "cus_9");
  assert.deepEqual(plain(params.customer_update), { name: "auto", address: "auto" });
  assert.equal("invoice_creation" in params, false);
});

test("a member cannot subscribe twice, use a discount code, or skip the yearly price check", async () => {
  const w = await checkoutWorld({ live: [{ id: "rsub_1", productId: "rsp_1", discordUserId: BUYER, status: "active" }] });
  assert.deepEqual((await w.start({})).body.message, "You already have this subscription. Use /subscriptions to manage it.");
  assert.equal((await w.start({ code: "SAVE10" })).body.message, "Discount codes do not apply to subscriptions.");
  assert.equal((await w.start({ buyerId: null })).status, 422);
  const network = await checkoutWorld({ owner: { accountType: "NETWORK", feePercentOverride: null } });
  await network.start({});
  assert.equal("application_fee_percent" in network.sessions[0][0].subscription_data, false);
  assert.equal(w.sessions.length, 0);
});

async function portalWorld() {
  const sessions = [];
  const configurations = [];
  const stripe = {
    billingPortal: {
      configurations: {
        list: async () => ({ data: configurations }),
        create: async (params, options) => {
          const configuration = { id: `bpc_${configurations.length + 1}`, ...params, account: options.stripeAccount };
          configurations.push(configuration);
          return configuration;
        },
      },
      sessions: { create: async (params, options) => (sessions.push([params, options.stripeAccount]), { url: "https://billing.stripe.com/p/session/x" }) },
    },
  };
  const rows = [{ id: "rsub_1", guildId: "guild_1", discordUserId: BUYER, productName: "VIP", stripeAccountId: "acct_1", stripeCustomerId: "cus_1" }];
  const db = memoryPrisma({ roleSubscription: rows, guild: [{ id: "guild_1", locale: "de" }] });
  const manage = await loadModule("src/lib/role-subscription-manage.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/stripe": { getStripe: () => stripe },
    "@/lib/refunds": { refundPayment: async () => {}, refundAlreadyDone: () => false, refundFailureMessage: () => "", logRefundFailure: () => {} },
    "@/lib/role-subscription-sync": { syncRoleSubscription: async () => null },
  }, { process });
  const route = await loadModule("src/app/api/bot/subscriptions/portal/route.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/stripe": { isStripeConfigured: () => true },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/role-subscription-manage": manage,
  });
  const open = async (body) => {
    const response = await route.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  return { open, sessions, configurations };
}

test("only the member who subscribed gets a customer portal, opened on the seller's account", async () => {
  const w = await portalWorld();
  const stranger = await w.open({ subscription_id: "rsub_1", discord_user_id: "999999999999999999" });
  assert.equal(stranger.status, 404);
  assert.equal(w.sessions.length, 0);

  const mine = await w.open({ subscription_id: "rsub_1", discord_user_id: BUYER });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.url, "https://billing.stripe.com/p/session/x");
  const [[params, account]] = w.sessions;
  assert.equal(account, "acct_1");
  assert.equal(params.customer, "cus_1");
  assert.equal(params.locale, "de");
  assert.equal(params.return_url, "https://discord.com/channels/guild_1");
  assert.equal(params.configuration, "bpc_1");
  assert.equal(w.configurations[0].account, "acct_1");
  assert.equal(w.configurations[0].features.subscription_cancel.mode, "at_period_end");

  await w.open({ subscription_id: "rsub_1", discord_user_id: BUYER });
  assert.equal(w.configurations.length, 1);
});

test("only the account a subscription pays can cancel or refund it, and a refund returns the platform fee", async () => {
  const refunds = [];
  const canceled = [];
  const stripe = {
    subscriptions: {
      cancel: async (id, params, options) => canceled.push([id, options.stripeAccount]),
      update: async () => ({}),
      retrieve: async () => ({}),
    },
  };
  const db = memoryPrisma({
    user: [{ id: "seller_1", stripeAccountId: "acct_1" }, { id: "manager_1", stripeAccountId: "acct_2" }],
    roleSubscription: [{ id: "rsub_1", sellerId: "seller_1", stripeAccountId: "acct_1", stripeSubscriptionId: "sub_1", status: "active", productId: "rsp_1", guildId: "guild_1", discordUserId: BUYER, grantRoleId: "role_1" }],
    sale: [
      { id: "sale_1", roleSubscriptionId: "rsub_1", paymentIntentId: "pi_1", amount: 9.99, refundedAt: null, createdAt: new Date(Date.now() - 60_000) },
      { id: "sale_2", roleSubscriptionId: "rsub_1", paymentIntentId: "pi_2", amount: 9.99, refundedAt: null, createdAt: new Date() },
    ],
  });
  const manage = await loadModule("src/lib/role-subscription-manage.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/stripe": { getStripe: () => stripe },
    "@/lib/refunds": {
      refundPayment: async (client, args) => refunds.push(args),
      refundAlreadyDone: () => false,
      refundFailureMessage: () => "failed",
      logRefundFailure: () => {},
    },
    "@/lib/billing-documents": { creditRefunds: async () => [] },
    "@/lib/role-subscription-sync": { syncRoleSubscription: async () => null },
  }, { process });
  const routeFor = (userId) =>
    loadModule("src/app/api/role-subscriptions/[id]/route.js", {
      "@/lib/session": { getSession: async () => ({ user: { id: userId } }) },
      "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: userId } }) }),
      "@/lib/prisma": { prisma: db.prisma },
      "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
      "@/lib/stripe": { isStripeConfigured: () => true },
      "@/lib/role-subscription-sync": { ROW_SELECT: { id: true, sellerId: true, stripeAccountId: true, stripeSubscriptionId: true, status: true } },
      "@/lib/role-subscription-manage": manage,
    });
  const post = async (userId, action) => {
    const route = await routeFor(userId);
    const response = await route.POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ action }) }), { params: Promise.resolve({ id: "rsub_1" }) });
    return { status: response.status, body: await response.json() };
  };

  assert.equal((await post("manager_1", "refund_and_cancel")).status, 404);
  assert.equal(refunds.length + canceled.length, 0);
  assert.equal((await post("seller_1", "explode")).status, 400);

  const done = await post("seller_1", "refund_and_cancel");
  assert.equal(done.status, 200);
  assert.equal(done.body.refunded, true);
  assert.deepEqual(plain(refunds), [{ paymentIntentId: "pi_2", stripeAccount: "acct_1", idempotencyKey: "sale-refund-sale_2" }]);
  assert.deepEqual(plain(canceled), [["sub_1", "acct_1"]]);
});

// The checkout's pay link and Checkout Session, as they stand once the session closed (its link expired with it).
function closedCheckout(w, { status = "complete", session = {} } = {}) {
  w.db.tables.payLink[0].expiresAt = new Date(Date.now() - 2 * DAY * 1000);
  w.state.sessions.set("cs_1", {
    id: "cs_1",
    object: "checkout.session",
    mode: "subscription",
    status,
    subscription: status === "complete" ? "sub_1" : null,
    invoice: status === "complete" ? "in_1" : null,
    metadata: { ...META },
    ...session,
  });
}

const quietly = async (fn) => {
  const error = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
  }
};

test("a checkout whose link expired before the member paid is marked expired by the backstop, and never asked about again", async () => {
  const w = await world();
  closedCheckout(w, { status: "expired" });

  const first = await w.sync.reconcileRoleSubscriptionCheckouts();
  assert.deepEqual(plain(first), { checked: 1, recorded: 0, expired: 1, failed: 0 });
  assert.equal(w.db.tables.payLink[0].status, "EXPIRED");
  assert.equal(w.db.tables.roleSubscription.length, 0);
  assert.equal(w.db.tables.sale.length, 0);

  const again = await w.sync.reconcileRoleSubscriptionCheckouts();
  assert.deepEqual(plain(again), { checked: 0, recorded: 0, expired: 0, failed: 0 });
  assert.equal(w.calls.filter(([name]) => name === "checkout.sessions.retrieve").length, 1);
});

test("a checkout completed before its link expired, whose webhooks were all lost, is recorded and delivered once by the backstop", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  w.invoice(1);
  w.invoice(2, { created: unix() });
  closedCheckout(w);

  const result = await w.sync.reconcileRoleSubscriptionCheckouts();
  assert.deepEqual(plain(result), { checked: 1, recorded: 1, expired: 0, failed: 0 });
  assert.equal(w.db.tables.roleSubscription.length, 1);
  assert.equal(w.row().payLinkId, "pl_1");
  assert.deepEqual(w.db.tables.sale.map((sale) => sale.invoiceId).sort(), ["in_1", "in_2"], "every invoice paid while the webhooks were down");
  assert.equal(w.sale(1).payLinkId, "pl_1");
  assert.ok(w.calls.some(([name, id, account]) => name === "checkout.sessions.retrieve" && id === "cs_1" && account === "acct_1"));

  // The late webhooks and later runs change nothing.
  assert.deepEqual(plain(await w.sync.reconcileRoleSubscriptionCheckouts()), { checked: 0, recorded: 0, expired: 0, failed: 0 });
  assert.equal((await w.subscribe()).status, 200);
  assert.equal((await w.send("invoice.paid", structuredClone(w.state.invoices.get("in_2")))).status, 200);
  assert.equal(w.db.tables.roleSubscription.length, 1);
  assert.equal(w.db.tables.sale.length, 2);
  assert.equal((await w.poll()).deliveries.length, 2);
});

test("the backstop records nothing that is not quickpay's own subscription for that checkout", async () => {
  const cases = [
    ["a subscription another platform created", (w) => w.state.subs.set("sub_1", subscription("sub_1", { application: "ca_someone_else" }))],
    ["metadata the seller changed to another buyer", (w) => w.state.subs.set("sub_1", subscription("sub_1", { metadata: { ...META, discord_user_id: "999999999999999999" } }))],
    ["a session that names another pay link", (w) => w.state.sessions.get("cs_1").metadata.pay_link_id = "pl_other"],
    ["a session that is not a role subscription", (w) => w.state.sessions.get("cs_1").metadata = {}],
    ["a session still unpaid", (w) => Object.assign(w.state.sessions.get("cs_1"), { status: "open" })],
  ];
  for (const [label, change] of cases) {
    const w = await world();
    w.state.subs.set("sub_1", subscription("sub_1"));
    w.invoice(1);
    closedCheckout(w);
    change(w);
    const result = await quietly(() => w.sync.reconcileRoleSubscriptionCheckouts());
    assert.equal(result.recorded, 0, label);
    assert.equal(w.db.tables.roleSubscription.length, 0, label);
    assert.equal(w.db.tables.sale.length, 0, label);
    assert.equal(w.db.tables.payLink[0].status, "PENDING", label);
  }
});

test("a Stripe error during the backstop is counted and retried on the next run", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  w.invoice(1);
  closedCheckout(w);
  const retrieve = w.stripe.checkout.sessions.retrieve;
  w.stripe.checkout.sessions.retrieve = async () => {
    throw Object.assign(new Error("Stripe is down"), { code: "api_connection_error" });
  };
  assert.deepEqual(plain(await quietly(() => w.sync.reconcileRoleSubscriptionCheckouts())), { checked: 1, recorded: 0, expired: 0, failed: 1 });
  w.stripe.checkout.sessions.retrieve = retrieve;
  assert.deepEqual(plain(await w.sync.reconcileRoleSubscriptionCheckouts()), { checked: 1, recorded: 1, expired: 0, failed: 0 });
  assert.equal(w.db.tables.sale.length, 1);
});

test("a checkout closed longer than the backstop window, or still open, is not read back", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  w.invoice(1);
  closedCheckout(w);
  w.db.tables.payLink[0].expiresAt = new Date(Date.now() - 36 * DAY * 1000);
  assert.equal((await w.sync.reconcileRoleSubscriptionCheckouts()).checked, 0);
  w.db.tables.payLink[0].expiresAt = new Date(Date.now() + 60_000);
  assert.equal((await w.sync.reconcileRoleSubscriptionCheckouts()).checked, 0);
  assert.equal(w.calls.filter(([name]) => name === "checkout.sessions.retrieve").length, 0);
});

test("a renewal whose subscription was never recorded records it from its pay link", async () => {
  const w = await world();
  w.state.subs.set("sub_1", subscription("sub_1"));
  w.invoice(1);
  assert.equal((await w.renew(2)).status, 200);
  assert.equal(w.db.tables.roleSubscription.length, 1);
  assert.equal(w.row().discordUserId, BUYER);
  assert.ok(w.sale(2));
  assert.equal(w.sale(2).grantRoleId, "role_1");
});

test("a webhook that failed is answered with an error, and its retry records the payment once", async () => {
  const w = await world();
  const retrieve = w.stripe.subscriptions.retrieve;
  let failures = 1;
  w.stripe.subscriptions.retrieve = async (...args) => {
    if (failures-- > 0) throw Object.assign(new Error("Stripe is down"), { code: "api_connection_error" });
    return retrieve(...args);
  };
  w.state.subs.set("sub_1", subscription("sub_1"));
  const paid = w.invoice(1);
  const event = { id: "evt_retry", type: "invoice.paid", created: unix(), account: "acct_1", data: { object: structuredClone(paid) } };
  const post = () => quietly(() => w.send.raw(event));
  assert.equal((await post()).status, 500, "Stripe retries the event");
  assert.equal(w.db.tables.sale.length, 0);
  assert.equal((await post()).status, 200);
  assert.equal((await post()).status, 200, "a duplicate delivery of the same event");
  assert.equal(w.db.tables.sale.length, 1);
  assert.equal(w.db.tables.roleSubscription.length, 1);
});

test("events that arrive out of order never bring back a state Stripe has moved past", async () => {
  const w = await world();
  await w.subscribe();
  await w.deliver(w.sale(1).id);
  const stale = structuredClone(w.state.subs.get("sub_1"));
  Object.assign(w.state.subs.get("sub_1"), { status: "canceled", canceled_at: unix(), ended_at: unix() });
  await w.send("customer.subscription.deleted", { ...structuredClone(w.state.subs.get("sub_1")) });
  assert.equal(w.row().status, "canceled");

  // An older update, sent late with the subscription as it was then.
  await w.send("customer.subscription.updated", { ...stale, status: "active" });
  assert.equal(w.row().status, "canceled");
  assert.ok(w.sale(1).roleExpiresAt <= new Date(), "the role ends with the subscription");
});

test("the clean-up keeps role subscription pay links by the same product prefix the checkout uses", async () => {
  const { readFile } = await import("node:fs/promises");
  const { SUBSCRIPTION_PRODUCT_PREFIX } = await loadModule("src/lib/role-subscriptions.js", {});
  const source = await readFile(new URL("../src/lib/housekeeping.js", import.meta.url), "utf8");
  assert.ok(source.includes(`const SUBSCRIPTION_PRODUCT_PREFIX = "${SUBSCRIPTION_PRODUCT_PREFIX}";`));
});
