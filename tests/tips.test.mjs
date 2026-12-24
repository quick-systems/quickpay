import assert from "node:assert/strict";
import { test } from "node:test";

import { checkoutThemeModule, loadModule } from "./helpers.mjs";

const globals = { Intl, Math, JSON, URL, RegExp, String, Number, Array, Object, Date };
const tipInput = () => loadModule("src/lib/tip-input.js", {}, globals);
const tipText = () => loadModule("src/lib/tip-text.js", {}, globals);
const goalProgress = () => loadModule("src/lib/goal-progress.js", {}, globals);
const tipFeed = () => loadModule("src/lib/tip-feed.js", {}, globals);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("sellers set a range in the product's currency, with up to four quick amounts inside it", async () => {
  const { parseTipSettings } = await tipInput();
  assert.deepEqual(plain(parseTipSettings({ min: "5", max: "500", suggested: ["25", "5", "10", "10", ""] }, "EUR").value), { min: 5, max: 500, suggested: [5, 10, 25] });
  assert.deepEqual(plain(parseTipSettings({}, "PLN").value), { min: 2, max: 100000, suggested: [] });
  assert.deepEqual(plain(parseTipSettings({ min: "4,99", max: "20", suggested: "5 7,50" }, "PLN").value), { min: 4.99, max: 20, suggested: [5, 7.5] });
  assert.equal(parseTipSettings(null, "EUR").value, null);
  assert.equal(parseTipSettings({ min: "1.99" }, "USD").error, "The minimum must be at least 2.00 USD");
  assert.equal(parseTipSettings({ min: "150" }, "JPY").error, "The minimum must be at least 200 JPY");
  assert.equal(parseTipSettings({ min: "250.5" }, "JPY").error, "The minimum in JPY must be a whole number");
  assert.equal(parseTipSettings({ max: "100000.01" }, "EUR").error, "The maximum can be at most 100000");
  assert.equal(parseTipSettings({ min: 50, max: 10 }, "EUR").error, "The minimum cannot be above the maximum");
  assert.equal(parseTipSettings({ min: 5, max: 50, suggested: [100] }, "EUR").error, "Suggested amounts must be between 5.00 and 50.00 EUR");
  assert.equal(parseTipSettings({ min: 5, max: 50, suggested: [5, 10, 15, 20, 25] }, "EUR").error, "Pick at most 4 suggested amounts");
  assert.equal(parseTipSettings("lots", "EUR").error, "Tip settings are not valid");
});

test("a supporter's amount must sit in the range and be a real amount of the currency", async () => {
  const { parseTipAmount, tipSettingsOf } = await tipInput();
  const range = { min: 5, max: 500, suggested: [] };
  assert.deepEqual(plain(parseTipAmount("12,50", range, "EUR")), { value: 12.5, minor: 1250 });
  assert.deepEqual(plain(parseTipAmount(5, range, "EUR")), { value: 5, minor: 500 });
  assert.deepEqual(plain(parseTipAmount("500", range, "EUR")), { value: 500, minor: 50000 });
  const refused = "Enter an amount from 5.00 EUR to 500.00 EUR.";
  for (const value of ["4.99", "500.01", "12.345", "-10", "1e3", "", null, "ten", { amount: 10 }, Number.NaN, Infinity]) {
    assert.equal(parseTipAmount(value, range, "EUR").error, refused, String(value));
  }
  assert.equal(parseTipAmount("250.5", { min: 200, max: 5000, suggested: [] }, "JPY").error, "Enter an amount from 200 JPY to 5000 JPY.");
  assert.deepEqual(plain(parseTipAmount("250", { min: 200, max: 5000, suggested: [] }, "JPY")), { value: 250, minor: 250 });
  assert.equal(parseTipAmount("10", null, "EUR").error, "This product has a fixed price");
  assert.equal(tipSettingsOf({ min: 5, max: 1 }, "EUR"), null, "broken stored settings fall back to the fixed price");
  assert.equal(tipSettingsOf({ min: 1.5, max: 10 }, "EUR"), null, "stored settings below the platform minimum are not trusted");
});

