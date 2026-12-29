import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

const PRO_ITEMS = { data: [{ price: { id: "price_pro", lookup_key: "quickpay_pro_monthly" } }] };
const SHOP_ITEMS = { data: [{ price: { id: "price_shop", lookup_key: "quickshop_pro_monthly" } }] };

function fakeStripe() {
  const log = [];
  const subscriptions = new Map();
  const invoicePayments = new Map();
  const openSessions = [];
  const refundKeys = new Map();
  const cancelKeys = new Set();
  const stripe = {
    customers: {
      create: async (params, options) => {
        log.push(["customers.create", params, options]);
        return { id: "cus_new" };
      },
      retrieve: async (id) => ({ id, invoice_settings: { footer: null } }),
      update: async (id, params) => {
        log.push(["customers.update", id, params]);
        return { id, ...params };
      },
    },
    subscriptions: {
      list: async (params) => {
        log.push(["subscriptions.list", params]);
        return { data: [...subscriptions.values()].filter((sub) => sub.customer === params.customer) };
      },
      retrieve: async (id) => {
        if (!subscriptions.has(id)) throw Object.assign(new Error(`No such subscription ${id}`), { code: "resource_missing" });
        return structuredClone(subscriptions.get(id));
      },
      cancel: async (id, params, options) => {
        if (options?.idempotencyKey && cancelKeys.has(options.idempotencyKey)) return structuredClone(subscriptions.get(id));
        if (options?.idempotencyKey) cancelKeys.add(options.idempotencyKey);
        log.push(["subscriptions.cancel", id, params, options]);
        subscriptions.get(id).status = "canceled";
        return structuredClone(subscriptions.get(id));
      },
    },
    invoicePayments: {
      list: async (params) => {
        log.push(["invoicePayments.list", params]);
        return { data: invoicePayments.get(params.invoice) ?? [] };
      },
    },
    refunds: {
      create: async (params, options) => {
        if (refundKeys.has(options?.idempotencyKey)) return refundKeys.get(options.idempotencyKey);
        log.push(["refunds.create", params, options]);
        const refund = { id: `re_${refundKeys.size + 1}`, ...params };
        refundKeys.set(options?.idempotencyKey, refund);
        return refund;
      },
    },
    checkout: {
      sessions: {
        list: async (params) => {
          log.push(["checkout.sessions.list", params]);
          return { data: openSessions.filter((session) => session.customer === params.customer && session.status === "open") };
        },
        expire: async (id) => {
          log.push(["checkout.sessions.expire", id]);
          const session = openSessions.find((row) => row.id === id);
          session.status = "expired";
          return session;
        },
        create: async (params) => {
          log.push(["checkout.sessions.create", params]);
          const session = { id: `cs_${openSessions.length + 1}`, status: "open", url: "https://checkout.stripe.test/pro", ...params };
          openSessions.push(session);
          return session;
        },
      },
    },
  };
  return { stripe, log, subscriptions, invoicePayments, openSessions };
}

const calls = (log, name) => log.filter(([call]) => call === name);
const plain = (value) => JSON.parse(JSON.stringify(value));

const planBilling = await loadModule("src/lib/plan-billing.js", {});

async function checkoutRoute(world, stripe) {
  return loadModule("src/app/api/subscription/checkout/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: world.prisma },
    "@/lib/api": api,
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, getBaseUrl: () => "https://quickpay.test" },
    "@/lib/plan-billing": { ...planBilling, planPriceId: async () => "price_pro" },
    "@/lib/origin": { returnUrlFor: (_value, base, fallback) => `${base}${fallback}` },
    "@/lib/legal": { legalGate: async () => null, PRO_DOCUMENTS: ["terms"] },
  }, { URL });
}

