import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const fees = await loadModule("src/lib/platform-fees.js", {}, { Intl, Math, JSON, URL, Date });
const plain = (value) => JSON.parse(JSON.stringify(value));

function iterable(rows) {
  return {
    data: rows,
    async *[Symbol.asyncIterator]() {
      for (const row of rows) yield row;
    },
  };
}

function fakeStripe(applicationFees) {
  const log = [];
  const invoices = [];
  const keys = new Map();
  const once = (key, make) => {
    if (key && keys.has(key)) return keys.get(key);
    const value = make();
    if (key) keys.set(key, value);
    return value;
  };
  const stripe = {
    applicationFees: { list: (params) => (log.push(["applicationFees.list", params]), iterable(applicationFees)) },
    customers: {
      create: async (params, options) => once(options?.idempotencyKey, () => (log.push(["customers.create", params, options]), { id: `cus_${params.metadata.userId}` })),
      retrieve: async (id) => ({ id, invoice_settings: { footer: null } }),
      update: async (id, params) => (log.push(["customers.update", id, params]), { id }),
    },
    invoices: {
      list: (params) => iterable(invoices.filter((invoice) => invoice.customer === params.customer && invoice.created >= params.created.gte)),
      create: async (params, options) =>
        once(options?.idempotencyKey, () => {
          log.push(["invoices.create", params, options]);
          const invoice = { id: `in_${invoices.length + 1}`, status: "draft", created: Math.floor(Date.now() / 1000), lines: { data: [], total_count: 0 }, ...params };
          invoices.push(invoice);
          return structuredClone(invoice);
        }),
      addLines: async (id, params, options) =>
        once(options?.idempotencyKey, () => {
          log.push(["invoices.addLines", id, params]);
          const invoice = invoices.find((row) => row.id === id);
          invoice.lines = { data: params.lines, total_count: params.lines.length };
          invoice.total = params.lines.reduce((sum, line) => sum + line.amount, 0);
          return structuredClone(invoice);
        }),
      finalizeInvoice: async (id) => {
        log.push(["invoices.finalize", id]);
        const invoice = invoices.find((row) => row.id === id);
        invoice.status = "open";
        return structuredClone(invoice);
      },
      pay: async (id, params) => {
        log.push(["invoices.pay", id, params]);
        const invoice = invoices.find((row) => row.id === id);
        invoice.status = "paid";
        return structuredClone(invoice);
      },
    },
  };
  return { stripe, log, invoices };
}

function fakePrisma(users, { orders = [], sales = [] } = {}) {
  return {
    user: {
      findMany: async ({ where }) => users.filter((user) => where.stripeAccountId.in.includes(user.stripeAccountId)),
      findUnique: async ({ where }) => users.find((user) => user.id === where.id) ?? null,
      updateMany: async ({ where, data }) => {
        const user = users.find((row) => row.id === where.id && row.stripeCustomerId === where.stripeCustomerId);
        if (!user) return { count: 0 };
        Object.assign(user, data);
        return { count: 1 };
      },
    },
    order: { findMany: async ({ where }) => orders.filter((id) => where.paymentIntentId.in.includes(id)).map((id) => ({ paymentIntentId: id })) },
    sale: { findMany: async ({ where }) => sales.filter((id) => where.paymentIntentId.in.includes(id)).map((id) => ({ paymentIntentId: id })) },
  };
}

const fee = (id, account, amount, currency, paymentIntent, refunded = 0) => ({
  id,
  account,
  amount,
  amount_refunded: refunded,
  currency,
  charge: { id: `ch_${id}`, payment_intent: paymentIntent },
});

test("the previous month runs from midnight to midnight in Warsaw", () => {
  const winter = fees.previousMonth(new Date("2026-12-02T06:00:00Z"));
  assert.equal(winter.period, "2026-11");
  assert.equal(winter.title, "November 2026");
  assert.equal(winter.start.toISOString(), "2026-10-31T23:00:00.000Z");
  assert.equal(winter.end.toISOString(), "2026-11-30T23:00:00.000Z");
  const january = fees.previousMonth(new Date("2027-01-02T06:00:00Z"));
  assert.equal(january.period, "2026-12");
  assert.equal(january.end.toISOString(), "2026-12-31T23:00:00.000Z");
  const summer = fees.previousMonth(new Date("2026-08-03T06:00:00Z"));
  assert.equal(summer.start.toISOString(), "2026-06-30T22:00:00.000Z");
  assert.equal(summer.end.toISOString(), "2026-07-31T22:00:00.000Z");
});

test("fees are grouped per seller and currency, with a line per app and refunds taken off", () => {
  const apps = new Map([["pi_shop1", "quickshop"], ["pi_shop2", "quickshop"], ["pi_pay", "quickpay"]]);
  const documents = fees.feeDocuments(
    [
      { account: "acct_a", currency: "PLN", amount: 100, paymentIntentId: "pi_shop1" },
      { account: "acct_a", currency: "PLN", amount: 50, paymentIntentId: "pi_pay" },
      { account: "acct_a", currency: "PLN", amount: 25, paymentIntentId: "pi_shop2" },
      { account: "acct_a", currency: "EUR", amount: 30, paymentIntentId: "pi_unknown" },
    ],
    apps
  );
  assert.deepEqual(plain(documents), [
    { account: "acct_a", currency: "PLN", lines: [{ app: "quickshop", amount: 125, count: 2 }, { app: "quickpay", amount: 50, count: 1 }], total: 175 },
    { account: "acct_a", currency: "EUR", lines: [{ app: "other", amount: 30, count: 1 }], total: 30 },
  ]);
  assert.equal(fees.lineDescription({ app: "quickshop", count: 2 }), "quickshop platform fees, 2 payments");
  assert.equal(fees.lineDescription({ app: "quickpay", count: 1 }), "quickpay platform fees, 1 payment");
});

