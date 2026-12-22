import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

const CODES = {
  OUT_OF_CODES: "Out of codes: add more codes to this product, then retry delivery.",
  CODE_PENDING: "Assigning a code to this order.",
  LIMIT_EXCEEDED: "Over the per-buyer limit: refund this order, or send it anyway.",
};
const DAY = 24 * 60 * 60 * 1000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Two webhook deliveries for one payment run at once against Postgres. Each reads the charge from Stripe while it holds
// the sale's lock, so the one that read last also writes last: a slow, stale delivery cannot overwrite what a later
// refund.failed found, and a change is announced once.
test("against Postgres, concurrent refund deliveries end on Stripe's latest state and announce each change once", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 6 }) });

  const tag = randomBytes(6).toString("hex");
  const sellerId = `user_r${tag}`;
  const account = `acct_r${tag}`;
  const guildId = `7${Date.now()}`.slice(0, 18);
  const buyer = `4${tag.replace(/\D/g, "4").padEnd(17, "4")}`.slice(0, 18);
  const ids = { stale: `sale_r${tag}a`, dup: `sale_r${tag}b`, later: `sale_r${tag}c` };

  const charges = new Map();
  const notified = [];
  const webhooks = [];
  let slowNext = null;
  const view = (charge) => {
    const refunded = charge.refunds.filter((refund) => refund.status === "succeeded" || refund.status === "pending").reduce((sum, refund) => sum + refund.amount, 0);
    return { id: charge.id, amount: charge.amount, amount_refunded: refunded, refunded: refunded >= charge.amount };
  };
  const stripe = {
    paymentIntents: {
      retrieve: async (id) => {
        const snapshot = view(charges.get(id));
        if (slowNext) {
          const { started, ms } = slowNext;
          slowNext = null;
          started();
          await pause(ms);
        }
        return { id, application: "ca_platform", latest_charge: snapshot };
      },
    },
    refunds: { list: async () => ({ data: [] }) },
    invoicePayments: { list: async () => ({ data: [] }) },
  };

  try {
    await prisma.user.create({ data: { id: sellerId, email: `${sellerId}@test.invalid`, name: "Seller", stripeAccountId: account } });
    await prisma.guild.create({ data: { id: guildId, name: "Refund Server", botAdded: true, ownerId: sellerId } });
    const base = { sellerId, source: "GUILD", guildId, itemName: "VIP", amount: 25, currency: "PLN", discordUserId: buyer, grantRoleId: "400000000000000002", delivered: true, deliveredAt: new Date() };
    const end = new Date(Date.now() + 10 * DAY);
    await prisma.sale.create({ data: { ...base, id: ids.stale, paymentIntentId: `pi_${tag}a`, refundedAt: new Date(), refundedAmount: 25, roleExpiresAt: new Date() } });
    await prisma.sale.create({ data: { ...base, id: ids.dup, paymentIntentId: `pi_${tag}b`, grantRoleId: "400000000000000003", roleDurationDays: 30, roleExpiresAt: end } });
    await prisma.sale.create({ data: { ...base, id: ids.later, paymentIntentId: `pi_${tag}c`, grantRoleId: "400000000000000003", roleDurationDays: 30, roleExpiresAt: new Date(end.getTime() + 30 * DAY) } });

    const deliveries = await loadModule("src/lib/deliveries.js", { "@/lib/prisma": { prisma }, "@/lib/product-codes": CODES });
    const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
      "@/lib/prisma": { prisma },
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
      "@/lib/product-codes": { ...CODES, claimCodeForSale: async () => null },
      "@/lib/plan-billing": { ACTIVE_SUBSCRIPTION: new Set(), planOfSubscription: () => null, subscriptionApp: () => null },
      "@/lib/issuer": { ensureIssuerFooter: async () => {}, issuerFooter: () => null },
    }, { Intl, Math, JSON, URL });
    const post = (event) =>
      route.POST(new Request("https://quickpay.test/api/webhooks/stripe", {
        method: "POST",
        body: JSON.stringify({ id: `evt_${Math.random()}`, created: Math.floor(Date.now() / 1000), account, ...event }),
      }));

    // A full refund was recorded; Stripe then reports it failed while its stale charge.refunded is being retried.
    const pi = `pi_${tag}a`;
    charges.set(pi, { id: `ch_${tag}a`, amount: 2500, refunds: [{ id: `re_${tag}a`, amount: 2500, status: "pending" }] });
    const started = new Promise((resolve) => {
      slowNext = { started: resolve, ms: 400 };
    });
    const stale = post({ type: "charge.refunded", data: { object: { id: `ch_${tag}a`, payment_intent: pi, amount: 2500, amount_refunded: 2500, refunded: true } } });
    await started;
    charges.get(pi).refunds[0].status = "failed";
    const failed = post({ type: "refund.failed", data: { object: { id: `re_${tag}a`, object: "refund", amount: 2500, charge: `ch_${tag}a`, payment_intent: pi, status: "failed" } } });
    const answers = await Promise.all([stale, failed]);
    assert.deepEqual(answers.map((response) => response.status), [200, 200]);
    const restored = await prisma.sale.findUnique({ where: { id: ids.stale }, select: { refundedAt: true, refundedAmount: true } });
    assert.deepEqual(restored, { refundedAt: null, refundedAmount: null }, "the failed refund wins over the slower, older delivery");
    assert.deepEqual(notified.map((args) => args[2].title), ["Refund failed"]);

    // The same charge.refunded delivered three times at once: the refund is recorded, the stacked purchase after it is
    // shortened by the refunded days once, and the seller is told once.
    const dupPi = `pi_${tag}b`;
    charges.set(dupPi, { id: `ch_${tag}b`, amount: 2500, refunds: [{ id: `re_${tag}b`, amount: 2500, status: "succeeded" }] });
    const event = { type: "charge.refunded", data: { object: { id: `ch_${tag}b`, payment_intent: dupPi, amount: 2500, amount_refunded: 2500, refunded: true } } };
    const before = await prisma.sale.findUnique({ where: { id: ids.later }, select: { roleExpiresAt: true } });
    const statuses = await Promise.all([post(event), post(event), post(event)]);
    assert.deepEqual(statuses.map((response) => response.status), [200, 200, 200]);
    const refunded = await prisma.sale.findUnique({ where: { id: ids.dup }, select: { refundedAt: true, refundedAmount: true } });
    assert.ok(refunded.refundedAt);
    assert.equal(Number(refunded.refundedAmount), 25);
    const after = await prisma.sale.findUnique({ where: { id: ids.later }, select: { roleExpiresAt: true } });
    const shift = before.roleExpiresAt.getTime() - after.roleExpiresAt.getTime();
    assert.ok(Math.abs(shift - 10 * DAY) < 60_000, `the later purchase moved by about 10 days, not ${shift / DAY}`);
    assert.deepEqual(notified.map((args) => args[2].title), ["Refund failed", "Refund issued"]);
  } finally {
    await prisma.sale.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.$transaction(async (tx) => {
      const [{ guarded }] = await tx.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_block_delete' AND tgrelid = '"quicksystems"."users"'::regclass) AS "guarded"`;
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" DISABLE TRIGGER "users_block_delete"');
      await tx.user.deleteMany({ where: { id: sellerId } });
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" ENABLE TRIGGER "users_block_delete"');
    });
    await prisma.$disconnect();
  }
});
