import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, storedSecretModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

// Refunds that stay pending, succeed, fail or are canceled, as Stripe reports them to the Connect webhook. The fake
// Stripe below keeps each charge's refunds; the charge it returns counts succeeded and pending refunds in
// amount_refunded, like Stripe. Events are built the way the live endpoint (API version 2022-08-01) and the pinned
// SDK version send them, and are delivered late, twice or out of order on purpose.

const CODES = {
  OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
  CODE_PENDING: "Assigning a code to this order.",
  LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
};
const BUYER = "123456789012345678";
const DAY = 24 * 60 * 60 * 1000;
const unix = () => Math.floor(Date.now() / 1000);
const plain = (value) => JSON.parse(JSON.stringify(value));
const LIVE = new Set(["succeeded", "pending"]);

const SALE_DEFAULTS = {
  refundedAt: null,
  refundedAmount: null,
  delivered: true,
  deliveredAt: new Date(Date.now() - DAY),
  deliveryCode: null,
  deliveryError: null,
  deliveryAttempts: 0,
  grantRoleId: null,
  roleDurationDays: null,
  roleExpiresAt: null,
  roleRemovedAt: null,
  roleGranted: true,
  roleSubscriptionId: null,
  disputeId: null,
  disputeClosedAt: null,
  disputeOutcome: null,
  productId: null,
  payLinkId: null,
  referralId: null,
  websiteId: null,
  guildId: null,
  discordUserId: null,
  customerEmail: "buyer@example.test",
};

