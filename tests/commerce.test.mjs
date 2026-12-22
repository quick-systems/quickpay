import assert from "node:assert/strict";
import { test } from "node:test";

import { checkoutThemeModule, loadModule } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const currencies = await loadModule("src/lib/currencies.js", {}, pure);
const discounts = await loadModule("src/lib/discounts.js", { "@/lib/currencies": currencies }, pure);
const affiliates = await loadModule("src/lib/affiliates.js", { "@/lib/currencies": currencies }, pure);
const pages = await loadModule("src/lib/product-pages.js", {}, pure);
const qr = await loadModule("src/lib/qr.js", {}, { ...pure, TextEncoder });

const NOW = new Date("2026-12-13T12:00:00Z");
const plain = (value) => JSON.parse(JSON.stringify(value));
const code = (overrides = {}) => ({
  id: "code_1",
  code: "SUMMER",
  active: true,
  kind: "percent",
  percentOff: 20,
  amountOff: null,
  currency: null,
  expiresAt: null,
  productIds: [],
  maxUses: null,
  usedCount: 0,
  ...overrides,
});

test("website code input checks the code, the kind of discount, limits, the last day and the product scope", () => {
  const products = ["btn_a", "btn_b"];
  const ok = discounts.websiteCodeInput({ code: " summer20 ", kind: "percent", percentOff: 20, maxUses: "", expiresAt: "2027-01-01T23:59:59Z", productIds: ["btn_a", "btn_a"] }, { productIds: products, now: NOW });
  assert.deepEqual(JSON.parse(JSON.stringify(ok.data)), { code: "SUMMER20", kind: "percent", percentOff: 20, amountOff: null, currency: null, maxUses: null, expiresAt: "2027-01-01T23:59:59.000Z", productIds: ["btn_a"] });

  const amount = discounts.websiteCodeInput({ code: "FIVE", kind: "amount", amountOff: "4,99", currency: "eur" }, { productIds: products, now: NOW });
  assert.equal(amount.data.amountOff, 4.99);
  assert.equal(amount.data.currency, "EUR");
  assert.equal(amount.data.percentOff, 0);

  const bad = (body, options = {}) => discounts.websiteCodeInput({ code: "OK", kind: "percent", percentOff: 10, ...body }, { productIds: products, now: NOW, ...options }).error;
  assert.match(bad({ code: "a" }), /2-32/);
  assert.match(bad({ code: "NO SPACES" }), /2-32/);
  assert.match(bad({ percentOff: 0 }), /1 to 100/);
  assert.match(bad({ percentOff: 101 }), /1 to 100/);
  assert.match(bad({ percentOff: 12.5 }), /1 to 100/);
  assert.match(bad({ kind: "amount", amountOff: "1.5", currency: "JPY" }), /whole numbers/);
  assert.match(bad({ kind: "amount", amountOff: "5", currency: "XYZ" }), /currency/);
  assert.match(bad({ kind: "amount", amountOff: "0", currency: "EUR" }), /amount/);
  assert.match(bad({ maxUses: 0 }), /Max uses/);
  assert.match(bad({ expiresAt: "2026-12-01T00:00:00Z" }), /future/);
  assert.match(bad({ expiresAt: "soon" }), /valid end date/);
  assert.match(bad({ productIds: ["btn_other"] }), /not on this website/);
  assert.match(bad({ kind: "free" }), /percent or a fixed amount/);

  const current = code({ usedCount: 7, maxUses: 10 });
  assert.match(discounts.websiteCodeInput({ maxUses: 5 }, { productIds: products, current }).error, /already used 7/);
  assert.deepEqual(plain(discounts.websiteCodeInput({ active: false }, { productIds: products, current }).data), { active: false });
  assert.equal(discounts.websiteCodeInput({ code: "RENAMED", active: true }, { productIds: products, current }).data.code, undefined, "codes cannot be renamed");
});

