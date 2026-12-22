import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule, workspaceFromSession } from "./helpers.mjs";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

function matchesWhere(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "id") return true;
    if (key === "OR") return value.some((branch) => matchesWhere(row, { ...branch, id: undefined }));
    if (key === "AND") return value.every((branch) => matchesWhere(row, { ...branch, id: undefined }));
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("not" in value) return (row[key] ?? null) !== value.not;
      if ("in" in value) return value.in.includes(row[key] ?? null);
    }
    return (row[key] ?? null) === value;
  });
}

async function harness() {
  const sales = new Map();
  const webhooks = [];
  const notifications = [];
  const changes = [];
  const intents = [];
  const subscriptions = new Map();
  const canceled = [];
  let event;
  let signatureValid = true;
  const user = { id: "user_1", stripeSubscriptionId: null };
  const website = {
    id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/webhook",
    webhookSecret: "test", owner: { stripeAccountId: "acct_1" },
  };
  const guild = { id: "guild_1", ownerId: "seller_1", previousOwnerId: null, ownerChangedAt: null, owner: { stripeAccountId: "acct_1" } };
  const payLinks = new Map();
  const saleCounts = { owned: 0 };
  let application = "ca_platform";
  let platformApp = "ca_platform";
  const charges = new Map();
  const users = new Map([["seller_1", { id: "seller_1", stripeAccountId: "acct_1" }]]);
  const product = { id: "product_1", grantRoleId: "role_1", deliveryMessage: "Thanks", useCodes: false, roleDurationDays: null, perUserLimit: null, price: 10, currency: "USD", active: true };
  const created = [];
  const codePool = [];
  const claims = [];
  const prisma = {
    sale: {
      findUnique: async ({ where }) => (where.id
        ? [...sales.values()].find((s) => s.id === where.id)
        : sales.get(where.paymentIntentId)) ?? null,
      update: async ({ where, data }) => {
        const sale = [...sales.values()].find((s) => s.id === where.id);
        Object.assign(sale, data);
        return sale;
      },
      create: async ({ data }) => {
        if (sales.has(data.paymentIntentId)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
        created.push({ ...data });
        const sale = { ...data, id: "sale_1", createdAt: new Date(), refundedAt: null,
          seller: { stripeAccountId: "acct_1" }, website: data.websiteId ? website : null };
        sales.set(data.paymentIntentId, sale);
        return sale;
      },
      updateMany: async ({ where, data }) => {
        const sale = [...sales.values()].find((s) => s.id === where.id && matchesWhere(s, where));
        if (!sale) return { count: 0 };
        Object.assign(sale, data);
        return { count: 1 };
      },
      count: async () => saleCounts.owned,
      findMany: async ({ where }) => [...sales.values()].filter((s) => s.id !== where.id.not
        && s.guildId === where.guildId && s.discordUserId === where.discordUserId && s.grantRoleId === where.grantRoleId
        && !s.refundedAt && !s.roleRemovedAt && s.roleExpiresAt >= where.roleExpiresAt.gte),
    },
    payLink: { findUnique: async ({ where }) => payLinks.get(where.sessionId) ?? null },
    $transaction: async (operations) => (typeof operations === "function" ? operations(prisma) : Promise.all(operations)),
    $executeRaw: async () => 0,
    website: { findUnique: async () => website },
    guild: {
      findUnique: async () => ({ ...guild }),
      findFirst: async ({ where }) => where.owner.stripeAccountId === "acct_1" ? { id: "guild_1" } : null,
    },
    guildProduct: {
      findFirst: async () => ({ ...product }),
      findUnique: async () => ({ ...product }),
    },
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
      findFirst: async ({ where } = {}) => (where?.deletedAt?.not === null && !user.deletedAt ? null : { ...user }),
      updateMany: async ({ where, data }) => {
        if (where.stripeSubscriptionId !== user.stripeSubscriptionId) return { count: 0 };
        changes.push({ where, data });
        Object.assign(user, data);
        return { count: 1 };
      },
    },
  };
  const invoices = new Map();
  const refundsOf = new Map();
  const creditNotes = [];
  let latestCharge = null;
  const stripe = {
    paymentIntents: { retrieve: async (...args) => { intents.push(args); return { application_fee_amount: 50, application, ...(latestCharge ? { latest_charge: latestCharge } : {}) }; } },
    invoicePayments: { list: async (params, options) => {
      const invoice = invoices.get(params.payment?.payment_intent);
      return { data: invoice && (invoice.account ?? null) === (options?.stripeAccount ?? null) ? [{ invoice }] : [] };
    } },
    invoices: { retrieve: async (id) => [...invoices.values()].find((invoice) => invoice.id === id) ?? null },
    refunds: { list: async (params) => ({ data: refundsOf.get(params.payment_intent) ?? [] }) },
    creditNotes: {
      list: async (params) => ({ data: creditNotes.filter((note) => note.params.invoice === params.invoice).map((note) => ({ status: "issued", refunds: note.params.refunds })) }),
      create: async (params, options) => { creditNotes.push({ params, options }); return { id: `cn_${creditNotes.length}` }; },
    },
    charges: { retrieve: async (id, _params, options) => {
      if (options?.stripeAccount !== "acct_1" || !charges.has(id)) throw new Error(`Unknown charge ${id}`);
      return charges.get(id);
    } },
    subscriptions: {
      retrieve: async (id) => {
        if (!subscriptions.has(id)) throw new Error(`Unknown subscription ${id}`);
        return subscriptions.get(id);
      },
      cancel: async (id, ...rest) => {
        if (!subscriptions.has(id)) throw new Error(`Unknown subscription ${id}`);
        canceled.push([id, ...rest]);
        subscriptions.get(id).status = "canceled";
        return subscriptions.get(id);
      },
    },
  };
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe, isStripeConfigured: () => true, isWebhookConfigured: () => true,
      platformApplicationId: () => platformApp,
      constructWebhookEvent: () => { if (!signatureValid) throw new Error("Invalid signature"); return event; },
    },
    "@/lib/notify": { notifyGuild: async (...args) => notifications.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => { webhooks.push(args); return { ok: true }; } },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/subscription": { isQuickpayPro: () => false },
    "@/lib/product-codes": {
      claimCodeForSale: async (args) => { claims.push(args); return codePool.shift() ?? null; },
      OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
      CODE_PENDING: "Assigning a code to this order.",
      LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
    },
  });
  return {
    sales, webhooks, notifications, changes, intents, subscriptions, canceled, user, prisma,
    guild, users, product, codePool, claims, payLinks, saleCounts, created, invoices, refundsOf, creditNotes,
    setLatestCharge: (value) => { latestCharge = value; },
    setApplication: (value) => { application = value; },
    setPlatformApp: (value) => { platformApp = value; },
    charges,
    rejectSignature: () => { signatureValid = false; },
    send: async (next) => {
      event = next;
      // Stripe's charge changes before its event is sent; the webhook reads the charge.
      if (next?.type === "charge.refunded" && next.account === "acct_1") latestCharge = chargeAfter(latestCharge, next.data.object);
      return route.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
    },
  };
}