test("names and messages are cleaned, kept short and refused when they carry links", async () => {
  const { parseSupporter, LINK_ERROR, TIP_MESSAGE_MAX } = await tipText();
  assert.deepEqual(plain(parseSupporter({ name: "  Al​ex‮ ", message: "Great\n\nstream\u0007!" }).value), { name: "Alex", message: "Great stream !" });
  assert.deepEqual(plain(parseSupporter({}).value), { name: null, message: null });
  assert.equal(parseSupporter({ name: "x".repeat(33) }).error, "Your name can be at most 32 characters.");
  assert.equal(parseSupporter({ message: "y".repeat(TIP_MESSAGE_MAX + 1) }).error, "Your message can be at most 200 characters.");
  assert.equal(parseSupporter({ message: "ż".repeat(TIP_MESSAGE_MAX) }).value.message.length, TIP_MESSAGE_MAX);
  for (const message of ["see https://x.y", "www.spam.example", "join discord.gg/abc", "discord . gg / abc", "visit spam.com now", "spam (dot) com", "mail me at a@b.de", "HTTP://SHOUT.IO"]) {
    assert.equal(parseSupporter({ message }).error, LINK_ERROR, message);
  }
  assert.equal(parseSupporter({ name: "bestshop.gg" }).error, LINK_ERROR);
  for (const message of ["e.g. thanks", "3.50 for coffee", "Love it.Thanks", "GG wp", "ok...", "100%!"]) {
    assert.equal(parseSupporter({ message }).error, undefined, message);
  }
});

test("blocked words are masked in public text, including disguised spellings, without touching innocent words", async () => {
  const { maskTipText, isFlagged } = await tipText();
  assert.equal(maskTipText("fuuuck yeah"), "f***** yeah");
  assert.equal(maskTipText("sh1t happens"), "s*** happens");
  assert.equal(maskTipText("kurwa mać"), "k**** mać");
  assert.equal(maskTipText("Ты сука"), "Ты с***");
  assert.equal(maskTipText("Hurensohn!"), "H********!");
  assert.equal(maskTipText("n1gg3r"), "n*****");
  for (const clean of ["Scunthorpe united", "classy pass", "Fukuoka trip", "nice pic", "cześć z Polski", "Grüße aus Köln", "Niger river"]) {
    assert.equal(maskTipText(clean), clean, clean);
    assert.equal(isFlagged(clean), false, clean);
  }
  assert.equal(isFlagged("what the fuck"), true);
  assert.equal(maskTipText(null), null);
});

test("checkout metadata becomes a tip on the sale, cleaned again on the way in", async () => {
  const { tipCreate, tipMetadata } = await tipText();
  assert.deepEqual(plain(tipMetadata({ name: "Ola", message: null })), { tip: "1", tip_name: "Ola", tip_message: "" });
  assert.deepEqual(plain(tipCreate({ tip: "1", tip_name: " Ola ", tip_message: "hi https://x.y" }, "user_1")), {
    tip: { create: { sellerId: "user_1", name: "Ola", message: null } },
  });
  assert.equal(tipCreate({ tip: "1", tip_name: "x".repeat(80), tip_message: "" }, "user_1").tip.create.name, "x".repeat(32));
  assert.deepEqual(plain(tipCreate({ button_id: "btn_1" }, "user_1")), {});
  assert.deepEqual(plain(tipCreate({ tip: "1" }, null)), {});
});

// Applies the subset of Prisma filters that goalSalesWhere produces.
function matches(row, where) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === "AND") return condition.every((part) => matches(row, part));
    if (key === "OR") return condition.some((part) => matches(row, part));
    const value = row[key];
    if (condition === null) return value === null || value === undefined;
    if (condition instanceof Date) return value?.getTime() === condition.getTime();
    if (typeof condition !== "object") return value === condition;
    if ("in" in condition) return condition.in.includes(value);
    if ("not" in condition) return value !== null && value !== undefined && value !== condition.not;
    if ("gte" in condition || "lte" in condition) {
      return (!condition.gte || value >= condition.gte) && (!condition.lte || value <= condition.lte);
    }
    throw new Error(`unsupported filter on ${key}`);
  });
}