test("a code takes the right amount off, never below the minimum, and only where it applies", () => {
  const apply = (c, extra = {}) => discounts.applyCode(c, { productId: "btn_a", amountMinor: 1000, currency: "EUR", now: NOW, ...extra });
  assert.deepEqual(plain(apply(code())), { ok: true, discountMinor: 200, totalMinor: 800 });
  assert.deepEqual(plain(apply(code({ percentOff: 15 }), { amountMinor: 999 })), { ok: true, discountMinor: 150, totalMinor: 849 });
  assert.deepEqual(plain(apply(code({ kind: "amount", amountOff: 2.5, currency: "EUR" }))), { ok: true, discountMinor: 250, totalMinor: 750 });
  assert.deepEqual(plain(apply(code({ kind: "amount", amountOff: 500, currency: "JPY" }), { amountMinor: 1200, currency: "JPY" })), { ok: true, discountMinor: 500, totalMinor: 700 });
  assert.deepEqual(plain(apply(code({ percentOff: 100 }))), { ok: true, discountMinor: 800, totalMinor: 200 }, "a 100% code still charges the 2.00 minimum");
  assert.equal(apply(code(), { amountMinor: 200 }).reason, "minimum");
  assert.equal(apply(code({ kind: "amount", amountOff: 5, currency: "USD" })).reason, "currency");
  assert.equal(apply(code({ productIds: ["btn_b"] })).reason, "product");
  assert.equal(apply(code({ productIds: ["btn_a"] })).ok, true);
  assert.equal(apply(code({ active: false })).reason, "invalid");
  assert.equal(apply(null).reason, "invalid");
  assert.equal(apply(code({ expiresAt: new Date(NOW.getTime() - 1) })).reason, "expired");
  assert.equal(apply(code({ expiresAt: new Date(NOW.getTime() + 1) })).ok, true);
  assert.equal(apply(code({ maxUses: 3, usedCount: 3 })).reason, "used_up");
  assert.equal(apply(code({ maxUses: 3, usedCount: 2 }), { held: 1 }).reason, "used_up", "open checkouts holding a use count");
  assert.equal(apply(code({ maxUses: 3, usedCount: 1 }), { held: 1 }).ok, true);
  assert.equal(discounts.couponId("code_1", "EUR", 250), "qp_code_1_eur_250");
  assert.equal(discounts.codeState(code({ maxUses: 1, usedCount: 1 }), NOW), "used_up");
  assert.equal(discounts.codeState(code({ active: false }), NOW), "off");
});

test("commission follows what the buyer paid, goes down with refunds and disappears with a lost dispute", () => {
  const referral = (overrides = {}) => ({ amountMinor: 1000, refundedMinor: 0, reversed: false, commissionPercent: "12.5", currency: "EUR", paidMinor: null, ...overrides });
  assert.equal(affiliates.commissionMinor(referral()), 125);
  assert.equal(affiliates.commissionMinor(referral({ refundedMinor: 400 })), 75);
  assert.equal(affiliates.commissionMinor(referral({ refundedMinor: 1000 })), 0);
  assert.equal(affiliates.commissionMinor(referral({ reversed: true })), 0);
  assert.equal(affiliates.referralStatus(referral()), "unpaid");
  assert.equal(affiliates.referralStatus(referral({ refundedMinor: 1000 })), "void");
  assert.equal(affiliates.referralStatus(referral({ paidMinor: 125 })), "paid");
  assert.equal(affiliates.referralStatus(referral({ paidMinor: 125, refundedMinor: 1000 })), "overpaid");

  const list = [referral(), referral({ refundedMinor: 400 }), referral({ currency: "PLN", amountMinor: 5000, commissionPercent: 10 }), referral({ paidMinor: 125, refundedMinor: 1000 })];
  const payouts = [{ currency: "EUR", amountMinor: 125 }];
  // Without a hold period every commission is approved, so the original fields keep their meaning.
  const lines = JSON.parse(JSON.stringify(affiliates.balances(list, payouts))).map(({ currency, salesMinor, earnedMinor, paidMinor, owedMinor, count }) => ({ currency, salesMinor, earnedMinor, paidMinor, owedMinor, count }));
  assert.deepEqual(lines, [
    { currency: "PLN", salesMinor: 5000, earnedMinor: 500, paidMinor: 0, owedMinor: 500, count: 1 },
    { currency: "EUR", salesMinor: 1600, earnedMinor: 200, paidMinor: 125, owedMinor: 75, count: 3 },
  ]);
});