function chargeAfter(current, object) {
  const amount = Number(object.amount ?? current?.amount ?? 1000);
  return { ...(current ?? {}), id: object.id ?? current?.id ?? "ch_1", amount, refunded: object.refunded === true, amount_refunded: Number(object.amount_refunded ?? (object.refunded ? amount : 0)) };
}

function checkout(type = "checkout.session.completed", overrides = {}, account = "acct_1") {
  return { type, account, data: { object: {
    id: "cs_1", created: 1_800_000_000, mode: "payment", payment_status: "paid", payment_intent: "pi_1",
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
  assert.equal(h.intents[0][2]?.stripeAccount, "acct_1");
  assert.equal(h.intents[0][1]?.stripeAccount, undefined);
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

test("a payment for a website deleted mid checkout is still recorded for its seller, without a webhook", async () => {
  const h = await harness();
  h.prisma.website.findUnique = async () => null;
  const findUser = h.prisma.user.findUnique;
  h.prisma.user.findUnique = async (args) =>
    args.where.stripeAccountId ? (args.where.stripeAccountId === "acct_1" ? { id: "seller_1" } : null) : findUser(args);
  const meta = { website_id: "web_gone", button_id: "btn_1", button_name: "VIP" };

  await h.send(checkout(undefined, { metadata: meta }, "acct_other"));
  assert.equal(h.sales.size, 0);

  assert.equal((await h.send(checkout(undefined, { metadata: meta }))).status, 200);
  const sale = h.sales.get("pi_1");
  assert.equal(sale.sellerId, "seller_1");
  assert.equal(sale.websiteId, null);
  assert.equal(sale.source, "WEBSITE");
  assert.equal(sale.itemName, "VIP");
  assert.ok(h.webhooks.every(([url]) => url === null));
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

test("subscription events never revive or touch a deleted account, and they record the live status", async () => {
  const h = await harness();
  h.user.stripeSubscriptionId = "sub_1";
  h.subscriptions.set("sub_1", { id: "sub_1", status: "past_due", metadata: { userId: "user_1" } });
  await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "past_due" } } });
  assert.equal(h.user.accountType, "BASIC");
  assert.equal(h.user.stripeSubscriptionStatus, "past_due");

  h.user.deletedAt = new Date();
  h.changes.length = 0;
  h.subscriptions.get("sub_1").status = "active";
  const response = await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active" } } });
  assert.equal(response.status, 200);
  assert.equal(h.user.accountType, "BASIC");
  assert.equal(h.changes.length, 0);
  assert.deepEqual(h.canceled, [["sub_1"]]);
  await h.send({ type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "canceled", metadata: { userId: "user_1" } } } });
  assert.equal(h.changes.length, 0);
  assert.equal(h.user.stripeSubscriptionStatus, "past_due");
  assert.equal(h.canceled.length, 1);
});