async function webhookRoute(world, stripe, logs) {
  let event;
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma: world.prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => "ca_platform",
      constructWebhookEvent: () => event,
    },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/deliver-webhook": { deliverWebhook: async () => ({ ok: true }) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/product-codes": { claimCodeForSale: async () => null, OUT_OF_CODES: "", CODE_PENDING: "", LIMIT_EXCEEDED: "" },
  }, { console: { ...console, warn: (...args) => logs.push(args.join(" ")), error: (...args) => logs.push(args.join(" ")) } });
  return async (next) => {
    event = next;
    return route.POST(new Request("https://quickpay.test/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };
}

function user(extra = {}) {
  return {
    id: "user_1",
    email: "seller@example.test",
    accountType: "BASIC",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    stripeSubscriptionStatus: null,
    deletedAt: null,
    deletionRequestedAt: null,
    ...extra,
  };
}

const completed = (subscription) => ({
  id: `evt_${subscription}`,
  type: "checkout.session.completed",
  account: null,
  data: { object: { id: `cs_${subscription}`, mode: "subscription", payment_status: "paid", subscription, client_reference_id: "user_1", metadata: { userId: "user_1", plan: "pro" } } },
});

test("the first Pro checkout creates and stores one Stripe customer, then later checkouts reuse it", async () => {
  const world = memoryPrisma({ user: [user()] });
  const { stripe, log, openSessions } = fakeStripe();
  const route = await checkoutRoute(world, stripe);

  const first = await route.POST(new Request("https://quickpay.test/api/subscription/checkout", { method: "POST", body: "{}" }));
  assert.equal(first.status, 200);
  const [create] = calls(log, "customers.create");
  assert.deepEqual(plain(create[1]), { email: "seller@example.test", metadata: { userId: "user_1" } });
  assert.deepEqual(plain(create[2]), { idempotencyKey: "quickpay-pro-customer:user_1" });
  assert.equal(world.tables.user[0].stripeCustomerId, "cus_new");
  const [session] = calls(log, "checkout.sessions.create");
  assert.equal(session[1].customer, "cus_new");
  assert.equal(session[1].customer_email, undefined);
  assert.equal(session[1].billing_address_collection, "required");
  assert.deepEqual(plain(session[1].tax_id_collection), { enabled: true, required: "never" });
  assert.match(session[1].custom_text.submit.message, /Company name and tax ID are optional/);
  assert.deepEqual(plain(session[1].metadata), { userId: "user_1", plan: "pro", app: "quickpay" });
  assert.match(session[1].success_url, /checkout=pro/);
  assert.match(calls(log, "customers.update")[0][2].invoice_settings.footer, /Zwolniony z VAT na podstawie art\. 113 ust\. 1 ustawy o VAT/);
  assert.deepEqual(plain(session[1].customer_update), { name: "auto", address: "auto" });
  assert.equal(session[1].automatic_tax, undefined);
  assert.deepEqual(plain(calls(log, "subscriptions.list")[0][1]), { customer: "cus_new", status: "all", limit: 100 });

  const second = await route.POST(new Request("https://quickpay.test/api/subscription/checkout", { method: "POST", body: "{}" }));
  assert.equal(second.status, 200);
  assert.equal(calls(log, "customers.create").length, 1);
  assert.deepEqual(calls(log, "checkout.sessions.expire").map(([, id]) => id), ["cs_1"]);
  assert.deepEqual(openSessions.map((row) => row.status), ["expired", "open"]);
});

test("a second Pro checkout is refused while the customer already has a live subscription", async () => {
  for (const status of ["active", "trialing", "past_due"]) {
    const world = memoryPrisma({ user: [user({ stripeCustomerId: "cus_1" })] });
    const { stripe, log, subscriptions } = fakeStripe();
    subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status, items: PRO_ITEMS });
    const route = await checkoutRoute(world, stripe);
    const response = await route.POST(new Request("https://quickpay.test/api/subscription/checkout", { method: "POST", body: "{}" }));
    assert.equal(response.status, 409, status);
    assert.match((await response.json()).message, status === "past_due" ? /Check your billing details/ : /already have a plan/);
    assert.equal(calls(log, "checkout.sessions.create").length, 0);
    assert.equal(calls(log, "customers.create").length, 0);
  }

  const world = memoryPrisma({ user: [user({ stripeCustomerId: "cus_1" })] });
  const { stripe, log, subscriptions } = fakeStripe();
  subscriptions.set("sub_old", { id: "sub_old", customer: "cus_1", status: "canceled", items: PRO_ITEMS });
  const route = await checkoutRoute(world, stripe);
  const response = await route.POST(new Request("https://quickpay.test/api/subscription/checkout", { method: "POST", body: "{}" }));
  assert.equal(response.status, 200);
  assert.equal(calls(log, "checkout.sessions.create").length, 1);
});

test("a normal first subscription activates Pro and nothing is canceled or refunded", async () => {
  const world = memoryPrisma({ user: [user({ stripeCustomerId: "cus_1" })] });
  const { stripe, log, subscriptions } = fakeStripe();
  subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, latest_invoice: "in_1", metadata: { userId: "user_1" } });
  const logs = [];
  const send = await webhookRoute(world, stripe, logs);

  assert.equal((await send(completed("sub_1"))).status, 200);
  assert.equal(world.tables.user[0].accountType, "PRO");
  assert.equal(world.tables.user[0].stripeSubscriptionId, "sub_1");
  assert.equal(calls(log, "subscriptions.cancel").length, 0);
  assert.equal(calls(log, "refunds.create").length, 0);
  assert.deepEqual(logs, []);
});