function totals(sales, where) {
  const kept = sales.filter((sale) => matches(sale, where));
  return {
    amount: kept.reduce((sum, sale) => sum + sale.amount, 0),
    refunded: kept.reduce((sum, sale) => sum + (sale.refundedAmount ?? 0), 0),
    count: kept.length,
  };
}

test("goal progress counts paid sales of the linked products in its window and currency, minus refunds", async () => {
  const { goalSalesWhere, goalProgress: progress } = await goalProgress();
  const day = (n) => new Date(Date.UTC(2026, 11, n, 12));
  const goal = {
    ownerId: "user_1",
    currency: "EUR",
    targetAmount: 100,
    startsAt: day(1),
    deadline: day(20),
    buttonIds: ["btn_tip", "btn_kit"],
    guildProductIds: ["gprod_tip"],
  };
  const sale = (extra) => ({
    sellerId: "user_1",
    currency: "EUR",
    source: "WEBSITE",
    buttonId: "btn_tip",
    productId: null,
    refundedAt: null,
    refundedAmount: null,
    disputeOutcome: null,
    createdAt: day(5),
    ...extra,
  });
  const sales = [
    sale({ amount: 25 }),
    sale({ amount: 30, refundedAmount: 10 }),
    sale({ amount: 40, refundedAt: day(6), refundedAmount: 40 }),
    sale({ amount: 15, buttonId: "btn_kit" }),
    sale({ amount: 10, source: "GUILD", buttonId: null, productId: "gprod_tip" }),
    sale({ amount: 50, disputeOutcome: "lost" }),
    sale({ amount: 5, disputeOutcome: "won" }),
    sale({ amount: 99, currency: "PLN" }),
    sale({ amount: 99, buttonId: "btn_other" }),
    sale({ amount: 99, source: "GUILD", buttonId: null, productId: "gprod_other" }),
    sale({ amount: 99, sellerId: "user_2" }),
    sale({ amount: 99, createdAt: day(1 - 1) }),
    sale({ amount: 99, createdAt: day(21) }),
    sale({ amount: 99, source: "GUILD", buttonId: "btn_tip", productId: null }),
  ];

  const where = goalSalesWhere(goal);
  const sums = totals(sales, where);
  assert.deepEqual(sums, { amount: 85, refunded: 10, count: 5 });

  const now = day(10).getTime();
  const result = progress(goal, sums, now);
  assert.deepEqual(plain(result), {
    raised: 75,
    target: 100,
    currency: "EUR",
    percent: 75,
    reached: false,
    ended: false,
    supporters: 5,
    deadline: day(20).toISOString(),
    period: null,
    resetsAt: null,
  });

  const half = progress({ ...goal, targetAmount: 150 }, sums, now);
  assert.equal(half.percent, 50);
  assert.equal(progress({ ...goal, targetAmount: 75 }, sums, now).reached, true);
  assert.equal(progress({ ...goal, targetAmount: 60 }, sums, now).percent, 100, "the bar stops at 100 percent");
  assert.equal(progress({ ...goal, targetAmount: 1000 }, { amount: 333.33, refunded: 0, count: 1 }, now).percent, 33.3);
  assert.equal(progress(goal, { amount: 10, refunded: 30, count: 1 }, now).raised, 0, "refunds never push a goal below zero");
  assert.equal(progress(goal, sums, day(25).getTime()).ended, true);
  assert.equal(progress({ ...goal, currency: "JPY" }, { amount: 1000.4, refunded: 0, count: 1 }, now).raised, 1000);
  assert.equal(goalSalesWhere({ ...goal, buttonIds: [], guildProductIds: [] }), null, "a goal without products counts nothing");
  const open = goalSalesWhere({ ...goal, deadline: null });
  assert.equal(totals([sale({ amount: 7, createdAt: day(28) })], open).count, 1, "without an end date later sales count");
});