test("a second subscription still billing a deleted account is canceled on its next event, and a paid checkout after deletion is canceled too", async () => {
  const h = await harness();
  h.user.stripeSubscriptionId = "sub_B";
  h.user.accountType = "BASIC";
  h.user.stripeSubscriptionStatus = "canceled";
  h.user.deletedAt = new Date();
  h.subscriptions.set("sub_A", { id: "sub_A", status: "active", customer: "cus_1", metadata: { userId: "user_1" } });
  assert.equal((await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_A", status: "past_due" } } })).status, 200);
  assert.deepEqual(h.canceled, [["sub_A"]]);
  assert.equal(h.changes.length, 0);

  h.subscriptions.set("sub_C", { id: "sub_C", status: "active", customer: "cus_1", metadata: { userId: "user_1" } });
  await h.send(checkout(undefined, { mode: "subscription", subscription: "sub_C", metadata: { userId: "user_1", plan: "pro" } }, null));
  assert.deepEqual(h.canceled.map(([id]) => id), ["sub_A", "sub_C"]);
  assert.equal(h.user.accountType, "BASIC");
  assert.equal(h.user.stripeSubscriptionId, "sub_B");

  h.subscriptions.set("sub_D", { id: "sub_D", status: "incomplete_expired", metadata: { userId: "user_1" } });
  await h.send({ type: "customer.subscription.updated", data: { object: { id: "sub_D" } } });
  assert.equal(h.canceled.length, 2);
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
  h.subscriptions.set("sub_new", { id: "sub_new", status: "active", metadata: { userId: "user_1", plan: "pro" } });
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

test("a website payment's webhook links the Stripe receipt and the invoice Checkout made, and only looks one up when there is one", async () => {
  const h = await harness();
  h.setLatestCharge({ id: "ch_1", receipt_url: "https://pay.stripe.com/receipts/acct_1/ch_1" });
  h.invoices.set("pi_1", { id: "in_1", account: "acct_1", status: "paid", number: "SELLER-0007", hosted_invoice_url: "https://invoice.stripe.com/i/acct_1/in_1", invoice_pdf: "https://pay.stripe.com/invoice/acct_1/in_1/pdf" });
  await h.send(checkout(undefined, { invoice: "in_1" }));
  const [, , type, payload] = h.webhooks[0];
  assert.equal(type, "payment.completed");
  assert.equal(payload.receipt_url, "https://pay.stripe.com/receipts/acct_1/ch_1");
  assert.equal(payload.invoice_url, "https://invoice.stripe.com/i/acct_1/in_1");
  assert.equal(payload.invoice_pdf, "https://pay.stripe.com/invoice/acct_1/in_1/pdf");

  const plain = await harness();
  await plain.send(checkout());
  const [, , , bare] = plain.webhooks[0];
  assert.equal(bare.receipt_url, null);
  assert.equal(bare.invoice_url, null);
  assert.equal(bare.invoice_pdf, null);
});

test("a refunded sale with an invoice gets one credit note on the seller's account, also when Stripe repeats the event", async () => {
  const h = await harness();
  await h.send(checkout());
  h.invoices.set("pi_1", { id: "in_1", account: "acct_1", status: "paid" });
  h.refundsOf.set("pi_1", [{ id: "re_1", status: "succeeded", amount: 1000 }]);
  const refund = { type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: true } } };
  await h.send(refund);
  await h.send(refund);
  assert.equal(h.creditNotes.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.creditNotes[0])), {
    params: { invoice: "in_1", amount: 1000, refunds: [{ refund: "re_1", amount_refunded: 1000 }], metadata: { refund: "re_1" } },
    options: { stripeAccount: "acct_1", idempotencyKey: "credit-note:re_1" },
  });
  assert.ok(h.sales.get("pi_1").refundedAt);
});

