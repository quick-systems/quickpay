import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, ownerWorkspace } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const pure = { Intl, Math, JSON, URL };
const affiliates = await loadModule("src/lib/affiliates.js", {}, pure);
const fraud = await loadModule("src/lib/affiliate-fraud.js", {}, pure);
const discounts = await loadModule("src/lib/discounts.js", {}, pure);
const promotions = await loadModule("src/lib/promotions.js", {}, pure);
const settings = await loadModule("src/lib/notification-settings.js", {}, pure);
const commerce = await loadModule("src/lib/commerce.js", {}, pure);
const plain = (value) => JSON.parse(JSON.stringify(value));

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-22T12:00:00Z");
const FREE = { accountType: "BASIC", grantedPlan: null, grantedPlanUntil: null };
const PRO = { accountType: "PRO", grantedPlan: null, grantedPlanUntil: null };

const referral = (overrides = {}) => ({
  createdAt: new Date(NOW - 20 * DAY),
  currency: "EUR",
  amountMinor: 1000,
  refundedMinor: 0,
  reversed: false,
  flag: null,
  commissionPercent: 10,
  paidMinor: null,
  ...overrides,
});

test("commission is pending inside the hold, approved after it, and reversed by refunds, lost disputes and flags", () => {
  const hold = { holdDays: 14, now: NOW };
  assert.equal(affiliates.commissionState(referral(), hold), "approved");
  assert.equal(affiliates.commissionState(referral({ createdAt: new Date(NOW - 3 * DAY) }), hold), "pending");
  assert.equal(affiliates.commissionState(referral({ createdAt: new Date(NOW - 3 * DAY) }), { holdDays: 0, now: NOW }), "approved", "no hold approves at once");
  assert.equal(affiliates.commissionState(referral({ refundedMinor: 400 }), hold), "approved", "a partial refund only lowers it");
  assert.equal(affiliates.commissionMinor(referral({ refundedMinor: 400 })), 60);
  assert.equal(affiliates.commissionState(referral({ refundedMinor: 1000 }), hold), "reversed");
  assert.equal(affiliates.commissionState(referral({ reversed: true }), hold), "reversed", "lost dispute");
  assert.equal(affiliates.commissionState(referral({ flag: "self_referral" }), hold), "reversed");
  assert.equal(affiliates.commissionMinor(referral({ flag: "self_referral" })), 0);
  assert.equal(affiliates.commissionState(referral({ sale: { disputedAt: new Date(NOW - DAY), disputeClosedAt: null } }), hold), "pending", "an open dispute holds it");
  assert.equal(affiliates.commissionState(referral({ sale: { disputedAt: new Date(NOW - 5 * DAY), disputeClosedAt: new Date(NOW - DAY) } }), hold), "approved", "a won dispute releases it");

  assert.equal(affiliates.paymentStatus(referral({ paidMinor: 100 })), "paid");
  assert.equal(affiliates.paymentStatus(referral({ paidMinor: 40 })), "partially_paid");
  assert.equal(affiliates.paymentStatus(referral({ paidMinor: 100, refundedMinor: 1000 })), "overpaid");
  assert.equal(affiliates.paymentStatus(referral()), "unpaid");

  const list = [
    referral(),
    referral({ createdAt: new Date(NOW - 2 * DAY) }),
    referral({ refundedMinor: 1000 }),
    referral({ flag: "self_referral" }),
    referral({ refundedMinor: 500 }),
  ];
  const [line] = plain(affiliates.balances(list, [{ currency: "EUR", amountMinor: 30 }], hold));
  assert.equal(line.pendingMinor, 100);
  assert.equal(line.approvedMinor, 150);
  assert.equal(line.reversedMinor, 250, "the full refund, the flag and half of the partial refund");
  assert.equal(line.paidMinor, 30);
  assert.equal(line.owedMinor, 120, "approved minus recorded payouts; pending is not owed yet");
  assert.equal(line.flaggedCount, 1);
});