test("each seller gets one paid document per month and currency, issued from the platform, and a rerun adds nothing", async () => {
  const applicationFees = [
    fee("f1", "acct_a", 500, "pln", "pi_order"),
    fee("f2", "acct_a", 300, "pln", "pi_sale"),
    fee("f3", "acct_a", 200, "pln", "pi_order2", 200),
    fee("f4", "acct_a", 120, "eur", "pi_sale2"),
    fee("f5", "acct_gone", 999, "pln", "pi_x"),
  ];
  const { stripe, log, invoices } = fakeStripe(applicationFees);
  const users = [{ id: "user_a", email: "a@example.test", name: "Ala", stripeAccountId: "acct_a", stripeCustomerId: null, deletedAt: null }];
  const prisma = fakePrisma(users, { orders: ["pi_order", "pi_order2"], sales: ["pi_sale", "pi_sale2"] });
  const now = new Date("2026-12-02T06:00:00Z");

  const warnings = [];
  const first = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: (line) => warnings.push(line), error: () => {} } });
  assert.deepEqual(plain(first), { period: "2026-11", documents: 3, issued: 2, skipped: 1, failed: 0, complete: true });
  assert.equal(warnings.length, 1);
  assert.deepEqual(plain(log.find(([call]) => call === "applicationFees.list")[1].created), { gte: Date.parse("2026-10-31T23:00:00Z") / 1000, lt: Date.parse("2026-11-30T23:00:00Z") / 1000 });

  assert.equal(users[0].stripeCustomerId, "cus_user_a");
  assert.equal(invoices.length, 2);
  const pln = invoices.find((invoice) => invoice.currency === "pln");
  assert.equal(pln.status, "paid");
  assert.equal(pln.collection_method, "send_invoice");
  assert.equal(pln.description, "Platform fees, November 2026");
  assert.deepEqual(plain(pln.metadata), { quicksystems_kind: "platform_fees", quicksystems_fee_period: "2026-11", userId: "user_a", account: "acct_a" });
  assert.match(pln.footer, /^Wystawca \/ Issuer: Karolina Kotecka, Dmosin 77A/);
  assert.match(pln.footer, /Zwolniony z VAT na podstawie art\. 113 ust\. 1 ustawy o VAT/);
  assert.match(pln.footer, /nierejestrowana/);
  assert.equal(pln.automatic_tax, undefined);
  assert.equal(pln.default_tax_rates, undefined);
  assert.deepEqual(plain(pln.lines.data.map((line) => [line.description, line.amount])), [
    ["quickshop platform fees, 1 payment", 500],
    ["quickpay platform fees, 1 payment", 300],
  ]);
  const paid = log.filter(([call]) => call === "invoices.pay");
  assert.deepEqual(plain(paid.map(([, , params]) => params)), [{ paid_out_of_band: true }, { paid_out_of_band: true }]);
  assert.ok(log.some(([call, id, params]) => call === "customers.update" && id === "cus_user_a" && /Zwolniony z VAT/.test(params.invoice_settings.footer)));

  const before = log.length;
  const second = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: () => {}, error: () => {} } });
  assert.equal(second.issued, 2);
  assert.equal(invoices.length, 2);
  const repeated = log.slice(before).map(([call]) => call);
  assert.ok(!repeated.includes("invoices.create") && !repeated.includes("invoices.addLines") && !repeated.includes("invoices.pay"));
});

test("a run that stopped half way picks the same document up where it stopped, and never finalises before marking paid", async () => {
  const { stripe, log, invoices } = fakeStripe([fee("f1", "acct_a", 150, "pln", "pi_order")]);
  const users = [{ id: "user_a", email: "a@example.test", stripeAccountId: "acct_a", stripeCustomerId: "cus_a", deletedAt: null }];
  const prisma = fakePrisma(users, { orders: ["pi_order"] });
  const now = new Date("2026-12-03T06:00:00Z");
  const pay = stripe.invoices.pay;
  stripe.invoices.pay = async () => {
    throw new Error("network");
  };
  const broken = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: () => {}, error: () => {} } });
  assert.equal(broken.failed, 1);
  assert.equal(broken.complete, false);
  assert.equal(invoices[0].status, "draft");

  stripe.invoices.pay = pay;
  const resumed = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: () => {}, error: () => {} } });
  assert.equal(resumed.issued, 1);
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].status, "paid");
  assert.equal(invoices[0].total, 150);
  assert.equal(log.filter(([call]) => call === "invoices.addLines").length, 1);
  assert.equal(log.filter(([call]) => call === "invoices.finalize").length, 0);
});

test("the cron route only answers Vercel Cron's bearer secret", async () => {
  const runs = [];
  const route = await loadModule("src/app/api/cron/platform-fees/route.js", {
    "node:crypto": await import("node:crypto"),
    "@/lib/prisma": { prisma: {} },
    "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => true },
    "@/lib/platform-fees": { issueFeeDocuments: async () => (runs.push(1), { period: "2026-11", documents: 0, issued: 0, skipped: 0, failed: 0, complete: true }) },
  }, { process: { env: { CRON_SECRET: "s3cret-value" } }, console });
  const call = (authorization) =>
    route.GET(new Request("https://quickpay.test/api/cron/platform-fees", { headers: authorization ? { authorization } : {} }));
  assert.equal((await call(null)).status, 401);
  assert.equal((await call("Bearer wrong")).status, 401);
  assert.equal((await call("s3cret-value")).status, 401);
  const ok = await call("Bearer s3cret-value");
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).period, "2026-11");
  assert.equal(runs.length, 1);
  assert.equal(route.maxDuration, 300);
});
