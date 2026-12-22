import assert from "node:assert/strict";
import { test } from "node:test";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

import { loadModule } from "./helpers.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));

function fakeStripe({ invoice, refunds }) {
  const notes = [];
  const keys = new Map();
  const stripe = {
    invoicePayments: { list: async () => ({ data: invoice ? [{ invoice }] : [] }) },
    invoices: { retrieve: async () => invoice },
    refunds: { list: async () => ({ data: refunds }) },
    // The charge as Stripe keeps it: succeeded and pending refunds count, failed and canceled ones do not.
    paymentIntents: {
      retrieve: async () => {
        const refundedMinor = refunds.filter((refund) => refund.status === "succeeded" || refund.status === "pending").reduce((sum, refund) => sum + refund.amount, 0);
        return { id: "pi_1", application: "ca_platform", latest_charge: { id: "ch_1", amount: 5000, amount_refunded: refundedMinor, refunded: refundedMinor >= 5000 } };
      },
    },
    creditNotes: {
      update: async (id, params) => Object.assign(notes.find((note) => note.id === id), params),
      list: async () => ({ data: notes }),
      create: async (params, options) => {
        if (keys.has(options.idempotencyKey)) return keys.get(options.idempotencyKey);
        const note = { id: `cn_${notes.length + 1}`, status: "issued", ...params, refunds: params.refunds.map((entry) => ({ refund: entry.refund, amount_refunded: entry.amount_refunded })), options };
        keys.set(options.idempotencyKey, note);
        notes.push(note);
        return note;
      },
    },
  };
  return { stripe, notes };
}

function fakePrisma(sale) {
  const prisma = {
    sale: {
      findUnique: async () => sale,
      updateMany: async ({ where, data }) => {
        if (where.refundedAt === null && sale.refundedAt) return { count: 0 };
        Object.assign(sale, data);
        return { count: 1 };
      },
      update: async ({ data }) => Object.assign(sale, data),
    },
    $transaction: async (run) => run(prisma),
    $executeRaw: async () => 0,
  };
  return prisma;
}