test("self-referrals are found by email (any case, plus tags, Gmail dots) or Discord, for the affiliate and the seller", () => {
  const affiliate = { email: "Alex@example.com", userEmail: "alex.partner@gmail.com", discordIds: ["222222222222222222"] };
  const seller = { email: "owner@shop.example", discordIds: ["111111111111111111"] };
  const reason = (buyer) => fraud.selfReferralReason({ ...buyer, affiliate, seller });
  assert.equal(reason({ buyerEmail: "alex@EXAMPLE.com" }), "self_referral");
  assert.equal(reason({ buyerEmail: "alex+shop@example.com" }), "self_referral");
  assert.equal(reason({ buyerEmail: "alexpartner@googlemail.com" }), "self_referral", "the linked account's inbox");
  assert.equal(reason({ buyerDiscordId: "222222222222222222" }), "self_referral");
  assert.equal(reason({ buyerEmail: "owner@shop.example" }), "self_referral", "the seller buying");
  assert.equal(reason({ buyerDiscordId: "111111111111111111" }), "self_referral");
  assert.equal(reason({ buyerEmail: "someone@else.example", buyerDiscordId: "333333333333333333" }), null);
  assert.equal(reason({}), null);
  assert.equal(fraud.selfReferralReason({ buyerEmail: "a@b.example", affiliate: {}, seller: {} }), null);
});

test("fraud signals are informational and need enough data", () => {
  assert.deepEqual(plain(fraud.fraudSignals({ sales: 3, refunded: 3 })), [], "too few sales to say");
  assert.deepEqual(plain(fraud.fraudSignals({ sales: 10, refunded: 4 })).map((s) => s.key), ["refunds"]);
  assert.deepEqual(plain(fraud.fraudSignals({ sales: 10, flagged: 3 })).map((s) => s.key), ["flagged"]);
  assert.deepEqual(plain(fraud.fraudSignals({ sales: 1, flagged: 1 })).map((s) => s.key), ["flagged"]);
  assert.deepEqual(plain(fraud.fraudSignals({ visits: 600, linkSales: 1 })).map((s) => s.key), ["visits"]);
  assert.deepEqual(plain(fraud.fraudSignals({ visits: 600, linkSales: 10 })), []);
});

test("a referral the buyer made to themselves is recorded with a flag and no commission, and refunds still reverse others", async () => {
  const { prisma, tables } = memoryPrisma({
    affiliate: [{ id: "aff_1", sellerId: "seller_1", commissionPercent: 10, email: "alex@example.com", userId: "user_alex" }],
    user: [{ id: "seller_1", email: "owner@shop.example" }, { id: "user_alex", email: "alex@other.example" }],
    account: [{ userId: "user_alex", provider: "discord", providerAccountId: "222222222222222222" }],
  });
  const meta = { affiliate_id: "aff_1", affiliate_source: "link", affiliate_percent: "10" };
  const base = { meta, sessionId: "cs_1", sellerId: "seller_1", websiteId: "web_1", currency: "EUR", amountMinor: 1000 };
  await commerce.recordCommerce(prisma, { ...base, sale: { id: "sale_1" }, buyerEmail: "Alex@Example.com" });
  await commerce.recordCommerce(prisma, { ...base, sale: { id: "sale_2" }, buyerEmail: "alex@other.example" });
  await commerce.recordCommerce(prisma, { ...base, sale: { id: "sale_3" }, buyerEmail: "owner@shop.example" });
  await commerce.recordCommerce(prisma, { ...base, sale: { id: "sale_4" }, buyerEmail: "buyer@else.example" });
  const flags = tables.affiliateReferral.map((row) => row.flag);
  assert.deepEqual(flags, ["self_referral", "self_referral", "self_referral", null]);
  assert.equal(affiliates.commissionMinor(tables.affiliateReferral[0]), 0);
  assert.equal(affiliates.commissionMinor(tables.affiliateReferral[3]), 100);
  await commerce.syncReferralRefund(prisma, "sale_4", 1000);
  assert.equal(affiliates.commissionMinor(tables.affiliateReferral[3]), 0, "a refund reverses commission whatever the plan");
});

test("codes can start later: refused before the start like an expired one, scheduled in the dashboard", () => {
  const now = new Date(NOW);
  const later = new Date(NOW + DAY).toISOString();
  const input = discounts.codeInput({ code: "SPRING", percentOff: 10, startsAt: later }, { now });
  assert.equal(input.data.startsAt.toISOString(), later);
  assert.equal(discounts.codeInput({ code: "SPRING", percentOff: 10, startsAt: new Date(NOW - DAY).toISOString() }, { now }).data.startsAt, null, "a start in the past is not stored");
  assert.equal(discounts.codeInput({ code: "SPRING", percentOff: 10, startsAt: later, expiresAt: later }, { now }).error, "The start must be before the last day");
  const code = { active: true, kind: "percent", percentOff: 10, startsAt: later, productIds: [], maxUses: null, usedCount: 0 };
  assert.deepEqual(plain(discounts.applyCode(code, { productId: "p", amountMinor: 1000, currency: "EUR", now })), { ok: false, reason: "not_started" });
  assert.equal(discounts.applyCode(code, { productId: "p", amountMinor: 1000, currency: "EUR", now: new Date(NOW + 2 * DAY) }).ok, true);
  assert.equal(discounts.codeState(code, now), "scheduled");
  assert.equal(discounts.codeState(code, new Date(NOW + 2 * DAY)), "live");
  assert.ok(discounts.CODE_REASONS.includes("not_started"));
});