test("a typed affiliate code beats a remembered link, and a link only counts inside the seller's window", () => {
  const day = 24 * 60 * 60 * 1000;
  const now = NOW.getTime();
  const typed = { id: "aff_t", active: true };
  const linked = { id: "aff_l", active: true };
  assert.equal(affiliates.pickAttribution({ typed, linked, linkedAt: now, days: 30, now }).source, "code");
  assert.equal(affiliates.pickAttribution({ linked, linkedAt: now - 29 * day, days: 30, now }).affiliate.id, "aff_l");
  assert.equal(affiliates.pickAttribution({ linked, linkedAt: now - 31 * day, days: 30, now }), null);
  assert.equal(affiliates.pickAttribution({ linked, linkedAt: now - 31 * day, days: 60, now }).source, "link");
  assert.equal(affiliates.pickAttribution({ linked: { ...linked, active: false }, linkedAt: now, days: 30, now }), null);
  assert.equal(affiliates.pickAttribution({ linked, linkedAt: now + day, days: 30, now }), null, "a touch from the future is not trusted");
  assert.equal(affiliates.pickAttribution({ typed: { ...typed, active: false }, linked, linkedAt: now, days: 30, now }).source, "link");
  assert.match(affiliates.affiliateInput({ name: "Alex", code: "alex", commissionPercent: "10.555" }).error, /2 decimals/);
  assert.deepEqual(plain(affiliates.affiliateInput({ name: " Alex ", code: "alex", commissionPercent: "7,5", email: "Alex@Example.com" }).data), { name: "Alex", code: "ALEX", commissionPercent: 7.5, email: "alex@example.com" });
  assert.equal(affiliates.referralLink("https://shop.example/store?x=1", "ALEX"), "https://shop.example/store?x=1&ref=ALEX");
  assert.equal(affiliates.cookieDaysInput(0).error.length > 0, true);
  assert.equal(affiliates.cookieDaysInput(90).value, 90);
});

test("the commission CSV keeps formulas out of spreadsheets and states every amount after refunds", () => {
  const row = affiliates.referralCsvRow({
    createdAt: NOW,
    affiliate: { name: "=HYPERLINK()", code: "ALEX" },
    source: "link",
    sale: { itemName: "VIP" },
    currency: "JPY",
    amountMinor: 1000,
    refundedMinor: 400,
    reversed: false,
    commissionPercent: 10,
    paidMinor: null,
    paidAt: null,
  }, { holdDays: 14, now: NOW.getTime() });
  const csv = affiliates.toCsv(affiliates.REFERRAL_CSV_HEADER, [row]);
  // The original twelve columns come first, unchanged, so spreadsheets built on them keep working; new ones follow.
  assert.deepEqual([...affiliates.REFERRAL_CSV_HEADER.slice(0, 12)], ["date", "affiliate", "affiliate_code", "source", "product", "currency", "sale_amount", "refunded", "commission_percent", "commission", "status", "settled_at"]);
  assert.equal(
    csv.split("\n")[1],
    `"2026-12-13T12:00:00.000Z","'=HYPERLINK()","ALEX","link","VIP","JPY","1000","400","10.00","60","unpaid","",` +
      `"pending","unpaid","2026-12-27T12:00:00.000Z","","100","paid by the seller outside quickpay"`
  );
  // Array.map passes an index as the second argument: the default hold applies.
  assert.equal(affiliates.referralCsvRow({ createdAt: NOW, currency: "EUR", amountMinor: 100, refundedMinor: 0, commissionPercent: 10 }, 3).length, affiliates.REFERRAL_CSV_HEADER.length);
});

