import assert from "node:assert/strict";
import { test } from "node:test";

import { checkoutThemeModule, loadModule, workspaceFromSession } from "./helpers.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const docs = await loadModule("src/lib/billing-documents.js", {}, { URL, Intl, Math, JSON });

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

test("plan checkouts collect the billing address with an optional company name and tax ID, and never turn on Stripe Tax", async () => {
  const billing = await loadModule("src/lib/plan-billing.js", {});
  const params = plain(billing.planCheckoutParams({ plan: "NETWORK", price: "price_net", customer: "cus_1", userId: "user_1", app: "quickpay", successUrl: "https://a.test/ok", cancelUrl: "https://a.test/no" }));
  assert.equal(params.billing_address_collection, "required");
  assert.deepEqual(params.tax_id_collection, { enabled: true, required: "never" });
  assert.deepEqual(params.customer_update, { name: "auto", address: "auto" });
  assert.match(params.custom_text.submit.message, /Company name and tax ID are optional/);
  assert.match(params.custom_text.submit.message, /name and address only/);
  assert.equal(params.automatic_tax, undefined);
  assert.deepEqual(params.subscription_data.metadata, { userId: "user_1", plan: "network", app: "quickpay" });
  assert.equal(docs.proCheckoutBilling, undefined);
  assert.equal(docs.automaticTaxOn, undefined);
});

test("Pro invoices and credit notes become plain rows with only Stripe hosted links", async () => {
  const stripe = {
    customers: { retrieve: async (id) => ({ id, metadata: {} }) },
    invoices: { list: async () => ({ data: [
      { id: "in_1", number: "QP-0001", status: "paid", created: 1765584000, total: 499, currency: "usd", lines: { data: [{ description: "quickpay Pro" }] }, hosted_invoice_url: "https://invoice.stripe.com/i/in_1", invoice_pdf: "https://pay.stripe.com/invoice/in_1/pdf" },
      { id: "in_2", status: "draft", created: 1765584000, total: 499, currency: "usd" },
      { id: "in_3", number: "QP-0002", status: "uncollectible", created: 1765584000, total: 499, currency: "usd", hosted_invoice_url: "javascript:alert(1)" },
    ] }) },
    creditNotes: { list: async () => ({ data: [{ id: "cn_1", number: "QP-0001-CN-01", status: "issued", invoice: "in_1", created: 1765670400, total: 499, currency: "usd", pdf: "https://pay.stripe.com/credit_notes/cn_1/pdf" }] }) },
  };
  const result = plain(await docs.billingDocuments(stripe, "cus_1"));
  assert.deepEqual(result.invoices.map((row) => [row.id, row.statusLabel, row.total, row.url]), [
    ["in_1", "Paid", 4.99, "https://invoice.stripe.com/i/in_1"],
    ["in_3", "Unpaid", 4.99, null],
  ]);
  assert.deepEqual(result.creditNotes, [{ id: "cn_1", number: "QP-0001-CN-01", created: 1765670400000, total: 4.99, currency: "USD", invoice: "QP-0001", pdf: "https://pay.stripe.com/credit_notes/cn_1/pdf" }]);
});

test("the invoices route lists the signed in seller's documents, and nothing without a Stripe customer", async () => {
  const listed = [];
  const route = (user) => loadModule("src/app/api/subscription/invoices/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: { user: { findUnique: async () => user } } },
    "@/lib/api": api,
    "@/lib/stripe": { isStripeConfigured: () => true, getStripe: () => ({
      customers: { retrieve: async (id) => ({ id, metadata: { quicksystems_fee_customer: "cus_fees_2" } }) },
      invoices: { list: async (params) => { listed.push(params.customer); return { data: [] }; } },
      creditNotes: { list: async () => ({ data: [] }) },
    }) },
  });
  const none = await (await route({ stripeCustomerId: null, deletedAt: null })).GET();
  assert.deepEqual(await none.json(), { error: false, customer: false, invoices: [], creditNotes: [] });
  const some = await (await route({ stripeCustomerId: "cus_2", deletedAt: null })).GET();
  assert.equal((await some.json()).customer, true);
  assert.deepEqual(listed, ["cus_2", "cus_fees_2"]);
});