test("goal input links only the seller's own products in the goal's currency", async () => {
  const { parseGoalInput, parseDeadline } = await goalProgress();
  const owned = {
    buttons: [
      { id: "btn_tip", currency: "EUR" },
      { id: "btn_pln", currency: "PLN" },
    ],
    guildProducts: [{ id: "gprod_tip", currency: "EUR" }],
  };
  const now = Date.UTC(2026, 11, 13);
  const body = { title: "  New mic ", targetAmount: "120,50", currency: "eur", deadline: "2026-12-31", buttonIds: ["btn_tip", "btn_tip"], guildProductIds: ["gprod_tip"] };
  assert.deepEqual(plain(parseGoalInput(body, owned, { now }).data), {
    title: "New mic",
    currency: "EUR",
    targetAmount: 120.5,
    deadline: "2026-12-31T23:59:59.999Z",
    period: null,
    timezone: null,
    locale: null,
    look: null,
    buttonIds: ["btn_tip"],
    guildProductIds: ["gprod_tip"],
  });
  assert.equal(parseGoalInput({ ...body, locale: "de" }, owned, { now }).data.locale, "de");
  assert.equal(parseGoalInput({ ...body, locale: "xx" }, owned, { now }).error, "Unsupported language");
  assert.deepEqual(plain(parseGoalInput({ locale: "ja" }, owned, { now, current: { currency: "EUR" } }).data), { locale: "ja" }, "the language can change on its own");
  assert.deepEqual(plain(parseGoalInput({ locale: null }, owned, { now, current: { currency: "EUR" } }).data), { locale: null });
  assert.equal(parseGoalInput({ ...body, buttonIds: ["btn_pln"] }, owned, { now }).error, "Every linked product must be priced in EUR");
  assert.equal(parseGoalInput({ ...body, buttonIds: ["btn_someone_else"] }, owned, { now }).error, "One of the checkout buttons is not yours or no longer exists");
  assert.equal(parseGoalInput({ ...body, buttonIds: [], guildProductIds: [] }, owned, { now }).error, "Link at least one product to the goal");
  assert.equal(parseGoalInput({ ...body, title: " " }, owned, { now }).error, "Give the goal a title");
  assert.equal(parseGoalInput({ ...body, targetAmount: "0" }, owned, { now }).error, "Set a target above zero");
  assert.equal(parseDeadline("2026-12-12", now).error, "The end date has already passed");
  assert.equal(parseDeadline("2026-02-30", now).error, "Pick a valid end date");
  assert.equal(parseDeadline("", now).value, null);

  const current = { ...parseGoalInput(body, owned, { now }).data, deadline: new Date("2026-12-31T23:59:59.999Z") };
  const later = Date.UTC(2027, 0, 5);
  assert.deepEqual(plain(parseGoalInput({ title: "Mic", deadline: "2026-12-31" }, owned, { current, now: later }).data), { title: "Mic" }, "an unchanged past end date does not block other edits");
});

function feedDb({ settings = null, owner = { deletedAt: null }, tips = [] } = {}) {
  const calls = [];
  return {
    calls,
    tipSettings: {
      findUnique: async (args) => {
        calls.push(["tipSettings", args.where]);
        return settings && args.where.alertToken === settings.alertToken ? settings : null;
      },
    },
    user: { findUnique: async () => owner },
    tip: {
      findMany: async (args) => {
        calls.push(["tips", args.where]);
        return tips;
      },
    },
  };
}

const TOKEN = "TipsDemoAlertToken0000000000000A";