test("new advanced codes need Pro, basic ones stay free, and what a code already has keeps working after a downgrade", () => {
  const basic = { kind: "percent", percentOff: 10, maxUses: 5, expiresAt: new Date(NOW + DAY), productIds: [] };
  assert.deepEqual([...promotions.promotionFeatures(basic)], []);
  assert.deepEqual([...promotions.promotionFeatures({ ...basic, productIds: ["p1"] })], ["advancedCoupons"]);
  assert.deepEqual([...promotions.promotionFeatures({ kind: "amount", amountOff: 5, currency: "EUR", productIds: [] })], ["advancedCoupons"]);
  assert.deepEqual([...promotions.promotionFeatures({ ...basic, startsAt: new Date(NOW + DAY) })], ["scheduledPromotions"]);
  assert.equal(promotions.promotionPlanCheck(FREE, { ...basic, startsAt: new Date(NOW + DAY) }).feature, "scheduledPromotions");
  assert.equal(promotions.promotionPlanCheck(PRO, { ...basic, startsAt: new Date(NOW + DAY), productIds: ["p1"] }), null);
  assert.equal(promotions.promotionPlanCheck(FREE, basic), null);

  const kept = { kind: "amount", productIds: ["p1", "p2"], startsAt: new Date(NOW + DAY) };
  assert.deepEqual([...promotions.promotionFeatures({ amountOff: 4, currency: "EUR" }, kept)], [], "editing an amount code it already is");
  assert.deepEqual([...promotions.promotionFeatures({ productIds: ["p1"] }, kept)], [], "narrowing products");
  assert.deepEqual([...promotions.promotionFeatures({ startsAt: new Date(NOW + DAY) }, kept)], [], "the same start");
  assert.deepEqual([...promotions.promotionFeatures({ active: false, startsAt: null, productIds: [] }, kept)], [], "turning off or clearing");
  assert.deepEqual([...promotions.promotionFeatures({ productIds: ["p3"] }, kept)], ["advancedCoupons"], "a product it did not cover");
});

function codeRoute(path, seller, extra = {}) {
  const { prisma, tables } = memoryPrisma(
    {
      user: [{ id: "seller_1", ...seller }],
      website: [{ id: "web_1", ownerId: "seller_1" }],
      checkoutButton: [{ id: "btn_1", websiteId: "web_1" }],
      discountCode: [],
      ...extra,
    },
    {}
  );
  // The website lookup with its buttons and code count, the way the route asks for it.
  prisma.website.findFirst = async () => ({ id: "web_1", buttons: [{ id: "btn_1" }], _count: { discountCodes: 0 } });
  return loadModule(path, {
    "@/lib/prisma": { prisma },
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/api": { ok: (data, init) => Response.json({ error: false, ...data }, init), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
  }, pure).then((route) => ({ route, tables }));
}