test("billing history merges the billing customer's and the fee customer's documents, newest first, within the limit", async () => {
  const invoice = (id, customer, created, extra = {}) => ({ id, customer, number: id.toUpperCase(), status: "paid", created, total: 100, currency: "pln", ...extra });
  const rows = {
    invoices: [
      invoice("in_plan3", "cus_1", 1767225600),
      invoice("in_fee2", "cus_fees", 1764662400, { description: "Platform fees, November 2026", metadata: { quicksystems_kind: "platform_fees" } }),
      invoice("in_plan2", "cus_1", 1764547200),
      invoice("in_fee1", "cus_fees", 1762070400, { description: "Platform fees, October 2026", metadata: { quicksystems_kind: "platform_fees" } }),
      invoice("in_plan1", "cus_1", 1761955200),
    ],
    notes: [
      { id: "cn_fee", customer: "cus_fees", status: "issued", invoice: "in_fee1", created: 1765000000, total: 50, currency: "pln" },
      { id: "cn_plan", customer: "cus_1", status: "issued", invoice: "in_plan2", created: 1764600000, total: 100, currency: "pln" },
    ],
  };
  const calls = [];
  const newest = (list, params) => (calls.push([list, params.customer, params.limit]), { data: rows[list].filter((row) => row.customer === params.customer).slice(0, params.limit) });
  const stripe = (metadata) => ({
    customers: { retrieve: async (id) => ({ id, metadata }) },
    invoices: { list: async (params) => newest("invoices", params) },
    creditNotes: { list: async (params) => newest("notes", params) },
  });

  const merged = plain(await docs.billingDocuments(stripe({ quicksystems_fee_customer: "cus_fees" }), "cus_1", { limit: 3 }));
  assert.deepEqual(merged.invoices.map((row) => [row.id, row.kind]), [["in_plan3", "plan"], ["in_fee2", "platform_fees"], ["in_plan2", "plan"]]);
  assert.deepEqual(merged.creditNotes.map((row) => [row.id, row.invoice]), [["cn_fee", "IN_FEE1"], ["cn_plan", "IN_PLAN2"]]);
  assert.deepEqual(calls.map(([list, customer, limit]) => `${list}:${customer}:${limit}`).sort(), ["invoices:cus_1:3", "invoices:cus_fees:3", "notes:cus_1:3", "notes:cus_fees:3"]);

  calls.length = 0;
  const plan = plain(await docs.billingDocuments(stripe({}), "cus_1"));
  assert.deepEqual(plan.invoices.map((row) => row.id), ["in_plan3", "in_plan2", "in_plan1"]);
  assert.deepEqual(calls.map(([, customer]) => customer), ["cus_1", "cus_1"]);
  assert.equal(docs.feeCustomerOf({ id: "cus_1", deleted: true }), null);
  assert.equal(docs.feeCustomerOf({ id: "cus_1", metadata: { quicksystems_fee_customer: "cus_1" } }), null);
});

test("the buyer invoice setting is read and saved on the seller's own connected account", async () => {
  const updates = [];
  const route = (user) => loadModule("src/app/api/stripe/buyer-invoices/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: { user: { findUnique: async () => user } } },
    "@/lib/api": api,
    "@/lib/stripe": { isStripeConfigured: () => true, getStripe: () => ({ accounts: {
      retrieve: async (id) => ({ id, metadata: {} }),
      update: async (id, params) => { updates.push([id, plain(params)]); return { id, metadata: { quicksystems_buyer_invoices: params.metadata.quicksystems_buyer_invoices } }; },
    } }) },
  });
  const post = (mod, body) => mod.POST(new Request("https://quickpay.test/api/stripe/buyer-invoices", { method: "POST", body: JSON.stringify(body) }));
  const seller = await route({ stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: null });
  assert.deepEqual(await (await seller.GET()).json(), { error: false, connected: true, buyerInvoices: false });
  assert.equal((await post(seller, { enabled: "on" })).status, 400);
  assert.deepEqual(await (await post(seller, { enabled: true })).json(), { error: false, buyerInvoices: true });
  assert.deepEqual(updates, [["acct_1", { metadata: { quicksystems_buyer_invoices: "on" } }]]);
  assert.deepEqual(await (await seller.GET()).json(), { error: false, connected: true, buyerInvoices: true });

  const unconnected = await route({ stripeAccountId: null, deletedAt: null, deletionRequestedAt: null });
  assert.deepEqual(await (await unconnected.GET()).json(), { error: false, connected: false, buyerInvoices: false });
  assert.equal((await post(unconnected, { enabled: true })).status, 409);
  const closing = await route({ stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: new Date() });
  assert.equal((await post(closing, { enabled: true })).status, 409);
});