test("platform refunds credit quickpay Pro invoices and leave quickshop's to quickshop", async () => {
  const h = await harness();
  const pro = (id, app) => ({ id, status: "paid", parent: { subscription_details: { metadata: app ? { app } : { userId: "user_1" } } } });
  h.invoices.set("pi_pay", pro("in_pay", null));
  h.invoices.set("pi_shop", pro("in_shop", "quickshop"));
  h.refundsOf.set("pi_pay", [{ id: "re_pay", status: "succeeded", amount: 499, reason: "duplicate" }]);
  h.refundsOf.set("pi_shop", [{ id: "re_shop", status: "succeeded", amount: 499 }]);
  for (const pi of ["pi_pay", "pi_shop"]) {
    const response = await h.send({ type: "charge.refunded", data: { object: { payment_intent: pi, refunded: true } } });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(h.creditNotes.map((note) => note.params.invoice), ["in_pay"]);
  assert.equal(h.creditNotes[0].params.reason, "duplicate");
  assert.equal(h.creditNotes[0].options.stripeAccount, undefined);
  assert.equal(h.sales.size, 0);
});

async function refundRoute({ charge, refundError = null, amount = 10 } = {}) {
  const refunds = [];
  const logs = [];
  const { POST } = await loadModule("src/app/api/sales/[id]/refund/route.js", {
    "@/lib/prisma": { prisma: {
      sale: { findFirst: async () => ({ id: "sale_1", amount, paymentIntentId: "pi_1" }) },
      user: { findUnique: async () => ({ stripeAccountId: "acct_1" }) },
    } },
    "@/lib/session": { getSession: async () => ({ user: { id: "seller_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "seller_1" } }) }),
    "@/lib/api": { ok: (data) => Response.json(data), fail: (message, status = 400) => Response.json({ message }, { status }) },
    "@/lib/stripe": { isStripeConfigured: () => true, getStripe: () => ({
      paymentIntents: { retrieve: async (id) => ({ id, latest_charge: charge }) },
      refunds: { create: async (...args) => { refunds.push(args); if (refundError) throw refundError; return { id: "re_1" }; } },
    }) },
    "@/lib/refunds": await import("../src/lib/refunds.js"),
  }, { console: { ...console, error: (...args) => logs.push(args) } });
  const response = await POST(new Request("https://quickpay.example"), { params: Promise.resolve({ id: "sale_1" }) });
  return { response, refunds, logs };
}

test("dashboard refund uses idempotency and leaves completion to the webhook", async () => {
  const { response, refunds } = await refundRoute({ charge: { id: "ch_1", application_fee: "fee_1", application_fee_amount: 50 } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).pending, true);
  assert.equal(refunds[0][1].idempotencyKey, "sale-refund-sale_1");
  assert.equal(refunds[0][0].refund_application_fee, true);
});

test("a free plan sale refunds the platform fee, a sale without a fee refunds without it", async () => {
  const free = await refundRoute({ charge: { id: "ch_1", application_fee: "fee_1", application_fee_amount: 50 } });
  assert.deepEqual(free.refunds[0][0], { payment_intent: "pi_1", refund_application_fee: true });
  const pro = await refundRoute({ charge: { id: "ch_2", application_fee: null, application_fee_amount: null } });
  assert.equal(pro.response.status, 200);
  assert.deepEqual(pro.refunds[0][0], { payment_intent: "pi_1" });
});

test("a failed refund explains why, says no money was returned and logs only Stripe ids", async () => {
  const error = Object.assign(new Error("Insufficient funds in Stripe account."), { type: "StripeInvalidRequestError", code: "balance_insufficient", requestId: "req_123" });
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args);
  let response;
  try {
    ({ response } = await refundRoute({ charge: { id: "ch_1", application_fee: null }, refundError: error }));
  } finally {
    console.error = original;
  }
  assert.equal(response.status, 502);
  const { message } = await response.json();
  assert.match(message, /No money was returned/);
  assert.doesNotMatch(message, /req_|Insufficient funds in Stripe account/);
  assert.equal(logs[0][1].requestId, "req_123");
  assert.equal(logs[0][1].code, "balance_insufficient");
});

test("a zero amount sale is not sent to Stripe", async () => {
  const { response, refunds } = await refundRoute({ charge: { id: "ch_1" }, amount: 0 });
  assert.equal(response.status, 422);
  assert.equal(refunds.length, 0);
});

const guildMeta = (extra = {}) => ({
  guild_id: "guild_1", product_id: "product_1", product_name: "VIP", discord_user_id: "123456789012345678", ...extra,
});

test("forged guild metadata from a seller unrelated to the guild records nothing", async () => {
  const unowned = await harness();
  unowned.guild.ownerId = null;
  await unowned.send(checkout(undefined, { metadata: guildMeta({ seller_id: "seller_1" }) }));
  assert.equal(unowned.sales.size, 0);

  const forged = await harness();
  forged.users.set("intruder", { id: "intruder", stripeAccountId: "acct_intruder" });
  await forged.send(checkout(undefined, { metadata: guildMeta({ seller_id: "intruder" }) }, "acct_intruder"));
  assert.equal(forged.sales.size, 0);
});

test("a payment not created by the platform application records nothing", async () => {
  const h = await harness();
  h.setApplication(null);
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  assert.equal(h.sales.size, 0);

  const other = await harness();
  other.setApplication("ca_someone_else");
  await other.send(checkout());
  assert.equal(other.sales.size, 0);
});

test("a seller id from metadata is ignored unless it owns the paying Stripe account", async () => {
  const h = await harness();
  h.users.set("intruder", { id: "intruder", stripeAccountId: "acct_intruder" });
  await h.send(checkout(undefined, { metadata: guildMeta({ seller_id: "intruder" }) }));
  assert.equal(h.sales.get("pi_1").sellerId, "seller_1");

  const other = await harness();
  other.users.set("seller_1", { id: "seller_1", stripeAccountId: "acct_2" });
  await other.send(checkout(undefined, { metadata: guildMeta({ seller_id: "intruder" }) }));
  assert.equal(other.sales.size, 0);
});

test("ownership moving mid-checkout keeps a linked paid sale with its seller, and a linkless one needs the current payee", async () => {
  const h = await harness();
  h.guild.ownerId = "seller_2";
  h.guild.previousOwnerId = "seller_1";
  h.guild.ownerChangedAt = new Date(1_800_000_100 * 1000);
  h.users.set("seller_2", { id: "seller_2", stripeAccountId: "acct_2" });
  await h.send(checkout(undefined, { metadata: guildMeta({ seller_id: "seller_1" }) }));
  assert.equal(h.sales.size, 0);

  const late = await harness();
  late.guild.ownerId = "seller_2";
  late.guild.previousOwnerId = "seller_1";
  late.guild.ownerChangedAt = new Date(1_799_999_000 * 1000);
  await late.send(checkout(undefined, { metadata: guildMeta({ seller_id: "seller_1" }) }));
  assert.equal(late.sales.size, 0);

  const linked = await harness();
  linked.guild.ownerId = "seller_2";
  linked.payLinks.set("cs_1", {
    id: "pl_1", guildId: "guild_1", sellerId: "seller_1", productId: "product_1", discordUserId: "123456789012345678", codeId: null,
  });
  await linked.send(checkout(undefined, { metadata: guildMeta({ seller_id: "seller_1" }) }));
  assert.equal(linked.sales.get("pi_1").sellerId, "seller_1");
  assert.equal(linked.sales.get("pi_1").payLinkId, "pl_1");
});

test("the stored pay link, not the metadata, decides the product and buyer", async () => {
  const h = await harness();
  h.payLinks.set("cs_1", {
    id: "pl_1", guildId: "guild_1", sellerId: "seller_1", productId: "product_1", discordUserId: "111111111111111111", codeId: null,
  });
  await h.send(checkout(undefined, { metadata: guildMeta({ discord_user_id: "999999999999999999" }) }));
  assert.equal(h.sales.get("pi_1").discordUserId, "111111111111111111");

  const mismatch = await harness();
  mismatch.payLinks.set("cs_1", {
    id: "pl_1", guildId: "guild_other", sellerId: "seller_1", productId: "product_1", discordUserId: null, codeId: null,
  });
  await mismatch.send(checkout(undefined, { metadata: guildMeta() }));
  assert.equal(mismatch.sales.size, 0);
});

test("code products bind a code to the sale, and an empty pool is reported instead of lost", async () => {
  const h = await harness();
  h.product.useCodes = true;
  h.product.grantRoleId = null;
  h.product.deliveryMessage = null;
  h.codePool.push("KEY-1");
  const meta = guildMeta({ code_id: "pcode_1", pay_link_id: "pl_1" });
  await h.send(checkout(undefined, { metadata: meta }));
  assert.equal(h.created[0].deliveryError, "Assigning a code to this order.");
  assert.equal(h.sales.get("pi_1").deliveryCode, "KEY-1");
  assert.equal(h.sales.get("pi_1").deliveryError, null);
  assert.equal(h.sales.get("pi_1").delivered, false);
  assert.deepEqual(JSON.parse(JSON.stringify(h.claims[0])), { saleId: "sale_1", productId: "product_1", reservedCodeId: "pcode_1", holder: "pl_1" });

  const empty = await harness();
  empty.product.useCodes = true;
  await empty.send(checkout(undefined, { metadata: meta }));
  assert.match(empty.sales.get("pi_1").deliveryError, /Out of codes/);
  assert.ok(empty.notifications.some((args) => args[1] === "paymentFailed"));
});

test("a retried event finishes a code assignment the first attempt never reached", async () => {
  const h = await harness();
  h.product.useCodes = true;
  const meta = guildMeta({ code_id: "pcode_1", pay_link_id: "pl_1" });
  await h.send(checkout(undefined, { metadata: meta }));
  assert.match(h.sales.get("pi_1").deliveryError, /Out of codes/);
  h.codePool.push("KEY-2");
  await h.send(checkout(undefined, { metadata: meta }));
  assert.equal(h.sales.size, 1);
  assert.equal(h.sales.get("pi_1").deliveryCode, "KEY-2");
});

test("a retry repairs a code sale even without a code id, and resends it if it went out without one", async () => {
  const h = await harness();
  h.product.useCodes = true;
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  const sale = h.sales.get("pi_1");
  sale.deliveryError = null;
  sale.delivered = true;
  h.codePool.push("KEY-3");
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  assert.equal(sale.deliveryCode, "KEY-3");
  assert.equal(sale.delivered, false);
});

test("a sale over the per-buyer limit is held for the seller instead of delivered", async () => {
  const h = await harness();
  h.product.useCodes = true;
  h.product.perUserLimit = 1;
  h.saleCounts.owned = 1;
  h.codePool.push("KEY-4");
  await h.send(checkout(undefined, { metadata: guildMeta({ code_id: "pcode_1", pay_link_id: "pl_1" }) }));
  const sale = h.sales.get("pi_1");
  assert.match(sale.deliveryError, /per-buyer limit/);
  assert.equal(sale.deliveryCode, undefined);
  assert.equal(h.claims.length, 0);
  assert.ok(h.notifications.some((args) => args[1] === "paymentFailed"));
});

test("timed roles snapshot their duration on the sale", async () => {
  const h = await harness();
  h.product.roleDurationDays = 30;
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  assert.equal(h.sales.get("pi_1").roleDurationDays, 30);
});

test("refunding a role sale schedules removal even before it was marked delivered", async () => {
  const h = await harness();
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  const sale = h.sales.get("pi_1");
  sale.roleRemovedAt = null;
  assert.equal(sale.delivered, false);
  await h.send({ type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: true } } });
  assert.ok(sale.refundedAt);
  assert.ok(sale.roleExpiresAt instanceof Date);
});

test("refunding a timed role takes its unused days off the purchases stacked after it", async () => {
  const h = await harness();
  const day = 24 * 60 * 60 * 1000;
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  const first = h.sales.get("pi_1");
  const firstEnd = new Date(Date.now() + 20 * day);
  Object.assign(first, { delivered: true, roleRemovedAt: null, roleDurationDays: 30, roleExpiresAt: firstEnd });
  const laterEnd = new Date(firstEnd.getTime() + 30 * day);
  const later = {
    id: "sale_2", guildId: "guild_1", discordUserId: first.discordUserId, grantRoleId: "role_1",
    delivered: true, refundedAt: null, roleRemovedAt: null, roleExpiresAt: laterEnd,
  };
  h.sales.set("pi_2", later);
  await h.send({ type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: true } } });
  assert.ok(first.roleExpiresAt <= new Date());
  const shift = laterEnd.getTime() - later.roleExpiresAt.getTime();
  assert.ok(Math.abs(shift - 20 * day) < 5000);
});

