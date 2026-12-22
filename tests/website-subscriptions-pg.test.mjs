import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

const DAY = 24 * 60 * 60;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const unix = () => Math.floor(Date.now() / 1000);

// Stripe delivers invoice.paid more than once, and the checkout's own event records the same first invoice: several
// workers can record one invoice at the same moment. Against Postgres, with every worker slowed down between its
// first look and its write, exactly one sale is recorded and one renewal is announced; concurrent sweeps of an access
// that ran out announce its end once.
test("against Postgres, concurrent deliveries of one paid invoice record one sale, and an ended access is told once", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 8 }) });

  const tag = randomBytes(6).toString("hex");
  const sellerId = `user_w${tag}`;
  const account = `acct_w${tag}`;
  const websiteId = `web_w${tag}`;
  const buttonId = `btn_w${tag}`;
  const subId = `sub_w${tag}`;
  const meta = { quickpay: "website_subscription", kind: "website_subscription", website_id: websiteId, button_id: buttonId, button_name: "Pro", seller_id: sellerId, interval: "month" };
  const start = unix() - 60;
  const sub = {
    id: subId,
    status: "active",
    application: "ca_platform",
    metadata: meta,
    customer: { id: `cus_${tag}`, email: "buyer@example.test" },
    cancel_at_period_end: false,
    items: { data: [{ current_period_start: start, current_period_end: start + 30 * DAY, price: { unit_amount: 999, currency: "eur", recurring: { interval: "month" } } }] },
  };
  const invoice = (n) => ({
    id: `in_${tag}_${n}`,
    status: "paid",
    amount_paid: 999,
    currency: "eur",
    customer_email: "buyer@example.test",
    application_fee_amount: 45,
    billing_reason: n === 1 ? "subscription_create" : "subscription_cycle",
    parent: { subscription_details: { subscription: subId, metadata: meta } },
  });

  const sent = [];
  const stripe = {
    subscriptions: {
      retrieve: async () => {
        await pause(5 + Math.random() * 20);
        return structuredClone(sub);
      },
    },
    invoicePayments: { list: async ({ invoice: id }) => ({ data: [{ payment: { payment_intent: `pi_${id}` } }] }) },
    paymentIntents: {
      retrieve: async (id) => {
        await pause(5 + Math.random() * 20);
        return { id, application: "ca_platform", application_fee_amount: 45, latest_charge: { id: `ch_${id}`, refunded: false } };
      },
    },
    billingPortal: {
      configurations: { list: async () => ({ data: [{ id: "bpc_1", metadata: { quickpay: "website_subscriptions_v1" }, login_page: { enabled: true, url: "https://billing.stripe.com/p/login/x" } }] }) },
    },
  };
  const stripeModule = { getStripe: () => stripe, platformApplicationId: () => "ca_platform" };

  try {
    await prisma.user.create({ data: { id: sellerId, email: `${sellerId}@test.invalid`, name: "Seller", stripeAccountId: account } });
    await prisma.website.create({ data: { id: websiteId, ownerId: sellerId, domain: `https://${tag}.example`, webhookUrl: "https://shop.example/hook", webhookSecret: "whsec_test" } });
    await prisma.checkoutButton.create({ data: { id: buttonId, websiteId, name: "Pro", price: 9.99, currency: "EUR", interval: "month", graceDays: 3 } });

    const portal = await loadModule("src/lib/website-subscription-portal.js", { "@/lib/stripe": stripeModule });
    const sync = await loadModule("src/lib/website-subscription-sync.js", {
      "@/lib/prisma": { prisma },
      "@/lib/stripe": stripeModule,
      "@/lib/fees": { feePercentForUser: () => 4.5, applicationFee: () => 45 },
      "@/lib/plans": { PLAN_FIELDS: { accountType: true } },
      "@/lib/deliver-webhook": {
        // The delivery history's unique (website, key) is what makes a second announcement a no-op in production;
        // here every announcement that reached the sender is counted.
        deliverWebhook: async (url, secret, event, data, delivery) => {
          sent.push({ event, key: delivery?.dedupeKey });
          return { ok: true };
        },
      },
      "@/lib/stored-secret": { websiteWebhookSecret: (website) => website?.webhookSecret ?? null },
      "@/lib/website-subscription-portal": portal,
    });

    const first = invoice(1);
    const results = await Promise.all(Array.from({ length: 6 }, () => sync.recordWebsiteSubscriptionInvoice(account, structuredClone(first))));
    assert.equal(results.filter(Boolean).length, 1, "one worker records the sale");
    assert.equal(await prisma.websiteSubscription.count({ where: { stripeSubscriptionId: subId } }), 1, "one subscription row");
    const sales = await prisma.sale.findMany({ where: { invoiceId: first.id } });
    assert.equal(sales.length, 1, "one sale for the invoice");
    assert.equal(sales[0].applicationFeeAmount, 45);
    assert.equal(sales[0].source, "WEBSITE");
    assert.equal(sales[0].websiteId, websiteId);
    assert.equal(sent.filter((item) => item.event === "subscription.created").length >= 1, true);

    sub.items.data[0].current_period_start += 30 * DAY;
    sub.items.data[0].current_period_end += 30 * DAY;
    const second = invoice(2);
    await Promise.all(Array.from({ length: 6 }, () => sync.recordWebsiteSubscriptionInvoice(account, structuredClone(second))));
    assert.equal(await prisma.sale.count({ where: { invoiceId: second.id } }), 1);
    assert.equal(sent.filter((item) => item.event === "subscription.renewed").length, 1, "one renewal announced");

    // Access ran out (a grace period after a failed renewal, say): concurrent sweeps tell it once.
    const row = await prisma.websiteSubscription.findUnique({ where: { stripeSubscriptionId: subId } });
    await prisma.websiteSubscription.update({ where: { id: row.id }, data: { status: "past_due", accessUntil: new Date(Date.now() - 1000) } });
    const swept = await Promise.all(Array.from({ length: 4 }, () => sync.sweepEndedAccess()));
    assert.equal(swept.reduce((sum, n) => sum + n, 0), 1);
    assert.equal(sent.filter((item) => item.event === "subscription.ended").length, 1);
    assert.ok((await prisma.websiteSubscription.findUnique({ where: { id: row.id } })).accessEndedAt);
  } finally {
    await prisma.sale.deleteMany({ where: { sellerId } });
    await prisma.websiteSubscription.deleteMany({ where: { sellerId } });
    await prisma.website.deleteMany({ where: { ownerId: sellerId } });
    await prisma.$disconnect();
  }
});