test("product pages need a valid address and are only public while on and while the seller can sell", () => {
  assert.equal(pages.slugInput("vip-rank-3k9").value, "vip-rank-3k9");
  assert.equal(pages.slugInput(" VIP-Rank ").value, "vip-rank");
  for (const bad of ["ab", "-vip", "vip-", "vip--rank", "vip rank", "a".repeat(49), "admin", "dash"]) {
    assert.ok(pages.slugInput(bad).error, bad);
  }
  assert.match(pages.suggestSlug("Zażółć VIP rank!", () => 0), /^zazolc-vip-rank-a{5}$/);
  assert.equal(pages.imageUrlInput("http://cdn.example/a.png").error, "Enter an https image link");
  assert.equal(pages.imageUrlInput("https://user:pw@cdn.example/a.png").error, "Enter an https image link");
  assert.equal(pages.imageUrlInput(" ").value, null);
  assert.match(pages.pageSettingsInput({ enabled: true }, { pageSlug: null }).error, /address/);
  assert.deepEqual(plain(pages.pageSettingsInput({ enabled: true, slug: "vip-rank" }, { pageSlug: null }).data), { pageSlug: "vip-rank", pageEnabled: true });
  assert.equal(pages.descriptionInput("a\r\n\n\n\nb").value, "a\n\nb");

  const button = (overrides = {}, owner = {}) => ({
    pageEnabled: true,
    pageSlug: "vip-rank",
    website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", owner: { deletedAt: null, deletionRequestedAt: null, ...owner } },
    ...overrides,
  });
  assert.equal(pages.pageVisible(button()), true);
  assert.equal(pages.pageVisible(button({ pageEnabled: false })), false);
  assert.equal(pages.pageVisible(button({ pageSlug: null })), false);
  assert.equal(pages.pageVisible(button({}, { deletedAt: new Date() })), false);
  assert.equal(pages.pageVisible(button({}, { deletionRequestedAt: new Date() })), false);
  assert.equal(pages.pageVisible(button({ website: { domain: "deleted-web_1.invalid", owner: { deletedAt: null } } })), false);
  assert.equal(pages.pageVisible(null), false);
});

test("QR codes have the size, finder patterns and timing a scanner expects", () => {
  const matrix = qr.qrMatrix("https://quickpay.kotelek.dev/p/vip-rank-ab3k9");
  assert.equal(matrix.length, 33, "47 bytes need version 4 at medium error correction");
  const finder = (x, y) => [0, 1, 2, 3, 4, 5, 6].every((i) => matrix[y][x + i] && matrix[y + 6][x + i] && matrix[y + i][x] && matrix[y + i][x + 6]);
  assert.ok(finder(0, 0) && finder(26, 0) && finder(0, 26));
  for (let i = 8; i < 25; i += 1) assert.equal(matrix[6][i], i % 2 === 0);
  assert.equal(matrix[25][8], true, "the dark module");
  assert.equal(qr.qrMatrix("x".repeat(300)).length, 69);
  assert.match(qr.qrSvg("hi"), /^<svg[^>]+viewBox="0 0 29 29"/);
});

function memoryDb({ codes = [], affiliatesList = [], holds = [] } = {}) {
  const db = {
    holds,
    discountCode: {
      findFirst: async ({ where }) => codes.find((row) => row.websiteId === where.websiteId && row.code === where.code) ?? null,
      findUnique: async ({ where }) => codes.find((row) => row.id === where.id) ?? null,
    },
    affiliate: {
      findFirst: async ({ where }) => affiliatesList.find((row) => row.sellerId === where.sellerId && row.code === where.code && (where.active === undefined || row.active === where.active)) ?? null,
    },
    discountRedemption: {
      count: async ({ where }) => holds.filter((hold) => hold.discountCodeId === where.discountCodeId && hold.status === "held" && hold.expiresAt > where.expiresAt.gt).length,
      create: async ({ data }) => {
        const hold = { id: `dred_${holds.length + 1}`, status: "held", ...data };
        holds.push(hold);
        return { id: hold.id };
      },
      update: async ({ where, data }) => Object.assign(holds.find((hold) => hold.id === where.id), data),
      deleteMany: async ({ where }) => {
        const index = holds.findIndex((hold) => hold.id === where.id && hold.status === where.status);
        if (index >= 0) holds.splice(index, 1);
        return { count: index >= 0 ? 1 : 0 };
      },
    },
    $transaction: async (run) => run(db),
    $executeRaw: async () => 0,
  };
  return db;
}

