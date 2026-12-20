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

function fakeStripe(applicationFees, { customers: existing = [], taxIds: existingTaxIds = {} } = {}) {
  const log = [];
  const invoices = [];
  const customers = new Map(existing.map((customer) => [customer.id, { metadata: {}, balance: 0, ...customer }]));
  const taxIds = new Map(Object.entries(existingTaxIds));
  const keys = new Map();
  let counter = 0;
  const once = (key, make) => {
    if (key && keys.has(key)) return keys.get(key);
    const value = make();
    if (key) keys.set(key, value);
    return value;
  };
  // Like Stripe, finalising an invoice spends the customer's credit balance on it.
  const finalise = (invoice) => {
    const customer = customers.get(invoice.customer);
    const credit = Math.min(Math.max(-customer.balance, 0), invoice.total ?? 0);
    customer.balance += credit;
    invoice.amount_due = (invoice.total ?? 0) - credit;
  };
  const stripe = {
    applicationFees: { list: (params) => (log.push(["applicationFees.list", params]), iterable(applicationFees)) },
    customers: {
      create: async (params, options) =>
        once(options?.idempotencyKey, () => {
          log.push(["customers.create", params, options]);
          const id = params.metadata.quicksystems_billing_customer ? `cus_fee_${++counter}` : `cus_${params.metadata.userId}`;
          customers.set(id, { id, balance: 0, invoice_settings: { footer: null }, ...structuredClone(params) });
          return structuredClone(customers.get(id));
        }),
      retrieve: async (id) => {
        if (!customers.has(id)) throw Object.assign(new Error(`No such customer: ${id}`), { code: "resource_missing" });
        return structuredClone(customers.get(id));
      },
      update: async (id, params) => {
        log.push(["customers.update", id, structuredClone(params)]);
        const customer = customers.get(id);
        const { metadata, invoice_settings, ...fields } = params;
        if (metadata) customer.metadata = { ...customer.metadata, ...metadata };
        if (invoice_settings) customer.invoice_settings = { ...customer.invoice_settings, ...invoice_settings };
        for (const [field, value] of Object.entries(fields)) customer[field] = value === "" ? null : value;
        return structuredClone(customer);
      },
      listTaxIds: async (id) => ({ data: structuredClone(taxIds.get(id) ?? []) }),
      createTaxId: async (id, params, options) =>
        once(options?.idempotencyKey, () => {
          log.push(["customers.createTaxId", id, params]);
          const taxId = { id: `txi_${++counter}`, type: params.type, value: params.value };
          taxIds.set(id, [...(taxIds.get(id) ?? []), taxId]);
          return structuredClone(taxId);
        }),
      deleteTaxId: async (id, taxId) => {
        log.push(["customers.deleteTaxId", id, taxId]);
        taxIds.set(id, (taxIds.get(id) ?? []).filter((row) => row.id !== taxId));
        return { id: taxId, deleted: true };
      },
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
        finalise(invoice);
        invoice.status = "open";
        return structuredClone(invoice);
      },
      pay: async (id, params) => {
        log.push(["invoices.pay", id, params]);
        const invoice = invoices.find((row) => row.id === id);
        if (invoice.status === "draft") finalise(invoice);
        invoice.status = "paid";
        return structuredClone(invoice);
      },
    },
  };
  return { stripe, log, invoices, customers, taxIds };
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
  const { stripe, log, invoices, customers } = fakeStripe(applicationFees);
  const users = [{ id: "user_a", email: "a@example.test", name: "Ala", stripeAccountId: "acct_a", stripeCustomerId: null, deletedAt: null }];
  const prisma = fakePrisma(users, { orders: ["pi_order", "pi_order2"], sales: ["pi_sale", "pi_sale2"] });
  const now = new Date("2026-12-02T06:00:00Z");

  const warnings = [];
  const first = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: (line) => warnings.push(line), error: () => {} } });
  assert.deepEqual(plain(first), { period: "2026-11", documents: 3, issued: 2, skipped: 1, failed: 0, complete: true });
  assert.equal(warnings.length, 1);
  assert.deepEqual(plain(log.find(([call]) => call === "applicationFees.list")[1].created), { gte: Date.parse("2026-10-31T23:00:00Z") / 1000, lt: Date.parse("2026-11-30T23:00:00Z") / 1000 });

  assert.equal(users[0].stripeCustomerId, "cus_user_a");
  const feeCustomer = customers.get("cus_user_a").metadata.quicksystems_fee_customer;
  assert.match(feeCustomer, /^cus_fee_/);
  assert.deepEqual(plain(customers.get(feeCustomer).metadata), { userId: "user_a", quicksystems_billing_customer: "cus_user_a" });
  assert.equal(customers.get(feeCustomer).email, "a@example.test");
  assert.equal(customers.get(feeCustomer).name, "Ala");
  assert.equal(invoices.length, 2);
  assert.ok(invoices.every((invoice) => invoice.customer === feeCustomer));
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
  assert.match(customers.get(feeCustomer).invoice_settings.footer, /Zwolniony z VAT/);
  assert.equal(customers.get("cus_user_a").invoice_settings.footer, null);

  const before = log.length;
  const second = await fees.issueFeeDocuments({ stripe, prisma, now, env: {}, log: { warn: () => {}, error: () => {} } });
  assert.equal(second.issued, 2);
  assert.equal(invoices.length, 2);
  const repeated = log.slice(before).map(([call]) => call);
  assert.ok(!repeated.includes("invoices.create") && !repeated.includes("invoices.addLines") && !repeated.includes("invoices.pay"));
  assert.ok(!repeated.includes("customers.create") && !repeated.includes("customers.update"));
});