const post = (route, body) => route.POST(new Request("https://quickpay.example/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "web_1" }) });

test("website codes: Free creates basic codes, scheduling and product scoping need Pro", async () => {
  const free = await codeRoute("src/app/api/websites/[id]/codes/route.js", FREE);
  const basic = await post(free.route, { code: "BASIC10", percentOff: 10, maxUses: 3, expiresAt: new Date(Date.now() + DAY).toISOString() });
  assert.equal(basic.status, 201);
  const scheduled = await post(free.route, { code: "LATER", percentOff: 10, startsAt: new Date(Date.now() + DAY).toISOString() });
  assert.equal(scheduled.status, 403);
  const body = await scheduled.json();
  assert.equal(body.code, "plan_feature");
  assert.match(body.message, /Scheduled promotions: available on the Pro plan/);
  assert.equal((await post(free.route, { code: "ONLY", percentOff: 10, productIds: ["btn_1"] })).status, 403);
  assert.equal(free.tables.discountCode.length, 1);

  const pro = await codeRoute("src/app/api/websites/[id]/codes/route.js", PRO);
  assert.equal((await post(pro.route, { code: "LATER", percentOff: 10, startsAt: new Date(Date.now() + DAY).toISOString(), productIds: ["btn_1"] })).status, 201);
});

test("affiliates: Free cannot add or turn one back on, but keeps editing and turning off the ones it has", async () => {
  const { prisma, tables } = memoryPrisma({
    user: [{ id: "seller_1", email: "owner@shop.example", ...FREE }],
    affiliate: [{ id: "aff_1", sellerId: "seller_1", name: "Alex", code: "ALEX", email: null, active: false, commissionPercent: 10, userId: null }],
  });
  const deps = {
    "@/lib/prisma": { prisma },
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/api": { ok: (data, init) => Response.json({ error: false, ...data }, init), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/affiliate-accounts": { AFFILIATE_SELECT: { id: true, name: true, active: true }, affiliateView: (row) => row },
  };
  const create = await loadModule("src/app/api/affiliates/route.js", deps, pure);
  const refused = await create.POST(new Request("https://quickpay.example/x", { method: "POST", body: JSON.stringify({ name: "Mia", code: "MIA", commissionPercent: 10 }) }));
  assert.equal(refused.status, 403);
  assert.match((await refused.json()).message, /Affiliates: available on the Pro plan/);

  const edit = await loadModule("src/app/api/affiliates/[id]/route.js", deps, pure);
  const patch = (body) => edit.PATCH(new Request("https://quickpay.example/x", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "aff_1" }) });
  assert.equal((await patch({ active: true })).status, 403, "turning back on is like adding");
  assert.equal((await patch({ commissionPercent: 12 })).status, 200, "editing what exists works");
  assert.equal(Number(tables.affiliate[0].commissionPercent), 12);

  tables.user[0].accountType = "PRO";
  assert.equal((await patch({ active: true })).status, 200);
  tables.user[0].accountType = "BASIC";
  assert.equal((await patch({ active: false })).status, 200, "turning off always works");
});