test("a duplicate Pro subscription is canceled without proration and its paid invoice refunded exactly once", async () => {
  const world = memoryPrisma({ user: [user({ accountType: "PRO", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: "active" })] });
  const { stripe, log, subscriptions, invoicePayments } = fakeStripe();
  subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  subscriptions.set("sub_2", { id: "sub_2", customer: "cus_1", status: "active", items: PRO_ITEMS, latest_invoice: "in_2", metadata: { userId: "user_1" } });
  invoicePayments.set("in_2", [{ id: "inpay_1", status: "paid", payment: { type: "payment_intent", payment_intent: "pi_2" } }]);
  const logs = [];
  const send = await webhookRoute(world, stripe, logs);

  assert.equal((await send(completed("sub_2"))).status, 200);
  const refunds = calls(log, "refunds.create");
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0][1].payment_intent, "pi_2");
  assert.equal(refunds[0][1].reason, "duplicate");
  assert.deepEqual(plain(refunds[0][2]), { idempotencyKey: "duplicate-pro-refund:pi_2" });
  const cancels = calls(log, "subscriptions.cancel");
  assert.equal(cancels.length, 1);
  assert.equal(cancels[0][1], "sub_2");
  assert.deepEqual(plain(cancels[0][2]), { prorate: false, invoice_now: false });
  assert.deepEqual(plain(cancels[0][3]), { idempotencyKey: "duplicate-pro-cancel:sub_2" });
  assert.equal(subscriptions.get("sub_1").status, "active");

  const row = world.tables.user[0];
  assert.equal(row.accountType, "PRO");
  assert.equal(row.stripeSubscriptionId, "sub_1");

  assert.equal(logs.length, 1);
  assert.match(logs[0], /duplicate Pro subscription sub_2 canceled, invoice in_2 refunded; sub_1 stays active/);
  assert.ok(!logs[0].includes("user_1") && !logs[0].includes("seller@example.test"));
});

test("replayed duplicate events neither refund nor cancel twice, and a lost write is retried before giving up", async () => {
  const world = memoryPrisma({ user: [user({ accountType: "PRO", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: "active" })] });
  const { stripe, log, subscriptions, invoicePayments } = fakeStripe();
  subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  subscriptions.set("sub_2", { id: "sub_2", customer: "cus_1", status: "active", items: PRO_ITEMS, latest_invoice: "in_2", metadata: { userId: "user_1" } });
  invoicePayments.set("in_2", [{ id: "inpay_1", status: "paid", payment: { type: "charge", charge: "ch_2" } }]);
  const send = await webhookRoute(world, stripe, []);

  for (const event of [
    completed("sub_2"),
    completed("sub_2"),
    { id: "evt_upd", type: "customer.subscription.updated", account: null, data: { object: { id: "sub_2", status: "active" } } },
    { id: "evt_del", type: "customer.subscription.deleted", account: null, data: { object: { id: "sub_2", status: "canceled", metadata: { userId: "user_1" } } } },
  ]) {
    assert.equal((await send(event)).status, 200);
  }
  assert.equal(calls(log, "refunds.create").length, 1);
  assert.equal(calls(log, "refunds.create")[0][1].charge, "ch_2");
  assert.equal(calls(log, "subscriptions.cancel").length, 1);
  assert.equal(world.tables.user[0].accountType, "PRO");
  assert.equal(world.tables.user[0].stripeSubscriptionId, "sub_1");

  const crashed = fakeStripe();
  crashed.subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  crashed.subscriptions.set("sub_2", { id: "sub_2", customer: "cus_1", status: "active", items: PRO_ITEMS, latest_invoice: "in_2", metadata: { userId: "user_1" } });
  crashed.invoicePayments.set("in_2", [{ id: "inpay_1", status: "paid", payment: { type: "payment_intent", payment_intent: "pi_2" } }]);
  const cancel = crashed.stripe.subscriptions.cancel;
  let fail = true;
  crashed.stripe.subscriptions.cancel = async (...args) => {
    if (fail) {
      fail = false;
      throw new Error("network");
    }
    return cancel(...args);
  };
  const again = await webhookRoute(memoryPrisma({ user: [user({ accountType: "PRO", stripeSubscriptionId: "sub_1" })] }), crashed.stripe, []);
  assert.equal((await again(completed("sub_2"))).status, 500);
  assert.equal((await again(completed("sub_2"))).status, 200);
  assert.equal(calls(crashed.log, "refunds.create").length, 1);
  assert.equal(calls(crashed.log, "subscriptions.cancel").length, 1);

  const racing = memoryPrisma({ user: [user()] });
  const raced = fakeStripe();
  raced.subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  raced.subscriptions.set("sub_2", { id: "sub_2", customer: "cus_1", status: "active", items: PRO_ITEMS, latest_invoice: "in_2", metadata: { userId: "user_1" } });
  const updateMany = racing.prisma.user.updateMany;
  let first = true;
  racing.prisma.user.updateMany = async (args) => {
    if (first && args.data?.stripeSubscriptionId === "sub_2") {
      first = false;
      Object.assign(racing.tables.user[0], { accountType: "PRO", stripeSubscriptionId: "sub_1" });
    }
    return updateMany(args);
  };
  const raceSend = await webhookRoute(racing, raced.stripe, []);
  assert.equal((await raceSend(completed("sub_2"))).status, 200);
  assert.equal(racing.tables.user[0].stripeSubscriptionId, "sub_1");
  assert.deepEqual(calls(raced.log, "subscriptions.cancel").map(([, id]) => id), ["sub_2"]);
});