async function sessionRoute({ db, button: overrides = {}, owner = {}, stripeDown = false, holdLimit = false } = {}) {
  const created = [];
  const visitor = { ip: "203.0.113.7" };
  const counts = new Map();
  const rateLimit = async (key, { limit } = {}) => {
    if (!holdLimit || !key.startsWith("code-hold")) return { ok: true, count: 1 };
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { ok: counts.get(key) <= limit, count: counts.get(key), retryAfter: 60 };
  };
  const coupons = [];
  const button = {
    id: "btn_a",
    name: "VIP",
    price: 10,
    currency: "EUR",
    redirectUrl: null,
    pageEnabled: false,
    pageSlug: null,
    ...overrides,
    website: {
      domain: "https://shop.example",
      redirectUrl: null,
      checkoutTheme: null,
      locale: "en",
      linkOnly: false,
      domainVerifiedAt: new Date(0),
      ...overrides.website,
      owner: { id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null, affiliateCookieDays: 30, ...owner },
    },
  };
  const stripe = {
    accounts: { retrieve: async () => ({ metadata: {} }) },
    coupons: {
      create: async (params, options) => {
        coupons.push({ params, options });
        if (coupons.filter((item) => item.params.id === params.id).length > 1) throw Object.assign(new Error("exists"), { code: "resource_already_exists" });
        return params;
      },
    },
    checkout: {
      sessions: {
        create: async (params, options) => {
          if (stripeDown) throw new Error("stripe down");
          created.push({ params, options });
          return { id: `cs_test_${created.length}`, client_secret: "cs_secret" };
        },
      },
    },
  };
  const prisma = { ...db, checkoutButton: { findFirst: async ({ where }) => (where.id === button.id && where.websiteId === "web_1" ? button : null) } };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, platformApplicationId: () => "ca_platform" },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: (amount, percent) => Math.round((amount * percent) / 100) },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit, clientIp: () => visitor.ip, networkKey: (value) => value.replace(/^(\w+:\w+:\w+):\w+::\/64$/, "$1::/48"), tooManyRequests: () => Response.json({ error: true, message: "slow down" }, { status: 429 }) },
    "@/lib/origin": await loadModule("src/lib/origin.js", {}, pure),
    "@/lib/currencies": currencies,
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/guilds": { chargesEnabled: async () => true },
  }, { process: { env: { STRIPE_PUBLISHABLE_KEY: "pk_test", NEXTAUTH_URL: "https://quickpay.example" } }, URL, Math });
  const post = async (body) => {
    const response = await route.POST(new Request("https://quickpay.example/api/checkout-session", {
      method: "POST",
      body: JSON.stringify({ website_id: "web_1", button_id: "btn_a", return_url: "https://shop.example/store", ...body }),
    }));
    return { status: response.status, body: await response.json() };
  };
  return { post, created, coupons, db, visitor };
}

test("a website code is validated before Stripe, shows up as a coupon and lowers the platform fee with the price", async () => {
  const db = memoryDb({ codes: [code({ id: "code_1", websiteId: "web_1" })] });
  const { post, created, coupons } = await sessionRoute({ db });

  const full = await post({});
  assert.equal(full.status, 200);
  assert.equal(full.body.pricing, undefined);
  assert.equal(created[0].params.payment_intent_data.application_fee_amount, 50);
  assert.equal(created[0].params.discounts, undefined);

  const discounted = await post({ code: "summer" });
  assert.equal(discounted.status, 200);
  assert.deepEqual(discounted.body.pricing, { currency: "EUR", list: 10, total: 8, discount: { code: "SUMMER", amount: 2 }, referral: null });
  const params = created[1].params;
  assert.equal(params.line_items[0].price_data.unit_amount, 1000, "the line keeps the full price");
  assert.deepEqual(plain(params.discounts), [{ coupon: "qp_code_1_eur_200" }]);
  assert.equal(params.payment_intent_data.application_fee_amount, 40, "5% of the discounted 8.00");
  assert.equal(params.metadata.discount_code_id, "code_1");
  assert.equal(params.metadata.discount_minor, "200");
  assert.equal(params.expires_at, undefined, "unlimited codes do not shorten the checkout");
  assert.deepEqual(JSON.parse(JSON.stringify(coupons[0])), {
    params: { id: "qp_code_1_eur_200", amount_off: 200, currency: "eur", duration: "once", name: "SUMMER", metadata: { quickpay_code: "code_1" } },
    options: { stripeAccount: "acct_1", timeout: 8000, maxNetworkRetries: 1 },
  });

  await post({ code: "SUMMER" });
  assert.equal(coupons.length, 1, "the coupon is created once and reused");

  for (const [input, reason] of [["NOPE", "invalid"], ["x", "invalid"]]) {
    const refused = await post({ code: input });
    assert.equal(refused.status, 422);
    assert.equal(refused.body.code_error, reason);
  }
  assert.equal(created.length, 3, "a refused code never creates a Stripe session");
});