async function world({ sales = [], referrals = [], invoices = new Map(), products = [], webhookSecret = "s" } = {}) {
  const db = memoryPrisma(
    {
      user: [{ id: "seller_1", stripeAccountId: "acct_1" }],
      website: [{ id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/hook", webhookSecret }],
      sale: sales.map((sale) => ({ ...SALE_DEFAULTS, sellerId: "seller_1", currency: "PLN", ...sale })),
      affiliateReferral: referrals,
      guildProduct: products,
    },
    {
      sale: { seller: ["user", "sellerId"], website: ["website", "websiteId"], referral: ["affiliateReferral", "referralId"] },
      website: { owner: ["user", "ownerId"] },
    }
  );
  const charges = new Map();
  const notes = [];
  const notified = [];
  const webhooks = [];
  const claims = [];
  const codes = [];
  const calls = [];

  const chargeView = (charge) => {
    if (!charge) return null;
    const refunded = charge.refunds.filter((refund) => LIVE.has(refund.status)).reduce((sum, refund) => sum + refund.amount, 0);
    return { id: charge.id, object: "charge", payment_intent: charge.pi, amount: charge.amount, amount_refunded: refunded, refunded: refunded >= charge.amount, disputed: false };
  };
  const stripe = {
    paymentIntents: {
      retrieve: async (id, params, options) => {
        calls.push(["paymentIntents.retrieve", id, options?.stripeAccount]);
        const charge = charges.get(id);
        return { id, application: "ca_platform", application_fee_amount: 50, latest_charge: chargeView(charge) };
      },
    },
    charges: {
      retrieve: async (id, params, options) => {
        calls.push(["charges.retrieve", id, options?.stripeAccount]);
        return chargeView([...charges.values()].find((charge) => charge.id === id));
      },
    },
    refunds: { list: async ({ payment_intent: pi }) => ({ data: (charges.get(pi)?.refunds ?? []).map((refund) => ({ ...refund })) }) },
    invoicePayments: {
      list: async (params) => {
        const invoice = invoices.get(params.payment?.payment_intent);
        return { data: invoice ? [{ invoice }] : [] };
      },
    },
    invoices: { retrieve: async (id) => [...invoices.values()].find((invoice) => invoice.id === id) ?? null },
    creditNotes: {
      list: async ({ invoice }) => ({ data: notes.filter((note) => note.invoice === invoice).map((note) => structuredClone(note)) }),
      create: async (params, options) => {
        const known = notes.find((note) => note.key === options.idempotencyKey);
        if (known) return known;
        const note = { id: `cn_${notes.length + 1}`, status: "issued", ...structuredClone(params), key: options.idempotencyKey };
        notes.push(note);
        return note;
      },
      update: async (id, params) => {
        calls.push(["creditNotes.update", id, params]);
        const note = notes.find((candidate) => candidate.id === id);
        note.metadata = { ...note.metadata, ...params.metadata };
        return note;
      },
      voidCreditNote: async () => {
        throw new Error("a credit note of a paid invoice cannot be voided");
      },
    },
    checkout: { sessions: { list: async () => ({ data: [{ id: "cs_1", mode: "payment", metadata: { website_id: "web_1" } }] }) } },
    disputes: { list: async () => ({ data: [] }) },
  };

  const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma: db.prisma }, "@/lib/product-codes": CODES });
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => "ca_platform",
      constructWebhookEvent: (payload) => JSON.parse(payload),
    },
    "@/lib/role-subscription-sync": { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false },
    "@/lib/notify": { notifyGuild: async (...args) => notified.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => webhooks.push(args) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/deliveries": deliveries,
    "@/lib/product-codes": {
      ...CODES,
      claimCodeForSale: async (args) => {
        claims.push(args);
        return codes.shift() ?? null;
      },
    },
    "@/lib/plan-billing": { ACTIVE_SUBSCRIPTION: new Set(), planOfSubscription: () => null, subscriptionApp: () => null },
    "@/lib/issuer": { ensureIssuerFooter: async () => {}, issuerFooter: () => null },
  }, { Intl, Math, JSON, URL });

  const post = (event) =>
    route.POST(new Request("https://quickpay.test/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ id: `evt_${Math.random().toString(36).slice(2)}`, created: unix(), account: "acct_1", ...event }),
    }));

  const pay = (pi, amount) => {
    charges.set(pi, { id: `ch_${pi}`, pi, amount, refunds: [] });
  };
  // Stripe makes a refund and changes its status first; the events about it follow, maybe much later.
  const refund = (pi, id, amount, status = "succeeded") => {
    const record = { id, object: "refund", amount, charge: `ch_${pi}`, payment_intent: pi, status, created: unix() };
    charges.get(pi).refunds.push(record);
    return record;
  };
  const setStatus = (pi, id, status) => {
    const record = charges.get(pi).refunds.find((candidate) => candidate.id === id);
    record.status = status;
    if (status === "failed" || status === "canceled") record.failure_reason = status === "canceled" ? "merchant_request" : "expired_or_canceled_card";
    return record;
  };

  // charge.refunded, as the 2022-08-01 endpoint renders it (the charge's refunds embedded) or as the pinned version does.
  const chargeRefunded = (pi, { shape = "2022-08-01", snapshot = null } = {}) => {
    const charge = snapshot ?? chargeView(charges.get(pi));
    const object = shape === "2022-08-01"
      ? { ...charge, refunds: { object: "list", data: charges.get(pi).refunds.map((entry) => ({ ...entry })), has_more: false } }
      : { ...charge };
    return post({ type: "charge.refunded", api_version: shape, data: { object } });
  };
  const snapshot = (pi) => chargeView(charges.get(pi));
  const refundEvent = (type, record, { shape = "2026-06-24.dahlia", withoutIntent = false } = {}) => {
    const object = { ...record, ...(withoutIntent ? { payment_intent: null } : {}) };
    return post({ type, api_version: shape, data: { object } });
  };

  const sale = (id) => db.tables.sale.find((row) => row.id === id);
  return { db, stripe, notes, notified, webhooks, claims, codes, calls, post, pay, refund, setStatus, chargeRefunded, snapshot, refundEvent, sale };
}

const websiteSale = (overrides = {}) => ({ id: "sale_w", websiteId: "web_1", itemName: "Pack", amount: 8, paymentIntentId: "pi_w", ...overrides });
const roleSale = (overrides = {}) => ({
  id: "sale_r",
  guildId: "guild_1",
  discordUserId: BUYER,
  grantRoleId: "role_1",
  itemName: "VIP",
  amount: 25,
  paymentIntentId: "pi_r",
  ...overrides,
});
const titles = (w) => w.notified.map((args) => args[2].title);
const events = (w) => w.webhooks.map((args) => args[2]);