test("refunding a delivered role sale schedules the role for removal", async () => {
  const h = await harness();
  await h.send(checkout(undefined, { metadata: guildMeta() }));
  const sale = h.sales.get("pi_1");
  sale.delivered = true;
  sale.roleRemovedAt = null;
  await h.send({ type: "charge.refunded", account: "acct_1", data: { object: { payment_intent: "pi_1", refunded: true } } });
  assert.ok(sale.refundedAt);
  assert.ok(sale.roleExpiresAt instanceof Date);
});

async function payLinkHarness(link) {
  const releases = [];
  const decrements = [];
  const prisma = {
    payLink: {
      findFirst: async ({ where }) => (where.status.in.includes(link.status) ? { ...link } : null),
      updateMany: async ({ where, data }) => {
        if (where.status && !where.status.in.includes(link.status)) return { count: 0 };
        if (where.discountReleased === false && link.discountReleased) return { count: 0 };
        Object.assign(link, data);
        return { count: 1 };
      },
    },
    discountCode: { updateMany: async (args) => { decrements.push(args); return { count: 1 }; } },
  };
  const mod = await loadModule("src/lib/pay-link.js", {
    "node:crypto": { randomBytes: () => Buffer.alloc(12) },
    "@/lib/prisma": { prisma },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => ({}), isStripeConfigured: () => false },
    "@/lib/product-codes": { releaseCode: async (holder) => releases.push(holder) },
  }, { Buffer });
  return { ...mod, link, releases, decrements };
}

test("canceling keeps the code and discount held; only Stripe's expiry releases them, once", async () => {
  const h = await payLinkHarness({ id: "pl_1", status: "PENDING", discountCodeId: "code_1", discountReleased: false });
  await h.markCheckout({ id: "pl_1" }, "CANCELED");
  assert.equal(h.link.status, "CANCELED");
  assert.equal(h.releases.length, 0);
  assert.equal(h.decrements.length, 0);

  await h.markCheckout({ sessionId: "cs_1" }, "EXPIRED");
  await h.markCheckout({ sessionId: "cs_1" }, "EXPIRED");
  assert.equal(h.link.status, "EXPIRED");
  assert.deepEqual(h.releases, ["pl_1"]);
  assert.equal(h.decrements.length, 1);
  assert.equal(h.decrements[0].where.usedCount.gt, 0);
});