test("website checkouts carry invoice, billing address and VAT ID only for sellers who turned buyer invoices on", async () => {
  const run = async (invoices) => {
    const created = [];
    const route = await loadModule("src/app/api/checkout-session/route.js", {
      "@/lib/guilds": { chargesEnabled: async () => true },
      "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => ({
        id: "btn_1", name: "VIP", price: 10, currency: "PLN", redirectUrl: null,
        website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: null, locale: "en", owner: { stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
      }) } } },
      "@/lib/stripe": {
        getStripe: () => ({
          checkout: { sessions: { create: async (params) => { created.push(params); return { client_secret: "cs_secret" }; } } },
          accounts: { retrieve: async (id) => ({ id, metadata: invoices ? { quicksystems_buyer_invoices: "on" } : {} }) },
        }),
        isStripeConfigured: () => true,
        platformApplicationId: () => "ca_platform",
      },
      "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
      "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.1", networkKey: (ip) => ip, tooManyRequests: () => new Response(null, { status: 429 }) },
      "@/lib/origin": { normaliseOrigin: (value) => value },
      "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
      "@/lib/buyer-legal": { buyerLegalLinks: () => null },
      "@/lib/checkout-theme": await checkoutThemeModule(),
    }, { process: { env: {} }, URL, Math });
    const response = await route.POST(new Request("https://quickpay.test/api/checkout-session", { method: "POST", body: JSON.stringify({ website_id: "web_1", button_id: "btn_1" }) }));
    assert.equal(response.status, 200);
    return created[0];
  };
  const on = await run(true);
  assert.deepEqual(plain(on.invoice_creation), { enabled: true, invoice_data: { metadata: { website_id: "web_1", button_id: "btn_1" } } });
  assert.deepEqual(plain(on.tax_id_collection), { enabled: true });
  assert.equal(on.billing_address_collection, "required");
  assert.equal(on.ui_mode, "embedded_page");
  const off = await run(false);
  for (const key of ["invoice_creation", "tax_id_collection", "billing_address_collection"]) assert.equal(off[key], undefined, key);
});

test("only succeeded or pending refunds without a credit note get one, and a payment without a paid invoice gets none", async () => {
  const created = [];
  const stripe = (invoice) => ({
    invoicePayments: { list: async () => ({ data: invoice ? [{ invoice }] : [] }) },
    refunds: { list: async () => ({ data: [
      { id: "re_done", status: "succeeded", amount: 300 },
      { id: "re_new", status: "pending", amount: 200, reason: "requested_by_customer" },
      { id: "re_failed", status: "failed", amount: 100 },
    ] }) },
    creditNotes: {
      list: async () => ({ data: [{ status: "issued", refunds: [{ refund: "re_done", amount_refunded: 300 }] }] }),
      create: async (params, options) => { created.push(plain({ params, options })); return { id: "cn_1" }; },
    },
  });
  await docs.creditRefunds(stripe({ id: "in_1", status: "paid" }), { paymentIntentId: "pi_1", stripeAccount: "acct_1" });
  assert.deepEqual(created, [{ params: { invoice: "in_1", amount: 200, refunds: [{ refund: "re_new", amount_refunded: 200 }], metadata: { refund: "re_new" } }, options: { stripeAccount: "acct_1", idempotencyKey: "credit-note:re_new" } }]);
  await docs.creditRefunds(stripe(null), { paymentIntentId: "pi_2" });
  await docs.creditRefunds(stripe({ id: "in_2", status: "open" }), { paymentIntentId: "pi_3" });
  assert.equal(created.length, 1);
});