function notifier({ website = {}, guild = null, sales = [], codes = [], revenue = 0, limitOk = () => true } = {}) {
  const posts = [];
  const milestones = new Set();
  const db = {
    sale: {
      findUnique: async ({ where }) => sales.find((sale) => sale.id === where.id) ?? null,
      count: async () => sales.length,
      aggregate: async () => ({ _sum: { amount: revenue } }),
    },
    website: { findUnique: async () => ({ id: "web_1", ownerId: "seller_1", notifyWebhookUrl: "https://discord.com/api/webhooks/1/site", notifications: null, ...website }) },
    guild: { findUnique: async () => guild },
    guildProduct: { findFirst: async () => ({ id: "gp_1", name: "Key", useCodes: true }) },
    productCode: { count: async ({ where }) => codes.filter((code) => code.productId === where.productId && (where.saleId === undefined || code.saleId === where.saleId)).length },
    sellerMilestone: {
      create: async ({ data }) => {
        const key = `${data.targetId}:${data.key}`;
        if (milestones.has(key)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
        milestones.add(key);
        return { id: key };
      },
    },
    $queryRaw: async () => [],
  };
  const fetch = async (url, init) => {
    posts.push({ url, body: JSON.parse(init.body) });
    return { ok: true };
  };
  const limit = async (key) => ({ ok: key.includes("held") ? true : limitOk(key) });
  return loadModule("src/lib/seller-notifications.js", {
    "@/lib/prisma": { prisma: db },
    "@/lib/rate-limit": { rateLimit: limit, limitKey: (key) => key },
    "@/lib/discord-webhook": { discordWebhookUrl: (value) => value },
    "@/lib/stored-secret": { openSecret: (_kind, _id, value) => value },
  }, { ...pure, fetch, AbortSignal, process: { env: {} } }).then((module) => ({ module, posts, db, limit }));
}

const SALE = { id: "sale_1", sellerId: "seller_1", websiteId: "web_1", guildId: null, productId: null, itemName: "VIP @everyone", amount: 25, currency: "EUR", customerEmail: "buyer@private.example", discordUserId: "123456789012345678" };

test("website notifications post only what was turned on, with no email, Discord id or mention", async () => {
  const off = await notifier({ sales: [SALE] });
  assert.equal(await off.module.notifySeller({ event: "sale", saleId: "sale_1" }), 0, "nothing is on by default");

  const on = await notifier({ sales: [SALE], website: { notifications: { sale: true, refund: true, disputeOpened: true, disputeClosed: true } } });
  for (const event of ["sale", "refund", "dispute_opened", "dispute_closed"]) await on.module.notifySeller({ event, saleId: "sale_1", outcome: "won" });
  assert.equal(on.posts.length, 4);
  const text = JSON.stringify(on.posts);
  assert.ok(!text.includes("buyer@private.example"));
  assert.ok(!text.includes("123456789012345678"));
  assert.ok(!text.includes("@everyone"), "mentions are defused");
  assert.match(on.posts[0].body.embeds[0].description, /Buyer #[0-9a-f]{6}/);
  assert.deepEqual(on.posts[0].body.allowed_mentions, { parse: [] });
  for (const kind of ["renewed", "failed"]) {
    const message = settings.notificationMessage(kind === "renewed" ? "subscriptionRenewed" : "subscriptionFailed", { product: "Club", amount: 5, currency: "EUR", buyer: settings.buyerLabel("s", "x@y.example") });
    assert.ok(!JSON.stringify(message).includes("x@y.example"));
  }
});

test("a milestone is posted once, even when the same sale event arrives twice", async () => {
  const sales = Array.from({ length: 100 }, (_, index) => ({ ...SALE, id: `sale_${index + 1}` }));
  const h = await notifier({ sales, revenue: 1000, website: { notifications: { milestones: true, milestoneSales: 50, milestoneRevenue: 1000 } } });
  await h.module.notifySeller({ event: "sale", saleId: "sale_100" });
  await h.module.notifySeller({ event: "sale", saleId: "sale_100" });
  const titles = h.posts.map((post) => post.body.embeds[0].description);
  assert.deepEqual(titles, ["100 sales so far.", "Revenue passed 1000.00 EUR."]);
  assert.deepEqual(plain(settings.reachedMilestones({ salesCount: 149, salesEvery: 50 })), [{ kind: "sales", key: "sales:100", value: 100 }]);
});

test("Discord servers get low stock once per stock level, and bursts are held back instead of flooding the channel", async () => {
  const codes = [{ productId: "gp_1", saleId: "s1" }, { productId: "gp_1", saleId: null }, { productId: "gp_1", saleId: null }];
  const guild = { id: "g1", notifyOnSale: true, webhookUrl: "https://discord.com/api/webhooks/2/guild", notifications: { lowStock: true, lowStockThreshold: 3 } };
  const h = await notifier({ guild, codes, sales: [{ ...SALE, websiteId: null, guildId: "g1", productId: "gp_1" }] });
  await h.module.notifySeller({ event: "sale", saleId: "sale_1" });
  await h.module.notifySeller({ event: "sale", saleId: "sale_1" });
  assert.equal(h.posts.length, 1);
  assert.match(h.posts[0].body.embeds[0].description, /2 codes left/);

  let calls = 0;
  const busy = await notifier({ sales: [SALE], website: { notifications: { sale: true } }, limitOk: () => ++calls <= 1 });
  await busy.module.notifySeller({ event: "sale", saleId: "sale_1" });
  await busy.module.notifySeller({ event: "sale", saleId: "sale_1" });
  assert.equal(busy.posts.length, 1, "the second post in the burst is held back");
});

test("seller notifications never throw, so a payment is never affected", async () => {
  const h = await notifier({ sales: [SALE], website: { notifications: { sale: true } } });
  h.db.sale.findUnique = async () => {
    throw new Error("database down");
  };
  const errors = console.error;
  console.error = () => {};
  try {
    assert.equal(await h.module.notifySeller({ event: "sale", saleId: "sale_1" }), 0);
    assert.equal(await h.module.notifySubscriptionEvent({ websiteId: "web_1", kind: "renewed", product: "x", amount: 1, currency: "eur" }), false);
  } finally {
    console.error = errors;
  }
});

test("notification settings: off by default, new events and destinations are the gated part", () => {
  const stored = settings.websiteNotificationsOf(null);
  assert.equal(stored.sale, false);
  const next = settings.websiteNotificationsInput({ sale: true, milestoneSales: 25 }, null).value;
  assert.deepEqual([...settings.turnedOn(stored, next, settings.WEBSITE_EVENTS)], ["sale"]);
  assert.deepEqual([...settings.turnedOn(next, { ...next, sale: false }, settings.WEBSITE_EVENTS)], [], "turning off is never gated");
  assert.match(settings.websiteNotificationsInput({ milestoneSales: 2 }).error, /from 5/);
  const extras = settings.guildExtrasInput({ lowStock: true }, null).value;
  assert.deepEqual([...settings.turnedOn(settings.guildExtrasOf(null), extras, settings.GUILD_EXTRA_EVENTS)], ["lowStock"]);
});