test("a run that stopped half way picks the same document up where it stopped, and never finalises before marking paid", async () => {
  const { stripe, log, invoices } = fakeStripe([fee("f1", "acct_a", 150, "pln", "pi_order")], { customers: [{ id: "cus_a", email: "a@example.test" }] });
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

test("a credit balance on the billing customer stays there, because fee documents never go on that customer", async () => {
  const { stripe, invoices, customers } = fakeStripe([fee("f1", "acct_a", 500, "pln", "pi_order")], {
    customers: [{ id: "cus_a", email: "a@example.test", balance: -1000 }],
  });
  const users = [{ id: "user_a", email: "a@example.test", stripeAccountId: "acct_a", stripeCustomerId: "cus_a", deletedAt: null }];
  const result = await fees.issueFeeDocuments({ stripe, prisma: fakePrisma(users, { orders: ["pi_order"] }), now: new Date("2026-12-02T06:00:00Z"), env: {}, log: { warn: () => {}, error: () => {} } });
  assert.equal(result.issued, 1);
  assert.equal(customers.get("cus_a").balance, -1000);
  assert.equal(invoices.length, 1);
  assert.notEqual(invoices[0].customer, "cus_a");
  assert.equal(invoices[0].customer, customers.get("cus_a").metadata.quicksystems_fee_customer);
  assert.equal(invoices[0].amount_due, 500);
});

test("the fee customer is reused every month and follows the billing customer's details and tax IDs", async () => {
  const applicationFees = [fee("f1", "acct_a", 500, "pln", "pi_1"), fee("f2", "acct_b", 300, "eur", "pi_2")];
  const address = { line1: "ul. Długa 1", line2: null, city: "Kraków", state: null, postal_code: "30-001", country: "PL" };
  const { stripe, log, invoices, customers, taxIds } = fakeStripe(applicationFees, {
    customers: [
      { id: "cus_a", name: "Ala Sp. z o.o.", email: "a@example.test", address, preferred_locales: ["pl"] },
      { id: "cus_b", name: "Bartek", email: "b@example.test" },
    ],
    taxIds: { cus_a: [{ id: "txi_a1", type: "eu_vat", value: "PL1234567890" }] },
  });
  const users = [
    { id: "user_a", stripeAccountId: "acct_a", stripeCustomerId: "cus_a", deletedAt: null },
    { id: "user_b", stripeAccountId: "acct_b", stripeCustomerId: "cus_b", deletedAt: null },
  ];
  const prisma = fakePrisma(users, { orders: ["pi_1", "pi_2"] });
  const run = (now) => fees.issueFeeDocuments({ stripe, prisma, now: new Date(now), env: {}, log: { warn: () => {}, error: () => {} } });

  assert.equal((await run("2026-12-02T06:00:00Z")).issued, 2);
  const feeA = customers.get("cus_a").metadata.quicksystems_fee_customer;
  const feeB = customers.get("cus_b").metadata.quicksystems_fee_customer;
  assert.ok(feeA && feeB && feeA !== feeB);
  assert.deepEqual(plain([customers.get(feeA).name, customers.get(feeA).email, customers.get(feeA).address, customers.get(feeA).preferred_locales]), [
    "Ala Sp. z o.o.", "a@example.test", { line1: "ul. Długa 1", line2: "", city: "Kraków", state: "", postal_code: "30-001", country: "PL" }, ["pl"],
  ]);
  assert.deepEqual(plain(taxIds.get(feeA).map(({ type, value }) => [type, value])), [["eu_vat", "PL1234567890"]]);
  assert.equal(customers.get(feeB).name, "Bartek");
  assert.equal(customers.get(feeB).address, undefined);
  assert.deepEqual(plain(taxIds.get(feeB) ?? []), []);

  Object.assign(customers.get("cus_a"), { email: "billing@ala.example", address: { ...address, line1: "ul. Krótka 2" }, preferred_locales: ["en"] });
  taxIds.set("cus_a", [{ id: "txi_a2", type: "eu_vat", value: "PL9999999999" }]);
  applicationFees.splice(0, applicationFees.length, fee("f3", "acct_a", 700, "pln", "pi_3"));
  assert.equal((await run("2027-01-02T06:00:00Z")).issued, 1);

  assert.equal(log.filter(([call, params]) => call === "customers.create" && params.metadata.quicksystems_billing_customer).length, 2);
  assert.equal(customers.get("cus_a").metadata.quicksystems_fee_customer, feeA);
  assert.deepEqual(plain(invoices.filter((invoice) => invoice.currency === "pln").map((invoice) => [invoice.customer, invoice.metadata.quicksystems_fee_period])), [
    [feeA, "2026-11"],
    [feeA, "2026-12"],
  ]);
  assert.equal(customers.get(feeA).email, "billing@ala.example");
  assert.equal(customers.get(feeA).address.line1, "ul. Krótka 2");
  assert.deepEqual(plain(customers.get(feeA).preferred_locales), ["en"]);
  assert.deepEqual(plain(taxIds.get(feeA).map(({ type, value }) => [type, value])), [["eu_vat", "PL9999999999"]]);
});

test("a seller whose billing customer was deleted is skipped with a log line", async () => {
  const { stripe, log, invoices } = fakeStripe([fee("f1", "acct_a", 500, "pln", "pi_order")], { customers: [{ id: "cus_a", deleted: true }] });
  const users = [{ id: "user_a", stripeAccountId: "acct_a", stripeCustomerId: "cus_a", deletedAt: null }];
  const warnings = [];
  const result = await fees.issueFeeDocuments({ stripe, prisma: fakePrisma(users, { orders: ["pi_order"] }), now: new Date("2026-12-02T06:00:00Z"), env: {}, log: { warn: (line) => warnings.push(line), error: () => {} } });
  assert.deepEqual(plain(result), { period: "2026-11", documents: 1, issued: 0, skipped: 1, failed: 0, complete: true });
  assert.equal(invoices.length, 0);
  assert.ok(!log.some(([call]) => call === "customers.create"));
  assert.deepEqual(warnings, ["billing customer cus_a of user_a is deleted; no platform fee document issued"]);
});

test("the cron route only answers Vercel Cron's bearer secret", async () => {
  const runs = [];
  const env = { CRON_SECRET: "s3cret-value" };
  const route = await loadModule("src/app/api/cron/platform-fees/route.js", {
    "@/lib/cron-auth": await loadModule("src/lib/cron-auth.js", { "node:crypto": await import("node:crypto") }, { process: { env } }),
    "@/lib/prisma": { prisma: {} },
    "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => true },
    "@/lib/platform-fees": { issueFeeDocuments: async () => (runs.push(1), { period: "2026-11", documents: 0, issued: 0, skipped: 0, failed: 0, complete: true }) },
  }, { process: { env }, console });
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