test("pending then succeeded: the refund counts from when it is made, and refund events alone record it", async () => {
  const w = await world({ sales: [websiteSale()] });
  w.pay("pi_w", 800);
  const record = w.refund("pi_w", "re_1", 800, "pending");
  assert.equal((await w.refundEvent("refund.created", record)).status, 200);
  assert.ok(w.sale("sale_w").refundedAt, "a pending full refund marks the sale refunded, as charge.refunded always did");
  assert.equal(Number(w.sale("sale_w").refundedAmount), 8);

  w.setStatus("pi_w", "re_1", "succeeded");
  assert.equal((await w.refundEvent("refund.updated", record)).status, 200);
  assert.equal((await w.chargeRefunded("pi_w")).status, 200);
  assert.ok(w.sale("sale_w").refundedAt);
  assert.deepEqual(events(w), ["payment.refunded"], "the website hears about the refund once");
});

test("pending then failed: the sale counts as paid again and the website is told", async () => {
  const w = await world({ sales: [websiteSale()] });
  w.pay("pi_w", 800);
  w.refund("pi_w", "re_1", 800, "pending");
  await w.chargeRefunded("pi_w");
  assert.ok(w.sale("sale_w").refundedAt);

  const failed = w.setStatus("pi_w", "re_1", "failed");
  assert.equal((await w.refundEvent("refund.failed", failed)).status, 200);
  assert.equal(w.sale("sale_w").refundedAt, null);
  assert.equal(w.sale("sale_w").refundedAmount, null);
  assert.deepEqual(events(w), ["payment.refunded", "payment.refund_failed"]);
  const [, , , payload, delivery] = w.webhooks[1];
  assert.equal(payload.refunded_amount, 0);
  assert.equal(payload.payment_intent, "pi_w");
  assert.notEqual(delivery.dedupeKey, w.webhooks[0][4].dedupeKey);
});

test("a canceled refund is undone like a failed one", async () => {
  const w = await world({ sales: [websiteSale()] });
  w.pay("pi_w", 800);
  const record = w.refund("pi_w", "re_1", 800, "pending");
  await w.chargeRefunded("pi_w", { shape: "2026-06-24.dahlia" });
  assert.ok(w.sale("sale_w").refundedAt);
  w.setStatus("pi_w", "re_1", "canceled");
  assert.equal((await w.refundEvent("refund.updated", record)).status, 200);
  assert.equal(w.sale("sale_w").refundedAt, null);
  assert.deepEqual(events(w), ["payment.refunded", "payment.refund_failed"]);
});

test("partial plus partial adds up from Stripe's charge, whichever events arrive", async () => {
  const w = await world({
    sales: [websiteSale({ referralId: "aref_1" })],
    referrals: [{ id: "aref_1", saleId: "sale_w", amountMinor: 800, refundedMinor: 0, commissionPercent: 10 }],
  });
  w.pay("pi_w", 800);
  w.refund("pi_w", "re_1", 300);
  await w.chargeRefunded("pi_w");
  const second = w.refund("pi_w", "re_2", 200);
  // charge.refunded for the second refund is still being retried; refund.created is here first.
  await w.refundEvent("refund.created", second);
  assert.equal(Number(w.sale("sale_w").refundedAmount), 5);
  assert.equal(w.db.tables.affiliateReferral[0].refundedMinor, 500);
  await w.chargeRefunded("pi_w");
  assert.equal(Number(w.sale("sale_w").refundedAmount), 5);
  assert.equal(w.sale("sale_w").refundedAt, null, "partial refunds never mark the sale refunded");
  assert.deepEqual(events(w), []);
});