test("an alert overlay answers only to its current secret and shows public, masked tips", async () => {
  const { alertFeed, OVERLAY_TOKEN } = await tipFeed();
  assert.ok(OVERLAY_TOKEN.test(TOKEN));

  const malformed = feedDb({ settings: { userId: "user_1", alertToken: TOKEN } });
  for (const token of ["", "short", `${TOKEN}x`, "../../api/tips/settings000000000", null]) {
    assert.equal(await alertFeed(malformed, token), null);
  }
  assert.equal(malformed.calls.length, 0, "malformed tokens never reach the database");

  assert.equal(await alertFeed(feedDb({ settings: { userId: "user_1", alertToken: "OtherToken000000000000000000000B" } }), TOKEN), null, "a replaced token stops working");
  assert.equal(await alertFeed(feedDb({ settings: { userId: "user_1", alertToken: TOKEN }, owner: { deletedAt: new Date() } }), TOKEN), null, "a deleted seller's overlay goes dark");

  const at = new Date("2026-12-13T12:00:00Z");
  const db = feedDb({
    settings: { userId: "user_1", alertToken: TOKEN, testAlertAt: null },
    tips: [{ id: "tip_1", name: "Kuba", message: "kurwa, what a clutch", hidden: false, createdAt: at, sale: { amount: "5.00", currency: "PLN" } }],
  });
  const feed = await alertFeed(db, TOKEN, at.getTime() + 1000);
  assert.deepEqual(plain(feed), { tips: [{ id: "tip_1", name: "Kuba", message: "k****, what a clutch", amount: 5, currency: "PLN", at: at.toISOString() }], look: null });
  const where = db.calls.find(([kind]) => kind === "tips")[1];
  assert.equal(where.sellerId, "user_1");
  assert.equal(where.hidden, false, "hidden tips never reach the overlay");
  assert.equal(where.sale.refundedAt, null, "refunded tips never reach the overlay");

  const testing = feedDb({ settings: { userId: "user_1", alertToken: TOKEN, testAlertAt: new Date(at.getTime() - 20_000) } });
  assert.equal((await alertFeed(testing, TOKEN, at.getTime())).tips[0].test, true);
  const stale = feedDb({ settings: { userId: "user_1", alertToken: TOKEN, testAlertAt: new Date(at.getTime() - 120_000) } });
  assert.equal((await alertFeed(stale, TOKEN, at.getTime())).tips.length, 0);
});