test("pay links outlive the slowest delayed payment methods before they are pruned", async () => {
  const pruned = [];
  const mod = await loadModule("src/lib/pay-link.js", {
    "node:crypto": { randomBytes: () => Buffer.alloc(12) },
    "@/lib/prisma": { prisma: { payLink: {
      create: async () => ({ id: "pl_1" }),
      deleteMany: async (args) => { pruned.push(args); return { count: 0 }; },
    } } },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => ({}), isStripeConfigured: () => false },
    "@/lib/product-codes": { releaseCode: async () => {} },
  }, { Buffer });
  const before = Date.now();
  await mod.createPayLink({ id: "pl_1", url: "https://checkout.stripe.com/c/pay/cs_1", sessionId: "cs_1", expiresAt: Math.floor(before / 1000) + 3600 });
  assert.equal(pruned.length, 1);
  const cutoff = pruned[0].where.expiresAt.lt.getTime();
  assert.ok(before - cutoff >= 30 * 24 * 60 * 60 * 1000 - 1000);
  assert.ok(mod.PRUNE_GRACE_MS >= 30 * 24 * 60 * 60 * 1000);
});

test("a paid checkout never takes a code another live checkout holds", async () => {
  let bindWhere;
  const { claimCodeForSale } = await loadModule("src/lib/product-codes.js", {
    "@/lib/prisma": { prisma: { productCode: {
      findUnique: async ({ where }) => (where.saleId ? null : { code: "KEY" }),
      updateMany: async ({ where }) => { bindWhere ??= where; return { count: 0 }; },
      findFirst: async () => null,
    } } },
  });
  assert.equal(await claimCodeForSale({ saleId: "sale_1", productId: "p1", reservedCodeId: "pcode_1", holder: "pl_1" }), null);
  assert.equal(bindWhere.id, "pcode_1");
  assert.deepEqual(JSON.parse(JSON.stringify(bindWhere.OR.slice(0, 2))), [{ reservedBy: "pl_1" }, { reservedUntil: null }]);
  assert.ok(bindWhere.OR[2].reservedUntil.lt instanceof Date);
});

async function botCheckoutHarness({ links = [], owned = 0, limit = null, expireFails = false, stale = [], gate = null, appId = "ca_platform", handoverDuringCheckout = false, ownerDeleted = false, productChange = null, legal = null, invoices = undefined, useCodes = true, discount = null } = {}) {
  const reserved = [];
  const sessions = [];
  const expired = [];
  const marked = [];
  const released = [];
  const expiredOn = [];
  const owner = { id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null };
  let currentOwner = ownerDeleted ? { ...owner, deletedAt: new Date() } : owner;
  let productState = { id: "product_1", name: "Key", price: 10, currency: "PLN", active: true, useCodes, perUserLimit: limit, updatedAt: new Date(1000) };
  const prisma = {
    guild: { findUnique: async () => ({ owner: { ...currentOwner } }) },
    guildProduct: { findFirst: async () => ({
      ...productState,
      guild: { id: "guild_1", name: "G", owner: { ...owner } },
    }) },
    sale: { count: async () => owned, findMany: async () => [] },
    payLink: { findMany: async ({ where }) => (where.expiresAt?.lte ? stale : where.productId ? links : []) },
    user: { findUnique: async () => ({ stripeAccountId: "acct_1" }) },
    discountCode: { findFirst: async () => discount, updateMany: async () => ({ count: 1 }), update: async () => ({}) },
    $transaction: async (fn) => {
      if (!gate) return fn({ $executeRaw: async () => 1 });
      gate.active += 1;
      gate.peak = Math.max(gate.peak, gate.active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      try {
        return await fn({ $executeRaw: async () => 1 });
      } finally {
        gate.active -= 1;
      }
    },
  };
  const { POST } = await loadModule("src/app/api/bot/checkout/route.js", {
    "@/lib/role-subscription-checkout": { startRoleSubscriptionCheckout: async () => Response.json({ error: true }, { status: 500 }) },
    "@/lib/prisma": { prisma },
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/stripe": {
      isStripeConfigured: () => true,
      platformApplicationId: () => appId,
      getBaseUrl: () => "https://quickpay.example",
      getStripe: () => ({
        checkout: { sessions: {
          create: async (args, options) => {
            sessions.push(args);
            if (handoverDuringCheckout) currentOwner = { ...owner, id: "seller_2", stripeAccountId: "acct_2" };
            if (productChange) productState = { ...productState, ...productChange, updatedAt: new Date(2000) };
            return { id: "cs_new", url: "https://checkout.stripe.com/x", expires_at: 1, account: options?.stripeAccount };
          },
          expire: async (id, _params, options) => { if (expireFails) throw new Error("not open"); expired.push(id); expiredOn.push(options?.stripeAccount); },
          retrieve: async () => ({ status: "complete" }),
        } },
        ...(invoices === undefined ? {} : { accounts: { retrieve: async (id) => ({ id, metadata: invoices ? { quicksystems_buyer_invoices: "on" } : {} }) } }),
      }),
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/pay-link": {
      createPayLink: async ({ id }) => `https://quickpay.example/pay/${id}`,
      markCheckout: async (where, status) => marked.push([where.id, status]),
      newPayLinkId: () => "pl_new",
    },
    "@/lib/currencies": { toMinorUnits: (a) => a * 100, fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/guilds": { guildSellerState: async () => "ready" },
    "@/lib/product-codes": {
      reserveCode: async (...args) => { reserved.push(args); return "pcode_1"; },
      releaseCode: async (id) => { released.push(id); },
    },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/buyer-legal": { buyerLegalLinks: () => legal },
  });
  const call = async (body = {}) => {
    const response = await POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({
      guild_id: "guild_1", product_id: "product_1", discord_user_id: "123456789012345678", ...body,
    }) }));
    return { status: response.status, body: await response.json() };
  };
  return { call, reserved, sessions, expired, expiredOn, marked, released };
}