test("partial then failed: the failed part stops counting for goals, tips and commission", async () => {
  const w = await world({
    sales: [websiteSale({ referralId: "aref_1" })],
    referrals: [{ id: "aref_1", saleId: "sale_w", amountMinor: 800, refundedMinor: 0, commissionPercent: 10 }],
  });
  w.pay("pi_w", 800);
  w.refund("pi_w", "re_1", 300);
  const second = w.refund("pi_w", "re_2", 200, "pending");
  await w.chargeRefunded("pi_w");
  assert.equal(Number(w.sale("sale_w").refundedAmount), 5);
  assert.equal(w.db.tables.affiliateReferral[0].refundedMinor, 500);

  await w.refundEvent("refund.failed", w.setStatus("pi_w", "re_2", "failed"));
  assert.equal(Number(w.sale("sale_w").refundedAmount), 3);
  assert.equal(w.db.tables.affiliateReferral[0].refundedMinor, 300);
  assert.equal(w.sale("sale_w").refundedAt, null);
  assert.deepEqual(events(w), [], "a partial refund failing is not a change the website was told about");
  assert.equal(second.id, "re_2");
});

test("full refund then failed: a permanent role the bot has not removed yet stays, and the seller is told", async () => {
  const w = await world({ sales: [roleSale()] });
  w.pay("pi_r", 2500);
  w.refund("pi_r", "re_1", 2500);
  await w.chargeRefunded("pi_r");
  const refunded = w.sale("sale_r");
  assert.ok(refunded.refundedAt);
  assert.ok(refunded.roleExpiresAt instanceof Date, "the refund schedules the role for removal");

  await w.refundEvent("refund.failed", w.setStatus("pi_r", "re_1", "failed"));
  const sale = w.sale("sale_r");
  assert.equal(sale.refundedAt, null);
  assert.equal(sale.refundedAmount, null);
  assert.equal(sale.roleExpiresAt, null, "the permanent role is no longer scheduled for removal");
  assert.equal(sale.roleRemovedAt, null);
  assert.deepEqual(titles(w), ["Refund issued", "Refund failed"]);
  assert.match(w.notified[1][2].description, /stays with the buyer/);
  assert.equal(w.notified[1][1], "refund");
});

test("full refund then failed: a timed role already removed is not handed back, nothing is delivered again", async () => {
  const end = new Date(Date.now() + 10 * DAY);
  const w = await world({ sales: [roleSale({ roleDurationDays: 30, roleExpiresAt: end, deliveryCode: "CODE-1", deliveryMessage: "hi" })] });
  w.pay("pi_r", 2500);
  w.refund("pi_r", "re_1", 2500);
  await w.chargeRefunded("pi_r");
  // The bot removed the role after the refund.
  w.sale("sale_r").roleRemovedAt = new Date();
  const before = plain(w.sale("sale_r"));

  await w.refundEvent("refund.failed", w.setStatus("pi_r", "re_1", "failed"));
  const sale = w.sale("sale_r");
  assert.equal(sale.refundedAt, null);
  assert.equal(sale.delivered, true, "the order is not queued for delivery again");
  assert.equal(sale.deliveryCode, "CODE-1");
  assert.deepEqual(plain(sale.roleExpiresAt), before.roleExpiresAt);
  assert.deepEqual(plain(sale.roleRemovedAt), before.roleRemovedAt);
  assert.equal(w.claims.length, 0, "no code is claimed");
  assert.match(w.notified.at(-1)[2].description, /not handed back automatically/);
});

test("full refund then failed: an order never delivered is delivered as usual, with its one code", async () => {
  const w = await world({
    sales: [roleSale({ delivered: false, deliveredAt: null, productId: "product_1", payLinkId: "pl_1", refundedAt: new Date(), refundedAmount: 25 })],
    products: [{ id: "product_1", useCodes: true }],
  });
  w.pay("pi_r", 2500);
  w.refund("pi_r", "re_1", 2500, "pending");
  // Recorded as refunded already; the refund ended the role it had not handed out.
  Object.assign(w.sale("sale_r"), { roleExpiresAt: new Date(), roleRemovedAt: new Date() });
  w.codes.push("CODE-NEW");

  const failed = w.setStatus("pi_r", "re_1", "failed");
  await w.refundEvent("refund.failed", failed);
  await w.refundEvent("refund.failed", failed);
  const sale = w.sale("sale_r");
  assert.equal(sale.refundedAt, null);
  assert.equal(sale.roleExpiresAt, null);
  assert.equal(sale.roleRemovedAt, null);
  assert.equal(sale.deliveryCode, "CODE-NEW");
  assert.equal(sale.deliveryError, null);
  assert.equal(sale.delivered, false, "the bot picks it up as a first delivery");
  assert.equal(w.claims.length, 1, "the duplicate event claims nothing more");
  assert.deepEqual(plain(w.claims[0]), { saleId: "sale_r", productId: "product_1", reservedCodeId: null, holder: "pl_1" });
});