async function webhook(stripe, prisma, notified) {
  let event;
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma },
    "@/lib/stripe": {
      getStripe: () => stripe,
      isStripeConfigured: () => true,
      isWebhookConfigured: () => true,
      platformApplicationId: () => "ca_platform",
      constructWebhookEvent: () => event,
    },
    "@/lib/notify": { notifyGuild: async (...args) => notified.push(args) },
    "@/lib/deliver-webhook": { deliverWebhook: async () => ({ ok: true }) },
    "@/lib/pay-link": { markCheckout: async () => {}, releaseCheckout: async () => {} },
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/product-codes": { claimCodeForSale: async () => null, OUT_OF_CODES: "", CODE_PENDING: "", LIMIT_EXCEEDED: "" },
  }, { console });
  return async (next) => {
    event = next;
    return route.POST(new Request("https://quickpay.test/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };
}

const refunded = (account, refundedAll) => ({
  id: `evt_${refundedAll ? "full" : "partial"}`,
  type: "charge.refunded",
  account,
  created: Math.floor(Date.now() / 1000),
  data: { object: { id: "ch_1", payment_intent: "pi_1", refunded: refundedAll, amount: 5000, amount_refunded: refundedAll ? 5000 : 1000 } },
});

test("a partial refund made in the Stripe Dashboard gets its credit note and keeps the sale, then the full refund adds one more, once", async () => {
  const invoice = { id: "in_buyer", status: "paid", number: "S-0001" };
  const refunds = [{ id: "re_1", status: "succeeded", amount: 1000 }];
  const { stripe, notes } = fakeStripe({ invoice, refunds });
  const sale = { id: "sale_1", guildId: "g1", websiteId: null, itemName: "VIP", amount: 50, currency: "PLN", refundedAt: null, grantRoleId: null, seller: { stripeAccountId: "acct_seller" }, website: null };
  const notified = [];
  const send = await webhook(stripe, fakePrisma(sale), notified);

  assert.equal((await send(refunded("acct_seller", false))).status, 200);
  assert.equal(notes.length, 1);
  assert.deepEqual(plain(notes[0].refunds), [{ refund: "re_1", amount_refunded: 1000 }]);
  assert.equal(notes[0].amount, 1000);
  assert.equal(notes[0].memo, undefined);
  assert.deepEqual(plain(notes[0].options), { stripeAccount: "acct_seller", idempotencyKey: "credit-note:re_1" });
  assert.equal(sale.refundedAt, null);
  assert.equal(sale.refundedAmount, 10);
  assert.equal(notified.length, 0);

  assert.equal((await send(refunded("acct_seller", false))).status, 200);
  assert.equal(notes.length, 1);

  refunds.push({ id: "re_2", status: "succeeded", amount: 4000 });
  assert.equal((await send(refunded("acct_seller", true))).status, 200);
  assert.equal((await send(refunded("acct_seller", true))).status, 200);
  assert.deepEqual(notes.map((note) => note.amount), [1000, 4000]);
  assert.ok(sale.refundedAt);
  assert.equal(sale.refundedAmount, 50);
  assert.equal(notified.length, 1);
});

test("a partial refund on another seller's payment, or without a recorded sale, issues nothing", async () => {
  const invoice = { id: "in_buyer", status: "paid" };
  const { stripe, notes } = fakeStripe({ invoice, refunds: [{ id: "re_1", status: "succeeded", amount: 1000 }] });
  const sale = { id: "sale_1", refundedAt: null, seller: { stripeAccountId: "acct_owner" }, website: null };
  const send = await webhook(stripe, fakePrisma(sale), []);
  assert.equal((await send(refunded("acct_other", false))).status, 200);
  // A partial refund of a payment that is not quickpay's is acknowledged; one of quickpay's whose sale is not
  // recorded yet is answered with an error, so Stripe sends it again once the sale exists.
  stripe.paymentIntents = { retrieve: async () => ({ id: "pi_1", application: null }) };
  const none = await webhook(stripe, fakePrisma(null), []);
  assert.equal((await none(refunded("acct_owner", false))).status, 200);
  stripe.paymentIntents = { retrieve: async () => ({ id: "pi_1", application: "ca_platform" }) };
  stripe.checkout = { sessions: { list: async () => ({ data: [{ id: "cs_1", mode: "payment", metadata: { website_id: "web_1" } }] }) } };
  const early = await webhook(stripe, fakePrisma(null), []);
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal((await early(refunded("acct_owner", false))).status, 500, "an early partial refund of a quickpay payment is retried");
  } finally {
    console.error = quiet;
  }
  assert.equal(notes.length, 0);
});

test("a partial refund of a plan payment gets a credit note from the platform with the issuer and VAT exemption note", async () => {
  const invoice = { id: "in_plan", status: "paid", parent: { subscription_details: { metadata: { app: "quickpay" } } } };
  const { stripe, notes } = fakeStripe({ invoice, refunds: [{ id: "re_9", status: "succeeded", amount: 500 }] });
  const send = await webhook(stripe, fakePrisma(null), []);
  assert.equal((await send(refunded(null, false))).status, 200);
  assert.equal(notes.length, 1);
  assert.match(notes[0].memo, /^Wystawca \/ Issuer: Karolina Kotecka/);
  assert.match(notes[0].memo, /Zwolniony z VAT na podstawie art\. 113 ust\. 1 ustawy o VAT/);
  assert.deepEqual(plain(notes[0].options), { idempotencyKey: "credit-note:re_9" });

  const shopInvoice = { id: "in_shop", status: "paid", parent: { subscription_details: { metadata: { app: "quickshop" } } } };
  const other = fakeStripe({ invoice: shopInvoice, refunds: [{ id: "re_10", status: "succeeded", amount: 500 }] });
  const shopSend = await webhook(other.stripe, fakePrisma(null), []);
  assert.equal((await shopSend(refunded(null, false))).status, 200);
  assert.equal(other.notes.length, 0);
});