test("a quickshop subscription is never canceled as a duplicate by quickpay", async () => {
  const world = memoryPrisma({ user: [user({ accountType: "PRO", stripeSubscriptionId: "sub_1" })] });
  const { stripe, log, subscriptions } = fakeStripe();
  subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  subscriptions.set("sub_shop", { id: "sub_shop", customer: "cus_1", status: "active", items: SHOP_ITEMS, latest_invoice: "in_9", metadata: { userId: "user_1" } });
  const send = await webhookRoute(world, stripe, []);
  assert.equal((await send(completed("sub_shop"))).status, 200);
  assert.equal(calls(log, "subscriptions.cancel").length, 0);
  assert.equal(calls(log, "refunds.create").length, 0);
  assert.equal(world.tables.user[0].stripeSubscriptionId, "sub_1");
});

test("subscription events never touch a granted plan, and the grant still applies after the subscription ends", async () => {
  const plans = await loadModule("src/lib/plans.js", {}, { Intl, Math, JSON, URL });
  const grant = { grantedPlan: "NETWORK", grantedPlanUntil: null, grantedPlanNote: "owner" };
  const world = memoryPrisma({ user: [user({ ...grant, stripeCustomerId: "cus_1" })] });
  const { stripe, subscriptions } = fakeStripe();
  subscriptions.set("sub_1", { id: "sub_1", customer: "cus_1", status: "active", items: PRO_ITEMS, metadata: { userId: "user_1" } });
  const send = await webhookRoute(world, stripe, []);
  const row = () => world.tables.user[0];

  await send(completed("sub_1"));
  assert.equal(row().accountType, "PRO");
  subscriptions.get("sub_1").status = "canceled";
  await send({ id: "evt_gone", type: "customer.subscription.deleted", account: null, data: { object: { id: "sub_1", status: "canceled", metadata: { userId: "user_1" } } } });
  assert.equal(row().accountType, "BASIC");
  assert.deepEqual([row().grantedPlan, row().grantedPlanUntil, row().grantedPlanNote], ["NETWORK", null, "owner"]);
  assert.equal(plans.planOf(row()), "NETWORK");
  for (const { args } of world.calls.filter((call) => call.model === "user" && call.op.startsWith("update"))) {
    assert.ok(!Object.keys(args.data).some((key) => key.startsWith("granted")), JSON.stringify(args.data));
  }
});

test("a seller on a granted plan can subscribe to keep it after the grant, but never pays for what a grant with no end date gives", async () => {
  const post = (route, plan) => route.POST(new Request("https://quickpay.test/api/subscription/checkout", { method: "POST", body: JSON.stringify({ plan }) }));
  const until = new Date(Date.now() + 30 * 86_400_000);
  const timed = memoryPrisma({ user: [user({ grantedPlan: "NETWORK", grantedPlanUntil: until, grantedPlanNote: "trial" })] });
  const first = fakeStripe();
  const response = await post(await checkoutRoute(timed, first.stripe), "network");
  assert.equal(response.status, 200);
  assert.equal(calls(first.log, "checkout.sessions.create").length, 1);

  const forever = memoryPrisma({ user: [user({ grantedPlan: "PRO", grantedPlanUntil: null, grantedPlanNote: "owner" })] });
  const second = fakeStripe();
  const route = await checkoutRoute(forever, second.stripe);
  const covered = await post(route, "pro");
  assert.equal(covered.status, 409);
  assert.match((await covered.json()).message, /Pro is already included in your grant/);
  assert.equal(calls(second.log, "checkout.sessions.create").length, 0);
  assert.equal((await post(route, "network")).status, 200);
});