test("duplicate events change a sale once and notify once", async () => {
  const w = await world({ sales: [roleSale()] });
  w.pay("pi_r", 2500);
  const record = w.refund("pi_r", "re_1", 2500);
  await w.chargeRefunded("pi_r");
  await w.chargeRefunded("pi_r");
  await w.refundEvent("refund.created", record);
  const failed = w.setStatus("pi_r", "re_1", "failed");
  for (let i = 0; i < 3; i += 1) assert.equal((await w.refundEvent("refund.failed", failed)).status, 200);
  await w.refundEvent("refund.updated", failed);
  assert.deepEqual(titles(w), ["Refund issued", "Refund failed"]);
  assert.equal(w.sale("sale_r").refundedAt, null);
});

test("out of order: refund.failed before the refund's own events, then a stale charge.refunded, records nothing", async () => {
  const w = await world({ sales: [websiteSale()] });
  w.pay("pi_w", 800);
  const record = w.refund("pi_w", "re_1", 800, "pending");
  const stale = w.snapshot("pi_w");
  const failed = w.setStatus("pi_w", "re_1", "failed");

  assert.equal((await w.refundEvent("refund.failed", failed)).status, 200);
  assert.equal((await w.refundEvent("refund.created", { ...record, status: "pending" })).status, 200);
  assert.equal((await w.chargeRefunded("pi_w", { snapshot: stale })).status, 200);
  assert.equal(stale.refunded, true, "the late event still says the charge is refunded");
  assert.equal(w.sale("sale_w").refundedAt, null);
  assert.equal(w.sale("sale_w").refundedAmount, null);
  assert.deepEqual(events(w), []);
});

test("both payload shapes: the 2022-08-01 charge.refund.updated and a pinned-version refund without its payment intent", async () => {
  const w = await world({ sales: [websiteSale(), roleSale()] });
  w.pay("pi_w", 800);
  w.pay("pi_r", 2500);
  w.refund("pi_w", "re_w", 800, "pending");
  w.refund("pi_r", "re_r", 2500, "pending");
  await w.chargeRefunded("pi_w", { shape: "2022-08-01" });
  await w.chargeRefunded("pi_r", { shape: "2026-06-24.dahlia" });
  assert.ok(w.sale("sale_w").refundedAt);
  assert.ok(w.sale("sale_r").refundedAt);

  const oldShape = w.setStatus("pi_w", "re_w", "failed");
  assert.equal((await w.refundEvent("charge.refund.updated", oldShape, { shape: "2022-08-01" })).status, 200);
  assert.equal(w.sale("sale_w").refundedAt, null);

  const newShape = w.setStatus("pi_r", "re_r", "failed");
  assert.equal((await w.refundEvent("refund.failed", newShape, { withoutIntent: true })).status, 200);
  assert.equal(w.sale("sale_r").refundedAt, null);
  assert.ok(w.calls.some(([name, id, account]) => name === "charges.retrieve" && id === "ch_pi_r" && account === "acct_1"));
});

test("a refund event for another seller's sale, or a failed refund of a sale not recorded yet, changes nothing", async () => {
  const w = await world({ sales: [websiteSale({ refundedAt: new Date(), refundedAmount: 8 })] });
  w.pay("pi_w", 800);
  const record = w.refund("pi_w", "re_1", 800, "failed");
  assert.equal((await w.post({ type: "refund.failed", account: "acct_other", data: { object: record } })).status, 200);
  assert.ok(w.sale("sale_w").refundedAt, "only the seller's own account can undo its refund");

  w.pay("pi_new", 500);
  const early = w.refund("pi_new", "re_9", 500, "failed");
  assert.equal((await w.refundEvent("refund.failed", early)).status, 200, "nothing to wait for: the sale is recorded from the charge as it is then");
  const live = w.refund("pi_new", "re_10", 500, "succeeded");
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal((await w.refundEvent("refund.created", live)).status, 500, "a live refund of a quickpay sale not recorded yet is retried");
  } finally {
    console.error = quiet;
  }
});