test("a product repriced, paused or deleted while its checkout is being created never hands out the old session", async () => {
  for (const change of [{ price: 12 }, { active: false }, { name: "Key v2" }]) {
    const h = await botCheckoutHarness({ productChange: change });
    const result = await h.call();
    assert.equal(result.status, 409, JSON.stringify(change));
    assert.match(result.body.message, /product changed/);
    assert.deepEqual(h.expired, ["cs_new"]);
    assert.deepEqual(h.marked, [["pl_new", "EXPIRED"]]);
  }
  const steady = await botCheckoutHarness();
  const ok = await steady.call();
  assert.equal(ok.status, 200);
  assert.equal(ok.body.pay_link_id, "pl_new");
  assert.deepEqual(steady.expired, []);
});

test("bot checkout reports the buyer legal links only when the legal documents are published", async () => {
  const off = await botCheckoutHarness();
  const plain = await off.call();
  assert.equal(plain.status, 200);
  assert.deepEqual(Object.keys(plain.body).sort(), ["error", "pay_link_id", "url"]);

  const legal = { terms: "https://quickpay.example/terms?lang=en", privacy: "https://quickpay.example/privacy?lang=en" };
  const fresh = await (await botCheckoutHarness({ legal })).call();
  assert.equal(fresh.body.pay_link_id, "pl_new");
  assert.deepEqual(fresh.body.legal, legal);

  const reused = await (await botCheckoutHarness({ legal, links: [{ id: "pl_old", sessionId: "cs_old", sellerId: "seller_1", discountCodeId: null }] })).call();
  assert.equal(reused.body.pay_link_id, "pl_old");
  assert.deepEqual(reused.body.legal, legal);

  const refused = await (await botCheckoutHarness({ legal, ownerDeleted: true })).call();
  assert.equal(refused.status, 409);
  assert.equal(refused.body.legal, undefined);
});

test("a checkout holding a use of a limited discount code closes after about 30 minutes, not Stripe's 24 hours", async () => {
  const soon = (expires) => expires > Date.now() / 1000 + 29 * 60 && expires < Date.now() / 1000 + 32 * 60;
  const limited = await botCheckoutHarness({ useCodes: false, discount: { id: "code_1", percentOff: 10, maxUses: 5, usedCount: 0 } });
  assert.equal((await limited.call({ code: "summer" })).status, 200);
  assert.ok(soon(limited.sessions[0].expires_at), "a held use of a limited code comes back within about 30 minutes");

  const unlimited = await botCheckoutHarness({ useCodes: false, discount: { id: "code_2", percentOff: 10, maxUses: null, usedCount: 0 } });
  assert.equal((await unlimited.call({ code: "summer" })).status, 200);
  assert.equal(unlimited.sessions[0].expires_at, undefined, "an unlimited code holds nothing, so the checkout keeps Stripe's default");

  const plain = await botCheckoutHarness({ useCodes: false });
  assert.equal((await plain.call()).status, 200);
  assert.equal(plain.sessions[0].expires_at, undefined);
});

test("a payee deleted while the buyer starts checkout gets no Stripe session", async () => {
  const h = await botCheckoutHarness({ ownerDeleted: true });
  const result = await h.call();
  assert.equal(result.status, 409);
  assert.equal(h.sessions.length, 0);
  assert.equal(h.reserved.length, 0);
});

test("selecting a product again reuses the buyer's open checkout instead of holding another code", async () => {
  const h = await botCheckoutHarness({ links: [{ id: "pl_old", sessionId: "cs_old", sellerId: "seller_1", discountCodeId: null }] });
  const { body } = await h.call();
  assert.equal(body.url, "https://quickpay.example/pay/pl_old");
  assert.equal(body.pay_link_id, "pl_old");
  assert.equal(h.reserved.length, 0);
  assert.equal(h.sessions.length, 0);
});

test("open checkouts count toward the per-buyer limit when they cannot be closed", async () => {
  const links = [{ id: "pl_old", sessionId: "cs_old", sellerId: "seller_1", discountCodeId: "code_other" }];
  const blocked = await botCheckoutHarness({ links, limit: 1, expireFails: true });
  const result = await blocked.call();
  assert.equal(result.status, 409);
  assert.equal(blocked.sessions.length, 0);

  const replaced = await botCheckoutHarness({ links, limit: 1 });
  const fresh = await replaced.call();
  assert.equal(fresh.body.pay_link_id, "pl_new");
  assert.deepEqual(replaced.expired, ["cs_old"]);
  assert.deepEqual(replaced.marked, [["pl_old", "EXPIRED"]]);
});

test("code products need a known buyer", async () => {
  const h = await botCheckoutHarness();
  assert.equal((await h.call({ discord_user_id: "nope" })).status, 422);
});

test("locked checkouts per instance stay below the connection pool size", async () => {
  const state = { active: 0, peak: 0 };
  const h = await botCheckoutHarness({ gate: state });
  const results = await Promise.all(
    Array.from({ length: 12 }, () => h.call())
  );
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(state.peak, 4);
});

test("abandoned checkouts past expiry give their code and discount back even without Stripe's expired event", async () => {
  const h = await botCheckoutHarness({ stale: [{ id: "pl_stale", sessionId: "cs_stale", sellerId: "seller_1" }] });
  await h.call();
  assert.ok(h.marked.some(([id, status]) => id === "pl_stale" && status === "EXPIRED"));
});

