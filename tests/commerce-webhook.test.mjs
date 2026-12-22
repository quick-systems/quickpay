import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const affiliates = await loadModule("src/lib/affiliates.js", { "@/lib/currencies": await loadModule("src/lib/currencies.js", {}, pure) }, pure);

async function harness() {
  const sales = [];
  const referrals = [];
  const holds = [{ id: "dred_1", discountCodeId: "code_1", sessionId: "cs_test_1", status: "held", saleId: null }];
  const codes = [{ id: "code_1", websiteId: "web_1", usedCount: 4 }];
  const affiliateRows = [
    { id: "aff_alex", sellerId: "seller_1", commissionPercent: "10" },
    { id: "aff_other", sellerId: "seller_2", commissionPercent: "50" },
  ];
  const users = [
    { id: "seller_1", email: "owner@seller.example" },
    { id: "user_alex", email: "alex.partner@gmail.com" },
  ];
  const accounts = [
    { userId: "seller_1", provider: "discord", providerAccountId: "111111111111111111" },
    { userId: "user_alex", provider: "discord", providerAccountId: "222222222222222222" },
  ];
  const webhooks = [];
  let event;
  let charge = { id: "ch_1", refunded: false, amount_refunded: 0 };

  const where = (row, filter) => Object.entries(filter).every(([key, value]) =>
    value === undefined ||
    (key === "NOT" ? !where(row, value) : value && typeof value === "object" && "lt" in value ? row[key] < value.lt : row[key] === value));
  const prisma = {
    sale: {
      findUnique: async ({ where: filter }) => {
        const sale = sales.find((row) => (filter.id ? row.id === filter.id : row.paymentIntentId === filter.paymentIntentId));
        if (!sale) return null;
        const referral = referrals.find((row) => row.saleId === sale.id);
        return { ...sale, seller: { stripeAccountId: "acct_1" }, website: { id: "web_1", webhookUrl: null, webhookSecret: null }, referral: referral ? { id: referral.id } : null };
      },
      create: async ({ data }) => {
        const sale = { id: `sale_${sales.length + 1}`, createdAt: new Date(), refundedAt: null, ...data };
        sales.push(sale);
        return sale;
      },
      updateMany: async ({ where: filter, data }) => {
        const sale = sales.find((row) => row.id === filter.id && row.refundedAt === null);
        if (!sale) return { count: 0 };
        Object.assign(sale, data);
        return { count: 1 };
      },
      update: async ({ where: filter, data }) => Object.assign(sales.find((row) => row.id === filter.id), data),
    },
    discountCode: {
      findFirst: async ({ where: filter }) => codes.find((row) => where(row, filter)) ?? null,
      update: async ({ where: filter, data }) => {
        const row = codes.find((item) => item.id === filter.id);
        row.usedCount += data.usedCount.increment;
        return row;
      },
    },
    discountRedemption: {
      updateMany: async ({ where: filter, data }) => {
        const matched = holds.filter((row) => where(row, filter));
        matched.forEach((row) => Object.assign(row, data));
        return { count: matched.length };
      },
    },
    affiliate: { findUnique: async ({ where: filter }) => affiliateRows.find((row) => row.id === filter.id) ?? null },
    user: { findMany: async ({ where: filter }) => users.filter((row) => filter.id.in.includes(row.id)) },
    account: { findMany: async ({ where: filter }) => accounts.filter((row) => filter.userId.in.includes(row.userId) && row.provider === filter.provider) },
    affiliateReferral: {
      create: async ({ data }) => {
        if (referrals.some((row) => row.saleId === data.saleId)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
        const row = { id: `aref_${referrals.length + 1}`, paidMinor: null, refundedMinor: 0, ...data };
        referrals.push(row);
        return { id: row.id };
      },
      updateMany: async ({ where: filter, data }) => {
        const matched = referrals.filter((row) => where(row, filter));
        matched.forEach((row) => Object.assign(row, data));
        return { count: matched.length };
      },
    },
    website: {
      findUnique: async () => ({ id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/hook", webhookSecret: "s", owner: { stripeAccountId: "acct_1" } }),
    },
    $transaction: async (run) => run(prisma),
    $executeRaw: async () => 0,
  };
  const stripe = {
    paymentIntents: { retrieve: async () => ({ application: "ca_platform", application_fee_amount: 40, latest_charge: { ...charge, disputed: false } }) },
    invoicePayments: { list: async () => ({ data: [] }) },
  };
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => "ca_platform",
      constructWebhookEvent: () => event,
    },
    "@/lib/role-subscription-sync": { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/deliver-webhook": { deliverWebhook: async (...args) => webhooks.push(args) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/product-codes": { claimCodeForSale: async () => null, OUT_OF_CODES: "x", CODE_PENDING: "y", LIMIT_EXCEEDED: "z" },
    "@/lib/plan-billing": { ACTIVE_SUBSCRIPTION: new Set(), planOfSubscription: () => null, subscriptionApp: () => null },
    "@/lib/issuer": { ensureIssuerFooter: async () => {}, issuerFooter: () => null },
    "@/lib/billing-documents": { creditRefunds: async () => {}, invoiceApp: () => null, paymentDocuments: async () => null, stripeDocumentUrl: () => null },
  });
  const send = (next) => {
    event = next;
    return route.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };
  return { sales, referrals, holds, codes, webhooks, send, setCharge: (value) => (charge = value) };
}

const META = {
  website_id: "web_1",
  button_id: "btn_a",
  button_name: "VIP",
  discount_code_id: "code_1",
  discount_code: "SUMMER",
  discount_minor: "200",
  list_minor: "1000",
  affiliate_id: "aff_alex",
  affiliate_source: "link",
  affiliate_percent: "12.5",
};

const completed = (meta = META, overrides = {}) => ({
  type: "checkout.session.completed",
  account: "acct_1",
  data: { object: { id: "cs_test_1", mode: "payment", payment_status: "paid", payment_intent: "pi_1", amount_total: 800, currency: "eur", metadata: meta, customer_details: { email: "buyer@example.com" }, ...overrides } },
});

test("a paid website checkout records the discount, uses the held code once and books the affiliate's commission", async () => {
  const h = await harness();
  assert.equal((await h.send(completed())).status, 200);
  assert.equal(h.sales.length, 1);
  assert.equal(h.sales[0].amount, 8);
  assert.equal(h.sales[0].discountCode, "SUMMER");
  assert.equal(h.sales[0].discountAmount, 2);
  assert.equal(h.codes[0].usedCount, 5);
  assert.deepEqual({ status: h.holds[0].status, saleId: h.holds[0].saleId }, { status: "used", saleId: "sale_1" });
  assert.equal(h.referrals.length, 1);
  const referral = h.referrals[0];
  assert.deepEqual(
    { affiliateId: referral.affiliateId, sellerId: referral.sellerId, source: referral.source, percent: referral.commissionPercent, amount: referral.amountMinor, refunded: referral.refundedMinor },
    { affiliateId: "aff_alex", sellerId: "seller_1", source: "link", percent: 12.5, amount: 800, refunded: 0 }
  );
  assert.equal(affiliates.commissionMinor(referral), 100);
  assert.equal(h.webhooks[0][3].discount_code, "SUMMER");

  await h.send(completed());
  assert.equal(h.sales.length, 1, "a repeated event records nothing twice");
  assert.equal(h.codes[0].usedCount, 5);
  assert.equal(h.referrals.length, 1);
});

// Stripe's charge moves first and the event follows, as in production; the webhook reads the charge, not the event.
const refundEvent = (h, refunded, minor) => {
  h.setCharge({ id: "ch_1", amount: 800, refunded, amount_refunded: minor });
  return h.send({ type: "charge.refunded", account: "acct_1", data: { object: { id: "ch_1", payment_intent: "pi_1", refunded, amount_refunded: minor } } });
};

test("refunds lower the commission as they happen and a full refund cancels it", async () => {
  const h = await harness();
  await h.send(completed());
  await refundEvent(h, false, 300);
  assert.equal(h.referrals[0].refundedMinor, 300);
  assert.equal(affiliates.commissionMinor(h.referrals[0]), 63);
  assert.equal(h.sales[0].refundedAt, null, "a partial refund does not mark the sale refunded");
  await refundEvent(h, true, 800);
  assert.equal(affiliates.commissionMinor(h.referrals[0]), 0);
  assert.ok(h.sales[0].refundedAt);
});

test("refund events that arrive late or out of order never bring commission back", async () => {
  const h = await harness();
  await h.send(completed());
  const stale = (refunded, minor) => h.send({ type: "charge.refunded", account: "acct_1", data: { object: { id: "ch_1", payment_intent: "pi_1", refunded, amount_refunded: minor } } });
  await refundEvent(h, false, 500);
  await stale(false, 300);
  assert.equal(h.referrals[0].refundedMinor, 500, "an older partial refund does not lower the refunded total");
  await refundEvent(h, true, 800);
  assert.equal(affiliates.commissionMinor(h.referrals[0]), 0);
  await stale(false, 300);
  assert.equal(h.referrals[0].refundedMinor, 800);
  assert.equal(affiliates.commissionMinor(h.referrals[0]), 0, "a stale partial refund after the full one keeps the commission at zero");
});

test("a partial refund that fails gives the commission back; the stale event that announced it does not take it again", async () => {
  const h = await harness();
  await h.send(completed());
  await refundEvent(h, false, 300);
  assert.equal(h.referrals[0].refundedMinor, 300);
  h.setCharge({ id: "ch_1", amount: 800, refunded: false, amount_refunded: 0 });
  await h.send({ type: "refund.failed", account: "acct_1", data: { object: { id: "re_1", object: "refund", payment_intent: "pi_1", charge: "ch_1", amount: 300, status: "failed", failure_reason: "expired_or_canceled_card" } } });
  assert.equal(h.referrals[0].refundedMinor, 0);
  assert.equal(affiliates.commissionMinor(h.referrals[0]), 100);
  await h.send({ type: "charge.refunded", account: "acct_1", data: { object: { id: "ch_1", payment_intent: "pi_1", refunded: false, amount_refunded: 300 } } });
  assert.equal(h.referrals[0].refundedMinor, 0, "Stripe retrying the old charge.refunded does not count the failed refund again");
  assert.equal(h.sales[0].refundedAmount, null);
});

test("an affiliate of another seller is never credited, and a checkout without a code or affiliate stays as before", async () => {
  const h = await harness();
  await h.send(completed({ ...META, affiliate_id: "aff_other" }));
  assert.equal(h.referrals.length, 0);

  const plain = await harness();
  await plain.send(completed({ website_id: "web_1", button_id: "btn_a", button_name: "VIP" }, { amount_total: 1000 }));
  assert.equal(plain.sales[0].discountCode, undefined);
  assert.equal(plain.codes[0].usedCount, 4);
  assert.equal(plain.holds[0].status, "held");
  assert.equal(plain.webhooks[0][3].discount_code, undefined, "the webhook payload only gains the field when a code was used");
});

test("an expired or failed website checkout gives its held code use back, once", async () => {
  const h = await harness();
  const expired = { type: "checkout.session.expired", account: "acct_1", data: { object: { id: "cs_test_1", metadata: META } } };
  await h.send(expired);
  assert.equal(h.holds[0].status, "released");
  await h.send(expired);
  assert.equal(h.holds[0].status, "released");

  const failed = await harness();
  await failed.send({ type: "checkout.session.async_payment_failed", account: "acct_1", data: { object: { id: "cs_test_1", metadata: META } } });
  assert.equal(failed.holds[0].status, "released");

  const slow = await harness();
  await slow.send(completed(META, { payment_status: "unpaid" }));
  assert.equal(slow.sales.length, 0);
  assert.equal(slow.holds[0].status, "held");
  assert.ok(slow.holds[0].expiresAt > new Date(Date.now() + 13 * 24 * 60 * 60 * 1000), "a delayed payment keeps its use held for two weeks");
});