test("overlay routes refuse unknown links and let the CDN answer repeat polls", async () => {
  const feed = await tipFeed();
  const pages = await loadModule("src/lib/overlay-pages.js", {}, globals);
  const route = await loadModule("src/app/api/overlay/alerts/[token]/route.js", {
    "@/lib/prisma": { prisma: feedDb({ settings: { userId: "user_1", alertToken: TOKEN, testAlertAt: null } }) },
    "@/lib/tip-feed": feed,
    "@/lib/overlay-pages": pages,
  }, globals);
  const params = (token) => ({ params: Promise.resolve({ token }) });
  const missing = await route.GET(new Request("https://quickpay.test/x"), params("NotTheRightToken000000000000000Z"));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cdn-cache-control"), "public, max-age=30");
  const ok = await route.GET(new Request("https://quickpay.test/x"), params(TOKEN));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cdn-cache-control"), "public, max-age=4");
  assert.equal(ok.headers.get("cache-control"), "public, max-age=0, must-revalidate");

  const html = pages.alertOverlayPage({ token: TOKEN, options: pages.overlayOptions(new URLSearchParams("lang=pl&accent=%2300ff00&duration=99&currency=PLN")) });
  assert.match(html, /background:transparent!important/);
  assert.match(html, /Nowy napiwek/);
  assert.match(html, /--accent:#00ff00/);
  assert.match(html, /"duration":8000/);
  const hostile = pages.overlayOptions(new URLSearchParams("lang=xx&accent=red;}body{display:none&duration=4"));
  assert.deepEqual([hostile.locale, hostile.accent, hostile.duration], ["en", "#b66dff", 4000]);
});

test("a goal overlay link resolves only while the goal and its seller exist", async () => {
  const goal = { id: "goal_0123456789abcdef", ownerId: "user_1", overlayToken: "TipsDemoGoalToken00000000000000G" };
  let owner = { deletedAt: null };
  const prisma = {
    goal: { findUnique: async ({ where }) => (where.overlayToken === goal.overlayToken || where.id === goal.id ? goal : null) },
    user: { findUnique: async () => owner },
  };
  const goals = await loadModule("src/lib/goals.js", { "@/lib/prisma": { prisma } }, globals);
  assert.deepEqual(plain(await goals.goalByOverlayToken("TipsDemoGoalToken00000000000000G")), { ...goal, ownerPro: false });
  assert.equal(await goals.goalByOverlayToken("TipsDemoGoalToken00000000000000H"), null);
  assert.equal(await goals.goalByOverlayToken("goal_0123456789abcdef"), null, "the public goal id is not an overlay secret");
  assert.deepEqual(plain(await goals.goalById("goal_0123456789abcdef")), { ...goal, ownerPro: false });
  assert.equal(await goals.goalById("goal_' OR 1=1"), null);
  const shown = goals.publicGoal(goal, { raised: 12, target: 100, currency: "EUR", percent: 12, reached: false, ended: false, supporters: 3, deadline: null });
  assert.deepEqual(Object.keys(shown).sort(), ["colors", "currency", "deadline", "ended", "label", "percent", "raised", "reached", "target", "title"]);
  assert.equal("id" in shown, false, "the overlay feed never hands out the goal id the token-free route answers to");
  owner = { deletedAt: new Date() };
  assert.equal(await goals.goalByOverlayToken("TipsDemoGoalToken00000000000000G"), null);
  assert.equal(await goals.goalById("goal_0123456789abcdef"), null);
});

test("a tip checkout charges the supporter's amount, carries the message and refuses bad input before Stripe", async () => {
  const created = [];
  const button = {
    id: "btn_tip",
    name: "Support the stream",
    price: 5,
    currency: "EUR",
    tipSettings: { min: 2, max: 500, suggested: [5, 10] },
    redirectUrl: null,
    website: { domainVerifiedAt: new Date(0), domain: "https://nova.example", redirectUrl: null, checkoutTheme: null, locale: "en", owner: { stripeAccountId: "acct_nova", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => button } } },
    "@/lib/stripe": {
      getStripe: () => ({ checkout: { sessions: { create: async (params) => { created.push(params); return { client_secret: "cs_secret" }; } } } }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_platform",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: (amount, percent) => Math.round((amount * percent) / 100) },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.9", networkKey: (value) => value, tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/billing-documents": { buyerInvoiceParams: () => ({}), buyerInvoicesFor: async () => null },
    "@/lib/payment-methods": { ensurePaymentMethodDomain: async () => {} },
  }, { process: { env: {} }, ...globals });
  const post = (body) =>
    route.POST(new Request("https://quickpay.test/api/checkout-session", { method: "POST", body: JSON.stringify({ website_id: "web_1", button_id: "btn_tip", ...body }) }));

  const paid = await post({ amount: "12,50", tip_name: " Ola ", tip_message: "Good luck!" });
  assert.equal(paid.status, 200);
  assert.equal(created.length, 1);
  assert.equal(created[0].line_items[0].price_data.unit_amount, 1250);
  assert.equal(created[0].payment_intent_data.application_fee_amount, 63);
  assert.deepEqual(plain(created[0].metadata), { website_id: "web_1", button_id: "btn_tip", button_name: "Support the stream", tip: "1", tip_name: "Ola", tip_message: "Good luck!" });

  for (const [body, field] of [
    [{ amount: "1" }, "amount"],
    [{ amount: "501" }, "amount"],
    [{}, "amount"],
    [{ amount: "10", tip_message: "free stuff at spam.com" }, "supporter"],
    [{ amount: "10", tip_name: "n".repeat(40) }, "supporter"],
  ]) {
    const response = await post(body);
    assert.equal(response.status, 422, JSON.stringify(body));
    assert.equal((await response.json()).field, field);
  }
  assert.equal(created.length, 1, "refused tips never create a Stripe session");

  button.tipSettings = null;
  await post({ amount: "1", tip_message: "ignored" });
  assert.equal(created[1].line_items[0].price_data.unit_amount, 500, "a fixed price button ignores a posted amount");
  assert.equal(created[1].metadata.tip, undefined);
});