test("a limited code holds a use for an open checkout and refuses the next buyer once every use is taken", async () => {
  const db = memoryDb({ codes: [code({ id: "code_1", websiteId: "web_1", maxUses: 2, usedCount: 1 })] });
  const { post, created } = await sessionRoute({ db });

  const first = await post({ code: "SUMMER" });
  assert.equal(first.status, 200);
  assert.equal(db.holds.length, 1);
  assert.equal(db.holds[0].sessionId, "cs_test_1");
  const expires = created[0].params.expires_at;
  assert.ok(expires > Date.now() / 1000 + 29 * 60 && expires < Date.now() / 1000 + 32 * 60, "the checkout closes after about 30 minutes");

  const second = await post({ code: "SUMMER" });
  assert.equal(second.status, 422);
  assert.equal(second.body.code_error, "used_up");

  db.holds[0].status = "released";
  assert.equal((await post({ code: "SUMMER" })).status, 200, "a released use can be taken again");
});

test("one visitor can hold only a few uses of a limited code at once, so a promotion cannot be reserved without paying", async () => {
  const db = memoryDb({ codes: [code({ id: "code_1", websiteId: "web_1", maxUses: 50 })] });
  const { post, visitor } = await sessionRoute({ db, holdLimit: true });
  visitor.ip = "2001:db8:9:1::/64";
  for (let i = 0; i < 5; i++) assert.equal((await post({ code: "SUMMER" })).status, 200, `hold ${i + 1}`);
  const blocked = await post({ code: "SUMMER" });
  assert.equal(blocked.status, 429);
  assert.equal(db.holds.length, 5, "the refused attempt holds nothing");
  assert.equal((await post({})).status, 200, "the visitor can still buy without the code");

  // An IPv4 address is often shared by many buyers (a carrier, an office), so it gets the network allowance.
  const shared = memoryDb({ codes: [code({ id: "code_4", websiteId: "web_1", maxUses: 500 })] });
  const office = await sessionRoute({ db: shared, holdLimit: true });
  const fromOffice = [];
  for (let i = 0; i < 25; i++) fromOffice.push((await office.post({ code: "SUMMER" })).status);
  assert.equal(fromOffice.filter((s) => s === 200).length, 20, "one IPv4 address holds at most 20 uses");

  const wide = memoryDb({ codes: [code({ id: "code_3", websiteId: "web_1", maxUses: 500 })] });
  const network = await sessionRoute({ db: wide, holdLimit: true });
  const statuses = [];
  for (let i = 0; i < 25; i++) {
    network.visitor.ip = `2001:db8:1:${i.toString(16)}::/64`;
    statuses.push((await network.post({ code: "SUMMER" })).status);
  }
  assert.equal(statuses.filter((s) => s === 200).length, 20, "one IPv6 /48 holds at most 20 uses, however many /64s it spreads over");

  const open = memoryDb({ codes: [code({ id: "code_2", websiteId: "web_1", maxUses: null })] });
  const unlimited = await sessionRoute({ db: open, holdLimit: true });
  for (let i = 0; i < 8; i++) assert.equal((await unlimited.post({ code: "SUMMER" })).status, 200, "an unlimited code holds nothing, so it is not capped");
});

test("a failed Stripe call gives the held use back", async () => {
  const db = memoryDb({ codes: [code({ id: "code_1", websiteId: "web_1", maxUses: 1 })] });
  const { post } = await sessionRoute({ db });
  const down = await sessionRoute({ db, stripeDown: true });
  const failed = await down.post({ code: "SUMMER" });
  assert.equal(failed.status, 502);
  assert.equal(db.holds.length, 0);
  assert.equal((await post({ code: "SUMMER" })).status, 200);
});