test("a credit note issued for a refund that then fails stays issued, is marked once and is not issued again", async () => {
  const invoices = new Map([["pi_w", { id: "in_1", status: "paid" }]]);
  const w = await world({ sales: [websiteSale()], invoices });
  w.pay("pi_w", 800);
  w.refund("pi_w", "re_1", 300, "pending");
  await w.chargeRefunded("pi_w");
  assert.equal(w.notes.length, 1);

  const failed = w.setStatus("pi_w", "re_1", "failed");
  await w.refundEvent("refund.failed", failed);
  await w.refundEvent("refund.failed", failed);
  assert.equal(w.notes.length, 1);
  assert.equal(w.notes[0].status, "issued", "a paid invoice's credit note cannot be voided, so it is kept");
  assert.deepEqual(plain(w.notes[0].metadata), { refund: "re_1", quicksystems_refund_failed: "failed" });
  assert.equal(w.calls.filter(([name]) => name === "creditNotes.update").length, 1);

  w.refund("pi_w", "re_2", 300);
  await w.chargeRefunded("pi_w");
  assert.deepEqual(w.notes.map((note) => note.refunds[0].refund), ["re_1", "re_2"], "the new refund gets its own note");
  assert.equal(Number(w.sale("sale_w").refundedAmount), 3);
});

test("a sale whose refund failed can be refunded again from quickpay under a new idempotency key", async () => {
  const keys = [];
  const refundsOf = [];
  const stripe = {
    paymentIntents: { retrieve: async (id) => ({ id, latest_charge: { id: "ch_1", application_fee: null } }) },
    refunds: {
      list: async () => ({ data: refundsOf }),
      create: async (params, options) => {
        keys.push(options.idempotencyKey);
        return { id: `re_${keys.length}`, status: "pending" };
      },
    },
    invoicePayments: { list: async () => ({ data: [] }) },
  };
  const sale = { id: "sale_1", amount: 10, paymentIntentId: "pi_1", refundedAt: null };
  const route = await loadModule("src/app/api/sales/[id]/refund/route.js", {
    "@/lib/prisma": { prisma: { sale: { findFirst: async () => sale }, user: { findUnique: async () => ({ stripeAccountId: "acct_1" }) } } },
    "@/lib/workspace": { apiWorkspace: async () => ({ userId: "seller_1", sellerId: "seller_1", own: true }), recordTeamEvent: async () => {} },
    "@/lib/api": { ok: (body) => Response.json(body), fail: (message, status) => Response.json({ error: true, message }, { status }) },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true },
    "@/lib/refunds": await loadModule("src/lib/refunds.js", {}),
  });
  const call = () => route.POST(new Request("https://quickpay.test", { method: "POST" }), { params: Promise.resolve({ id: "sale_1" }) });
  assert.equal((await call()).status, 200);
  refundsOf.push({ id: "re_1", status: "failed" });
  assert.equal((await call()).status, 200);
  assert.deepEqual(keys, ["sale-refund-sale_1", "sale-refund-sale_1:after-1"]);
});

test("a website whose signing secret is sealed gets every refund event signed with the opened secret", async () => {
  const sealed = (await storedSecretModule()).sealSecret("websiteWebhookSecret", "web_1", "whsec_plain");
  assert.match(sealed, /^sec1:/);
  const w = await world({ sales: [websiteSale()], webhookSecret: sealed });
  w.pay("pi_w", 800);
  w.refund("pi_w", "re_1", 800, "pending");
  await w.chargeRefunded("pi_w");
  const failed = w.setStatus("pi_w", "re_1", "failed");
  assert.equal((await w.refundEvent("refund.failed", failed)).status, 200);
  assert.deepEqual(events(w), ["payment.refunded", "payment.refund_failed"]);
  assert.deepEqual(w.webhooks.map((args) => args[1]), ["whsec_plain", "whsec_plain"]);
});