test("stale checkouts Stripe still considers open or complete are left alone", async () => {
  const h = await botCheckoutHarness({ stale: [{ id: "pl_async", sessionId: "cs_async", sellerId: "seller_1" }], expireFails: true });
  await h.call();
  assert.ok(!h.marked.some(([id]) => id === "pl_async"));
});

test("bot checkout refuses to start while the Connect application id is unset", async () => {
  const h = await botCheckoutHarness({ appId: null });
  const result = await h.call();
  assert.equal(result.status, 503);
  assert.equal(h.sessions.length, 0);
  assert.equal(h.reserved.length, 0);
});

test("a payout handover during checkout closes the old owner's session instead of handing out its link", async () => {
  const h = await botCheckoutHarness({ handoverDuringCheckout: true });
  const result = await h.call();
  assert.equal(result.status, 409);
  assert.equal(result.body.url, undefined);
  assert.equal(h.sessions.length, 1);
  assert.deepEqual(h.expired, ["cs_new"]);
  assert.deepEqual(h.expiredOn, ["acct_1"]);
  assert.ok(h.marked.some(([id, status]) => id === "pl_new" && status === "EXPIRED"));
});

test("sale events fail with 500 for a Stripe retry while the Connect application id is unset", async () => {
  for (const metadata of [{ website_id: "web_1" }, guildMeta()]) {
    const h = await harness();
    h.setPlatformApp(null);
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(" "));
    try {
      const response = await h.send(checkout("checkout.session.async_payment_succeeded", { metadata }));
      assert.equal(response.status, 500);
    } finally {
      console.error = original;
    }
    assert.equal(h.sales.size, 0);
    assert.equal(h.intents.length, 0);
    assert.ok(errors.some((line) => line.includes("STRIPE_CONNECT_APPLICATION_ID")));
  }
});

test("the platform application check accepts an expanded application object", async () => {
  const h = await harness();
  h.setApplication({ id: "ca_platform", object: "application" });
  await h.send(checkout());
  assert.equal(h.sales.size, 1);

  const other = await harness();
  other.setApplication({ id: "ca_other", object: "application" });
  await other.send(checkout());
  assert.equal(other.sales.size, 0);
});

test("a cancellation processed while Pro is being granted cannot leave the seller on Pro", async () => {
  const h = await harness();
  let reads = 0;
  h.subscriptions.set("sub_1", {
    id: "sub_1",
    customer: "cus_1",
    metadata: { userId: "user_1" },
    get status() {
      reads += 1;
      return reads <= 1 ? "active" : "canceled";
    },
  });
  await h.send(checkout(undefined, { mode: "subscription", subscription: "sub_1", metadata: { userId: "user_1", plan: "pro" } }, null));
  assert.equal(h.user.accountType, "BASIC");
  assert.equal(h.user.stripeSubscriptionId, "sub_1");
});

test("a seller who turned on buyer invoices gets an invoice, billing address and VAT ID on Discord checkouts, others keep the plain checkout", async () => {
  const on = await botCheckoutHarness({ invoices: true });
  assert.equal((await on.call()).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(on.sessions[0].invoice_creation)), { enabled: true, invoice_data: { metadata: { guild_id: "guild_1", product_id: "product_1" } } });
  assert.deepEqual(JSON.parse(JSON.stringify(on.sessions[0].tax_id_collection)), { enabled: true });
  assert.equal(on.sessions[0].billing_address_collection, "required");
  for (const invoices of [false, undefined]) {
    const off = await botCheckoutHarness({ invoices });
    assert.equal((await off.call()).status, 200);
    for (const key of ["invoice_creation", "tax_id_collection", "billing_address_collection"]) assert.equal(off.sessions[0][key], undefined, key);
  }
});

test("Discord codes follow the website rules: a start date, a last day, products and fixed amounts, with the old reply shape", async () => {
  const day = 86_400_000;
  const early = await botCheckoutHarness({ useCodes: false, discount: { id: "code_s", percentOff: 10, maxUses: null, usedCount: 0, startsAt: new Date(Date.now() + day) } });
  const refused = await early.call({ code: "summer" });
  assert.equal(refused.status, 422);
  assert.equal(refused.body.error, true);
  assert.equal(refused.body.message, "That code is not active yet.");
  assert.equal(refused.body.code_error, "not_started", "an extra field only; older bots read message");
  assert.equal(early.sessions.length, 0);

  const ended = await (await botCheckoutHarness({ useCodes: false, discount: { id: "code_e", percentOff: 10, maxUses: null, usedCount: 0, expiresAt: new Date(Date.now() - day) } })).call({ code: "summer" });
  assert.equal(ended.body.message, "That code has expired.");

  const elsewhere = await (await botCheckoutHarness({ useCodes: false, discount: { id: "code_p", percentOff: 10, maxUses: null, usedCount: 0, productIds: ["product_other"] } })).call({ code: "summer" });
  assert.equal(elsewhere.body.message, "That code does not apply to this product.");

  const started = await botCheckoutHarness({ useCodes: false, discount: { id: "code_a", kind: "amount", amountOff: 3, currency: "PLN", percentOff: 0, maxUses: null, usedCount: 0, startsAt: new Date(Date.now() - day), productIds: ["product_1"] } });
  const ok = await started.call({ code: "summer" });
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body).sort(), ["error", "pay_link_id", "url"], "the success reply keeps its fields");
  assert.equal(started.sessions[0].line_items[0].price_data.unit_amount, 700, "10.00 PLN minus a fixed 3.00");

  const percent = await botCheckoutHarness({ useCodes: false, discount: { id: "code_q", percentOff: 25, maxUses: null, usedCount: 0 } });
  await percent.call({ code: "summer" });
  assert.equal(percent.sessions[0].line_items[0].price_data.unit_amount, 750, "an old percent code prices as before");
});