test("affiliates are attributed from a typed code or a remembered link, never from another seller or an old link", async () => {
  const day = 24 * 60 * 60 * 1000;
  const db = memoryDb({
    affiliatesList: [
      { id: "aff_alex", sellerId: "seller_1", code: "ALEX", active: true, commissionPercent: "10" },
      { id: "aff_bo", sellerId: "seller_1", code: "BO", active: true, commissionPercent: "15" },
      { id: "aff_other", sellerId: "seller_2", code: "ZED", active: true, commissionPercent: "50" },
    ],
  });
  const { post, created } = await sessionRoute({ db });

  const typed = await post({ code: "alex", ref: "BO", ref_at: Date.now() - day });
  assert.equal(typed.status, 200);
  assert.deepEqual(typed.body.pricing.referral, { code: "ALEX" });
  assert.equal(typed.body.pricing.discount, null);
  assert.equal(created[0].params.metadata.affiliate_id, "aff_alex");
  assert.equal(created[0].params.metadata.affiliate_source, "code");
  assert.equal(created[0].params.metadata.affiliate_percent, "10");
  assert.equal(created[0].params.payment_intent_data.application_fee_amount, 50, "a referral code changes no price");

  await post({ ref: "bo", ref_at: Date.now() - day });
  assert.equal(created[1].params.metadata.affiliate_id, "aff_bo");
  assert.equal(created[1].params.metadata.affiliate_source, "link");
  assert.equal((await post({ ref: "BO", ref_at: Date.now() - 31 * day })).body.pricing, undefined);
  assert.equal(created[2].params.metadata.affiliate_id, undefined, "outside the 30 day window");
  await post({ ref: "ZED" });
  assert.equal(created[3].params.metadata.affiliate_id, undefined, "another seller's affiliate");
  assert.equal((await post({ code: "ZED" })).status, 422);
});

test("a website that has not verified its domain sells through its product pages only, never its buttons", async () => {
  const unverified = await sessionRoute({ db: memoryDb(), button: { pageEnabled: true, pageSlug: "vip-rank", website: { domainVerifiedAt: null } } });
  const refused = await unverified.post({});
  assert.equal(refused.status, 409);
  assert.equal(refused.body.message, "This website has not verified its domain yet");
  assert.equal(unverified.created.length, 0, "no Stripe session");
  assert.equal((await unverified.post({ page: "vip-rank" })).status, 200);
  assert.equal(unverified.created.length, 1);
});

test("a product page checkout returns to the page, and a link-only shop only sells there", async () => {
  const page = await sessionRoute({ db: memoryDb(), button: { pageEnabled: true, pageSlug: "vip-rank" } });
  assert.equal((await page.post({ page: "vip-rank", return_url: "https://quickpay.example/p/vip-rank?ref=X" })).status, 200);
  assert.match(page.created[0].params.return_url, /^https:\/\/quickpay\.example\/p\/vip-rank\?quickpay=paid&quickpay_session=\{CHECKOUT_SESSION_ID\}$/);
  assert.equal(page.created[0].params.metadata.product_page, "vip-rank");
  await page.post({ page: "someone-else" });
  assert.match(page.created[1].params.return_url, /^https:\/\/shop\.example\/store\?quickpay=paid/, "an unknown page is ignored");

  const off = await sessionRoute({ db: memoryDb(), button: { pageEnabled: false, pageSlug: "vip-rank" } });
  await off.post({ page: "vip-rank" });
  assert.match(off.created[0].params.return_url, /^https:\/\/shop\.example\//, "a page that is off cannot redirect");

  const linkOnly = await sessionRoute({ db: memoryDb(), button: { pageEnabled: true, pageSlug: "vip-rank", website: { domainVerifiedAt: new Date(0), domain: "https://pages-abc.invalid", linkOnly: true } } });
  assert.equal((await linkOnly.post({})).status, 409);
  assert.equal((await linkOnly.post({ page: "vip-rank" })).status, 200);
  assert.equal(linkOnly.created.length, 1);
});
