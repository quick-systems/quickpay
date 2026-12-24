import assert from "node:assert/strict";
import { test } from "node:test";

import { checkoutThemeModule, loadModule, ownerWorkspace } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const pure = { Intl, Math, JSON, URL };
const plain = (value) => JSON.parse(JSON.stringify(value));
const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};
const schedule = await loadModule("src/lib/button-schedule.js", {}, pure);
const realStock = await loadModule("src/lib/product-stock.js", {}, pure);
const NOW = new Date("2026-12-23T12:00:00Z");
const origin = await import("../src/lib/origin.js");
const HOUR = 60 * 60 * 1000;

test("a product sells only while it is on, inside its sale window and with stock left, in that order of reasons", () => {
  const { availabilityOf } = schedule;
  assert.equal(availabilityOf({ active: true }, { now: NOW }), "available");
  assert.equal(availabilityOf({}, { now: NOW }), "available", "products from before the switch count as on");
  assert.equal(availabilityOf({ active: false, publishAt: new Date(NOW.getTime() + HOUR) }, { now: NOW }), "inactive");
  assert.equal(availabilityOf({ active: true, publishAt: new Date(NOW.getTime() + HOUR) }, { now: NOW }), "not_yet");
  assert.equal(availabilityOf({ active: true, publishAt: new Date(NOW.getTime() - HOUR) }, { now: NOW }), "available");
  assert.equal(availabilityOf({ active: true, unpublishAt: NOW }, { now: NOW }), "ended", "the end time itself is already over");
  assert.equal(availabilityOf({ active: true }, { now: NOW, left: 0 }), "sold_out");
  assert.equal(availabilityOf({ active: true }, { now: NOW, left: 2 }), "available");
  assert.equal(availabilityOf({ active: true, unpublishAt: new Date(NOW.getTime() - 1) }, { now: NOW, left: 0 }), "ended");
});

test("the buyer's quantity is a whole number from 1 to the product's cap, and pay what you want is always one", () => {
  const { parseQuantity, quantityCap, MAX_QUANTITY } = schedule;
  assert.deepEqual(plain(parseQuantity(undefined, {})), { value: 1 });
  assert.deepEqual(plain(parseQuantity("3", { maxQuantity: 5 })), { value: 3 });
  assert.match(parseQuantity(2, {}).error, /one at a time/);
  assert.match(parseQuantity(6, { maxQuantity: 5 }).error, /at most 5/);
  for (const bad of [0, -1, 1.5, "two", true]) assert.ok(parseQuantity(bad, { maxQuantity: 5 }).error, String(bad));
  assert.equal(quantityCap({ maxQuantity: 5, tipSettings: { min: 1, max: 10, suggested: [] } }), 1);
  assert.equal(quantityCap({ maxQuantity: 5000 }), MAX_QUANTITY);
});

test("quantity and schedule need advanced product options to set, but clearing or keeping them works on every plan", () => {
  const { parseButtonOptions } = schedule;
  const later = new Date(NOW.getTime() + 24 * HOUR).toISOString();
  const free = (body, current = {}) => parseButtonOptions(body, { current, advanced: false, now: NOW });
  assert.equal(free({ maxQuantity: 3 }).feature, "advancedProducts");
  assert.equal(free({ publishAt: later }).feature, "advancedProducts");
  assert.equal(free({ unpublishAt: later }).feature, "advancedProducts");
  assert.deepEqual(plain(free({ maxQuantity: 1 }).data), { maxQuantity: null }, "one per order is the default, not a feature");
  assert.deepEqual(plain(free({ stockLimit: 10, active: true }).data), { stockLimit: 10, active: true }, "stock is a core feature");
  // A seller who set these on Pro and then moved to Free keeps them and can still save the form or clear them.
  const kept = { maxQuantity: 4, publishAt: new Date(later), unpublishAt: null };
  assert.deepEqual(plain(free({ maxQuantity: 4, publishAt: later }, kept).data), { maxQuantity: 4, publishAt: later });
  assert.deepEqual(plain(free({ maxQuantity: null, publishAt: null }, kept).data), { maxQuantity: null, publishAt: null });
  assert.equal(free({ maxQuantity: 5 }, kept).feature, "advancedProducts", "raising it is a new value");

  const pro = (body, current = {}) => parseButtonOptions(body, { current, advanced: true, now: NOW });
  assert.deepEqual(plain(pro({ maxQuantity: "10" }).data), { maxQuantity: 10 });
  assert.match(pro({ maxQuantity: 3 }, { tipSettings: { min: 1 } }).error, /one at a time/);
  assert.match(pro({ publishAt: later, unpublishAt: NOW.toISOString() }).error, /after the start/);
  assert.match(pro({ unpublishAt: NOW.toISOString() }, { publishAt: new Date(later) }).error, /after the start/);
  assert.match(pro({ publishAt: "soon" }).error, /must be a date/);
  assert.match(pro({ maxQuantity: 101 }).error, /from 1 to 100/);
  assert.match(pro({ stockLimit: -1 }).error, /from 0 to/);
  assert.match(pro({ active: "yes" }).error, /true or false/);
  assert.equal(pro({}).error, "Nothing to update");
});

// A seller's workspace in memory: users, websites, website products, Discord servers and their products.
function workspace({ plan = "BASIC", buttons = 0, inactive = 0, guildProducts = 0 } = {}) {
  const seed = {
    user: [{ id: "seller_1", accountType: plan, grantedPlan: null, grantedPlanUntil: null, deletedAt: null, deletionRequestedAt: null, stripeAccountId: "acct_1" }],
    website: [{ id: "web_1", ownerId: "seller_1", domain: "https://shop.example" }],
    checkoutButton: [],
    guild: [{ id: "guild_1", ownerId: "seller_1", roles: [], botRolePosition: 10 }],
    guildProduct: [],
    roleSubscriptionProduct: [],
    discountCode: [],
    buttonStockHold: [],
  };
  for (let i = 0; i < buttons; i++) {
    seed.checkoutButton.push({ id: `btn_${i}`, websiteId: "web_1", name: `Item ${i}`, price: 10, currency: "PLN", active: true, tipSettings: null, pageEnabled: false, pageSlug: null });
  }
  for (let i = 0; i < inactive; i++) {
    seed.checkoutButton.push({ id: `off_${i}`, websiteId: "web_1", name: `Paused ${i}`, price: 10, currency: "PLN", active: false, tipSettings: null, pageEnabled: true, pageSlug: `paused-${i}` });
  }
  for (let i = 0; i < guildProducts; i++) seed.guildProduct.push({ id: `gp_${i}`, guildId: "guild_1", active: true });
  const relations = {
    checkoutButton: { website: ["website", "websiteId"] },
    website: { owner: ["user", "ownerId"] },
    guildProduct: { guild: ["guild", "guildId"] },
    roleSubscriptionProduct: { guild: ["guild", "guildId"] },
  };
  const memory = memoryPrisma(seed, relations, { checkoutButton: { active: true } });
  const { prisma, tables } = memory;
  prisma.checkoutButton.deleteMany = async ({ where }) => {
    const before = tables.checkoutButton.length;
    tables.checkoutButton = tables.checkoutButton.filter((row) => !(where.id.in.includes(row.id) && row.websiteId === where.websiteId));
    return { count: before - tables.checkoutButton.length };
  };
  return memory;
}

const deps = (prisma, closed = []) => ({
  "@/lib/workspace": ownerWorkspace("seller_1"),
  "@/lib/prisma": { prisma },
  "@/lib/api": api,
  "@/lib/button-checkouts": { closeButtonCheckouts: async (account, websiteId, buttonId) => (closed.push(buttonId), 1) },
  "@/lib/origin": origin,
});
const call = async (handler, id, body, method = "POST") => {
  const response = await handler(new Request("https://quickpay.test/api", { method, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  return { status: response.status, body: await response.json() };
};
const activeCount = (tables) =>
  tables.checkoutButton.filter((row) => row.active).length + tables.guildProduct.filter((row) => row.active).length + tables.roleSubscriptionProduct.filter((row) => row.active).length;

test("Free refuses the 26th active product with an upgrade to Pro, counted across websites and Discord", async () => {
  const { prisma, tables } = workspace({ buttons: 20, guildProducts: 5 });
  const create = await loadModule("src/app/api/websites/[id]/buttons/route.js", deps(prisma), pure);
  const refused = await call(create.POST, "web_1", { name: "Twenty sixth", price: "10" });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.code, "plan_limit");
  assert.equal(refused.body.upgrade.name, "Pro");
  assert.equal(refused.body.limit, 25);
  assert.match(refused.body.message, /allows 25/);
  assert.equal(tables.checkoutButton.length, 20, "nothing was created");

  tables.guildProduct[0].active = false;
  const freed = await call(create.POST, "web_1", { name: "Twenty fifth", price: "10" });
  assert.equal(freed.status, 201, "switching a product off frees its slot");
  assert.equal(activeCount(tables), 25);
});

test("a seller with 40 grandfathered products keeps selling all of them, and only new or reactivated ones are refused", async () => {
  const { prisma, tables } = workspace({ buttons: 40, inactive: 1 });
  const create = await loadModule("src/app/api/websites/[id]/buttons/route.js", deps(prisma), pure);
  const settings = await loadModule("src/app/api/buttons/[id]/settings/route.js", deps(prisma), pure);
  assert.equal((await call(create.POST, "web_1", { name: "One more", price: "10" })).status, 403);
  const reactivate = await call(settings.PATCH, "off_0", { active: true }, "PATCH");
  assert.equal(reactivate.status, 403);
  assert.equal(tables.checkoutButton.find((row) => row.id === "off_0").active, false);
  assert.equal(tables.checkoutButton.filter((row) => row.active).length, 40, "nothing was switched off");
  // Every one of the 40 still takes checkouts: the checkout never looks at the plan's product limit.
  const { checkoutRefusal } = await loadModule("src/lib/checkout-stock.js", {}, pure);
  assert.ok(tables.checkoutButton.filter((row) => row.active).every((row) => checkoutRefusal(row, NOW) === null));
  // Editing a grandfathered product's other options never needs a slot.
  assert.equal((await call(settings.PATCH, "btn_3", { stockLimit: 5 }, "PATCH")).status, 200);
  // Switching one off and back on works only while the seller is under the limit, which 39 is not.
  assert.equal((await call(settings.PATCH, "btn_3", { active: false }, "PATCH")).status, 200);
  assert.equal((await call(settings.PATCH, "btn_3", { active: true }, "PATCH")).status, 403);
});

test("activation takes a slot under the limit, closes nothing, and switching off closes open checkouts but keeps sales", async () => {
  const closed = [];
  const { prisma, tables } = workspace({ buttons: 24, inactive: 2 });
  const settings = await loadModule("src/app/api/buttons/[id]/settings/route.js", deps(prisma, closed), pure);
  const on = await call(settings.PATCH, "off_0", { active: true }, "PATCH");
  assert.equal(on.status, 200);
  assert.equal(on.body.button.active, true);
  assert.equal((await call(settings.PATCH, "off_1", { active: true }, "PATCH")).status, 403, "the 26th is refused");
  const off = await call(settings.PATCH, "btn_0", { active: false }, "PATCH");
  assert.equal(off.status, 200);
  assert.deepEqual(closed, ["btn_0"]);
  assert.equal(off.body.closedCheckouts, 1);
  assert.equal((await call(settings.PATCH, "off_1", { active: true }, "PATCH")).status, 200);
  assert.equal(activeCount(tables), 25);
});

test("Free cannot set a quantity or a schedule; Pro can, and the values survive a downgrade", async () => {
  const later = new Date(NOW.getTime() + 48 * HOUR).toISOString();
  const { prisma, tables } = workspace({ buttons: 1 });
  const settings = await loadModule("src/app/api/buttons/[id]/settings/route.js", deps(prisma), pure);
  for (const body of [{ maxQuantity: 3 }, { publishAt: later }, { unpublishAt: later }]) {
    const refused = await call(settings.PATCH, "btn_0", body, "PATCH");
    assert.equal(refused.status, 403, JSON.stringify(body));
    assert.equal(refused.body.code, "plan_feature");
    assert.equal(refused.body.upgrade.name, "Pro");
  }
  tables.user[0].accountType = "PRO";
  const set = await call(settings.PATCH, "btn_0", { maxQuantity: 3, publishAt: later }, "PATCH");
  assert.equal(set.status, 200);
  assert.equal(set.body.button.maxQuantity, 3);
  assert.equal(set.body.button.publishAt, later);

  tables.user[0].accountType = "BASIC";
  const row = tables.checkoutButton[0];
  assert.equal(row.maxQuantity, 3, "a downgrade changes nothing that is set");
  const { checkoutRefusal, checkoutQuantity } = await loadModule("src/lib/checkout-stock.js", {}, pure);
  assert.equal(checkoutRefusal(row, NOW).availability, "not_yet", "the schedule keeps working on Free");
  assert.equal(checkoutRefusal(row, new Date(NOW.getTime() + 72 * HOUR)), null);
  assert.deepEqual(plain(checkoutQuantity(3, row, 1000)), { value: 3 }, "so does the quantity");
  assert.equal((await call(settings.PATCH, "btn_0", { maxQuantity: 3, stockLimit: 9 }, "PATCH")).status, 200, "saving the kept value is fine");
  assert.equal((await call(settings.PATCH, "btn_0", { maxQuantity: 4 }, "PATCH")).status, 403);
  assert.equal((await call(settings.PATCH, "btn_0", { publishAt: null }, "PATCH")).status, 200, "clearing is always allowed");
});

test("a duplicate copies the settings under a new page address, takes a slot, and joins only active codes", async () => {
  const { prisma, tables } = workspace({ buttons: 23, plan: "PRO" });
  Object.assign(tables.checkoutButton[0], {
    name: "Poster",
    pageEnabled: true,
    pageSlug: "poster",
    description: "Big",
    imageUrl: "https://img.example/p.png",
    stockLimit: 7,
    maxQuantity: 4,
    publishAt: new Date(NOW.getTime() + HOUR),
    redirectUrl: "https://shop.example/thanks",
  });
  tables.discountCode.push({ id: "code_on", websiteId: "web_1", active: true, productIds: ["btn_0"] });
  tables.discountCode.push({ id: "code_off", websiteId: "web_1", active: false, productIds: ["btn_0"] });
  prisma.discountCode.findMany = async ({ where }) =>
    tables.discountCode.filter((row) => row.websiteId === where.websiteId && row.active === where.active && row.productIds.includes(where.productIds.has));
  const duplicate = await loadModule("src/app/api/buttons/[id]/duplicate/route.js", deps(prisma), pure);
  const copy = await call(duplicate.POST, "btn_0");
  assert.equal(copy.status, 201);
  assert.equal(copy.body.button.name, "Poster (copy)");
  assert.equal(copy.body.button.active, true);
  assert.equal(copy.body.button.stockLimit, 7);
  assert.equal(copy.body.button.maxQuantity, 4);
  assert.match(copy.body.button.pageSlug, /^poster-[a-z2-9]{5}$/);
  assert.notEqual(copy.body.button.pageSlug, "poster");
  assert.equal(copy.body.button.pageEnabled, true);
  const id = copy.body.button.id;
  assert.deepEqual(plain(tables.discountCode.find((row) => row.id === "code_on").productIds), ["btn_0", id]);
  assert.deepEqual(plain(tables.discountCode.find((row) => row.id === "code_off").productIds), ["btn_0"], "switched off codes are not copied");

  tables.user[0].accountType = "BASIC";
  const second = await call(duplicate.POST, "btn_0");
  assert.equal(second.status, 201, "the 25th active product fits on Free");
  assert.equal(second.body.button.maxQuantity, null, "a copy on Free does not inherit Pro options");
  assert.equal(second.body.button.publishAt, null);
  const third = await call(duplicate.POST, "btn_0");
  assert.equal(third.status, 403, "a duplicate counts toward the limit");
  assert.equal(tables.checkoutButton.length, 25);
});

test("bulk actions switch products on all or nothing within the limit, switch them off, schedule on Pro and delete only when confirmed", async () => {
  const closed = [];
  const { prisma, tables } = workspace({ buttons: 23, inactive: 3 });
  const bulk = await loadModule("src/app/api/websites/[id]/buttons/bulk/route.js", deps(prisma, closed), pure);
  const offIds = ["off_0", "off_1", "off_2"];
  const refused = await call(bulk.POST, "web_1", { action: "activate", ids: offIds });
  assert.equal(refused.status, 403);
  assert.equal(tables.checkoutButton.filter((row) => row.active).length, 23, "none of them were switched on");
  assert.equal((await call(bulk.POST, "web_1", { action: "activate", ids: ["off_0", "off_1", "btn_0"] })).body.updated, 2);
  assert.equal(activeCount(tables), 25);

  const off = await call(bulk.POST, "web_1", { action: "deactivate", ids: ["btn_0", "btn_1", "off_2"] });
  assert.equal(off.body.updated, 2);
  assert.deepEqual(closed, ["btn_0", "btn_1"]);

  const later = new Date(NOW.getTime() + HOUR).toISOString();
  const free = await call(bulk.POST, "web_1", { action: "schedule", ids: ["btn_2"], publishAt: later });
  assert.equal(free.status, 403);
  assert.equal(free.body.code, "plan_feature");
  assert.equal((await call(bulk.POST, "web_1", { action: "schedule", ids: ["btn_2"], publishAt: null })).status, 200, "clearing works on Free");
  tables.user[0].accountType = "PRO";
  assert.equal((await call(bulk.POST, "web_1", { action: "schedule", ids: ["btn_2", "btn_3"], publishAt: later })).body.updated, 2);
  assert.equal(tables.checkoutButton.find((row) => row.id === "btn_3").publishAt.toISOString(), later);

  assert.equal((await call(bulk.POST, "web_1", { action: "delete", ids: ["btn_4"] })).status, 400, "deleting needs confirmation");
  const removed = await call(bulk.POST, "web_1", { action: "delete", ids: ["btn_4", "btn_5"], confirm: true });
  assert.equal(removed.body.deleted, 2);
  assert.ok(!tables.checkoutButton.some((row) => row.id === "btn_4"));
  assert.equal((await call(bulk.POST, "web_1", { action: "delete", ids: ["nope"], confirm: true })).status, 404, "only this website's products");
  assert.equal((await call(bulk.POST, "web_1", { action: "explode", ids: ["btn_6"] })).status, 400);
});

test("Discord products and role subscriptions count toward the same limit on create and on reactivation", async () => {
  const { prisma, tables } = workspace({ buttons: 25 });
  const guildDeps = {
    "@/lib/session": { getSession: async () => ({ user: { id: "seller_1" } }) },
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/guilds": { assertGuildManager: async () => true },
  };
  const products = await loadModule("src/app/api/guilds/[id]/products/route.js", {
    ...guildDeps,
    "@/lib/product-input": { parseProductInput: (body) => ({ data: { name: body.name, price: 5, active: body.active !== false } }), PRODUCT_SELECT: { id: true, active: true }, serialiseProduct: (row) => row },
  }, pure);
  const subscriptions = await loadModule("src/app/api/guilds/[id]/role-subscriptions/route.js", {
    ...guildDeps,
    "@/lib/role-subscriptions": { parseSubscriptionProductInput: (body) => ({ data: { name: body.name, active: true } }), SUBSCRIPTION_PRODUCT_SELECT: { id: true, active: true }, serialiseSubscriptionProduct: (row) => row },
  }, pure);
  const refused = await call(products.POST, "guild_1", { name: "VIP" });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.upgrade.name, "Pro");
  assert.equal((await call(subscriptions.POST, "guild_1", { name: "Member" })).status, 403);
  assert.equal((await call(products.POST, "guild_1", { name: "Draft", active: false })).status, 201, "a product created switched off takes no slot");

  const productPatch = await loadModule("src/app/api/products/[id]/route.js", {
    ...guildDeps,
    "@prisma/client": { Prisma: { DbNull: null } },
    "@/lib/product-codes": { OUT_OF_CODES: "out" },
    "@/lib/pay-link": { expireProductCheckouts: async () => ({ expired: 0, open: 0 }) },
    "@/lib/product-input": {
      parseProductInput: (body) => ({ data: { ...(body.active !== undefined ? { active: body.active } : {}), ...(body.name ? { name: body.name } : {}) } }),
      PRODUCT_SELECT: { id: true, active: true, guildId: true },
      serialiseProduct: (row) => row,
    },
  }, pure);
  const draft = tables.guildProduct.find((row) => row.name === "Draft");
  assert.equal((await call(productPatch.PATCH, draft.id, { active: true }, "PATCH")).status, 403);
  assert.equal((await call(productPatch.PATCH, draft.id, { name: "Draft 2" }, "PATCH")).status, 200, "other edits need no slot");
  tables.checkoutButton[0].active = false;
  assert.equal((await call(productPatch.PATCH, draft.id, { active: true }, "PATCH")).status, 200);
  assert.equal(activeCount(tables), 25);
});

// The checkout route with a product, a Stripe double and a stock table.
async function checkoutRoute({ button: overrides = {}, stockLimit = null, taken = 0, stripeDown = false } = {}) {
  const created = [];
  const holds = [];
  const button = {
    id: "btn_a",
    name: "Poster",
    price: 10,
    currency: "EUR",
    redirectUrl: null,
    pageEnabled: false,
    pageSlug: null,
    tipSettings: null,
    active: true,
    stockLimit,
    maxQuantity: null,
    publishAt: null,
    unpublishAt: null,
    ...overrides,
    website: {
      domain: "https://shop.example",
      redirectUrl: null,
      checkoutTheme: null,
      locale: "en",
      linkOnly: false,
      domainVerifiedAt: new Date(0),
      owner: { id: "seller_1", stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null, affiliateCookieDays: 30 },
    },
  };
  // The stock table: its SQL is covered by the Postgres test, here only how the route uses it.
  const stock = {
    ...realStock,
    holdStock: async (db, buttonId, quantity) => {
      if (button.stockLimit === null) return { hold: null };
      const left = button.stockLimit - taken - holds.filter((hold) => hold.status === "held").reduce((sum, hold) => sum + hold.quantity, 0);
      if (left < quantity) return { soldOut: true, left };
      const hold = { id: `bsh_${holds.length + 1}`, buttonId, quantity, status: "held", sessionId: "pending", expiresAt: new Date(Date.now() + realStock.STOCK_HOLD_MS) };
      holds.push(hold);
      return { hold: hold.id };
    },
    attachStockHold: async (db, id, sessionId) => Object.assign(holds.find((hold) => hold.id === id), { sessionId }),
    dropStockHold: async (db, id) => {
      const index = holds.findIndex((hold) => hold.id === id && hold.status === "held");
      if (index >= 0) holds.splice(index, 1);
    },
  };
  const db = {
    checkoutButton: { findFirst: async ({ where }) => (where.id === button.id ? button : null) },
    affiliate: { findFirst: async () => null },
    discountCode: { findFirst: async () => null },
    $executeRaw: async () => 0,
  };
  db.$transaction = async (run) => run(db);
  const stripe = {
    accounts: { retrieve: async () => ({ metadata: {} }) },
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
  const currencies = await loadModule("src/lib/currencies.js", {}, pure);
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/prisma": { prisma: db },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, platformApplicationId: () => "ca_platform" },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: (amount, percent) => Math.round((amount * percent) / 100) },
    "@/lib/rate-limit": {
      currentCount: async () => 0,
      statusClientAllowed: async () => ({ ok: true }),
      statusSiteAllowed: async () => ({ ok: true }),
      rateLimit: async () => ({ ok: true, count: 1 }),
      clientIp: () => "203.0.113.7",
      networkKey: (value) => value,
      tooManyRequests: () => Response.json({ error: true, message: "slow down" }, { status: 429 }),
    },
    "@/lib/origin": await loadModule("src/lib/origin.js", {}, pure),
    "@/lib/currencies": currencies,
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/product-stock": stock,
    "@/lib/checkout-stock": await loadModule("src/lib/checkout-stock.js", { "@/lib/product-stock": stock }, pure),
  }, { process: { env: { STRIPE_PUBLISHABLE_KEY: "pk_test", NEXTAUTH_URL: "https://quickpay.example" } }, URL, Math });
  const post = async (body = {}) => {
    const response = await route.POST(new Request("https://quickpay.example/api/checkout-session", {
      method: "POST",
      body: JSON.stringify({ website_id: "web_1", button_id: "btn_a", return_url: "https://shop.example/store", ...body }),
    }));
    return { status: response.status, body: await response.json() };
  };
  return { post, created, holds, button };
}

test("a switched off, not yet published or ended product refuses new checkouts before Stripe is called", async () => {
  for (const [overrides, availability] of [
    [{ active: false }, "inactive"],
    [{ publishAt: new Date(Date.now() + HOUR) }, "not_yet"],
    [{ unpublishAt: new Date(Date.now() - HOUR) }, "ended"],
  ]) {
    const { post, created } = await checkoutRoute({ button: overrides });
    const refused = await post();
    assert.equal(refused.status, 409, availability);
    assert.equal(refused.body.availability, availability);
    assert.equal(created.length, 0);
  }
  const open = await checkoutRoute({ button: { publishAt: new Date(Date.now() - HOUR), unpublishAt: new Date(Date.now() + HOUR) } });
  assert.equal((await open.post()).status, 200);
});

test("Stripe Checkout opens in the product's language, and in the buyer's on a product page, which it returns to", async () => {
  const own = await checkoutRoute({ button: { locale: "de" } });
  assert.equal((await own.post()).status, 200);
  assert.equal(own.created[0].params.locale, "de");
  await own.post({ lang: "ja" });
  assert.equal(own.created[1].params.locale, "de", "a button on the seller's site keeps the seller's language");

  const website = await checkoutRoute();
  await website.post();
  assert.equal(website.created[0].params.locale, "en", "no language of its own, so the website's");

  const page = await checkoutRoute({ button: { locale: "de", pageEnabled: true, pageSlug: "poster" } });
  const back = (index) => new URL(page.created[index].params.return_url);
  assert.equal((await page.post({ page: "poster" })).status, 200);
  assert.equal(page.created[0].params.locale, "de");
  assert.equal(back(0).pathname, "/p/poster");
  assert.equal(back(0).searchParams.get("lang"), null);
  await page.post({ page: "poster", lang: "pt" });
  assert.equal(page.created[1].params.locale, "pt-BR");
  assert.equal(back(1).pathname, "/p/poster");
  assert.equal(back(1).searchParams.get("lang"), "pt", "the return page opens in the same language");
  assert.equal(back(1).searchParams.get("quickpay"), "paid");
  await page.post({ page: "poster", lang: "xx" });
  assert.equal(page.created[2].params.locale, "de");
  assert.equal(back(2).searchParams.get("lang"), null);
});

test("the quantity sets the line item, the fee works on the whole order, and the metadata carries it", async () => {
  const { post, created } = await checkoutRoute({ button: { maxQuantity: 5 } });
  const paid = await post({ quantity: 3 });
  assert.equal(paid.status, 200);
  const params = created[0].params;
  assert.equal(params.line_items[0].quantity, 3);
  assert.equal(params.line_items[0].price_data.unit_amount, 1000, "the line keeps the unit price");
  assert.equal(params.payment_intent_data.application_fee_amount, 150, "5% of 30.00");
  assert.equal(params.metadata.quantity, "3");
  assert.equal(params.metadata.stock_hold, undefined, "no stock tracked, no hold");
  assert.equal(params.expires_at, undefined);

  for (const quantity of [6, 0, "lots", 2.5]) {
    const refused = await post({ quantity });
    assert.equal(refused.status, 422, String(quantity));
    assert.equal(refused.body.field, "quantity");
  }
  assert.equal(created.length, 1);
  const single = await post({});
  assert.equal(single.status, 200);
  assert.equal(created[1].params.line_items[0].quantity, 1);
  assert.equal(created[1].params.metadata.quantity, undefined);
});

test("pay what you want and products without a quantity setting refuse more than one unit", async () => {
  const tipped = await checkoutRoute({ button: { maxQuantity: 5, tipSettings: { min: 5, max: 50, suggested: [10] } } });
  const refused = await tipped.post({ quantity: 2, amount: "10" });
  assert.equal(refused.status, 422);
  assert.equal(refused.body.field, "quantity");
  const fixed = await checkoutRoute();
  assert.equal((await fixed.post({ quantity: 2 })).status, 422);
});

test("tracked stock holds the units with the checkout, shortens the Stripe session and refuses once it is gone", async () => {
  const { post, created, holds } = await checkoutRoute({ stockLimit: 3, button: { maxQuantity: 3 } });
  const first = await post({ quantity: 2 });
  assert.equal(first.status, 200);
  assert.equal(holds.length, 1);
  assert.equal(holds[0].quantity, 2);
  assert.equal(holds[0].sessionId, "cs_test_1", "the hold is tied to the Stripe session");
  assert.equal(created[0].params.metadata.stock_hold, "1");
  const expires = created[0].params.expires_at * 1000;
  assert.ok(expires - Date.now() > 30 * 60 * 1000 && expires - Date.now() <= 31 * 60 * 1000, "the session closes before the hold ends");
  assert.ok(holds[0].expiresAt.getTime() > expires, "the hold outlives the session");

  const tooMany = await post({ quantity: 2 });
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.body.availability, "sold_out");
  assert.equal(created.length, 1, "no Stripe session for units that are not there");
  assert.equal((await post({ quantity: 1 })).status, 200);
  assert.equal((await post({ quantity: 1 })).status, 409);
});

test("a hold is given back when Stripe cannot create the checkout", async () => {
  const { post, holds } = await checkoutRoute({ stockLimit: 1, stripeDown: true });
  assert.equal((await post()).status, 502);
  assert.equal(holds.length, 0);
});

test("sold out products are shown as sold out to the embed and the product page", async () => {
  const { publicAvailability } = await loadModule("src/lib/product-availability.js", {}, pure);
  assert.deepEqual(plain(publicAvailability({ active: true, stockLimit: 5, stockTaken: 5, maxQuantity: 3 })), { availability: "sold_out", maxQuantity: 1 });
  assert.deepEqual(plain(publicAvailability({ active: true, stockLimit: 5, stockTaken: 3, maxQuantity: 3 })), { availability: "available", maxQuantity: 2 });
  assert.deepEqual(plain(publicAvailability({ active: true, stockLimit: null, stockTaken: 9, maxQuantity: 3 })), { availability: "available", maxQuantity: 3 });
  assert.equal(publicAvailability({ active: false, stockLimit: 5, stockTaken: 0 }).availability, "inactive");
  const i18n = await loadModule("src/lib/product-i18n.js", {}, pure);
  assert.equal(i18n.availabilityText("pl", "sold_out"), "Wyprzedane");
  assert.equal(i18n.availabilityText("de", "not_yet"), "Noch nicht verfügbar");
  assert.equal(i18n.availabilityText("en", "available"), null);
  for (const locale of i18n.PRODUCT_LOCALES) {
    for (const key of i18n.PRODUCT_KEYS) {
      const text = i18n.productText(locale, key);
      assert.ok(text && text !== key && !/[\u2013\u2014]/.test(text), `${locale}.${key}`);
    }
  }
});

// The Stripe webhook with a stock table, for the paid, delayed, expired and failed paths of a website checkout.
async function webhookHarness() {
  const sales = [];
  const holds = [{ id: "bsh_1", buttonId: "btn_a", sessionId: "cs_test_1", quantity: 2, status: "held", expiresAt: new Date(Date.now() + HOUR) }];
  const webhooks = [];
  let event;
  const matches = (row, where) =>
    Object.entries(where).every(([key, value]) => (value && typeof value === "object" && "in" in value ? value.in.includes(row[key]) : row[key] === value));
  const prisma = {
    sale: {
      findUnique: async ({ where }) => sales.find((row) => row.paymentIntentId === where.paymentIntentId) ?? null,
      create: async ({ data }) => {
        const sale = { id: `sale_${sales.length + 1}`, createdAt: new Date(), ...data };
        sales.push(sale);
        return sale;
      },
    },
    website: { findUnique: async () => ({ id: "web_1", ownerId: "seller_1", webhookUrl: "https://seller.example/hook", webhookSecret: "s", owner: { stripeAccountId: "acct_1" } }) },
    $transaction: async (run) => run(prisma),
    $executeRaw: async () => 0,
  };
  const stripe = {
    paymentIntents: { retrieve: async () => ({ application: "ca_platform", application_fee_amount: 150, latest_charge: { id: "ch_1", refunded: false, amount_refunded: 0, disputed: false } }) },
  };
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/prisma": { prisma },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, isWebhookConfigured: () => true, platformApplicationId: () => "ca_platform", constructWebhookEvent: () => event },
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
    // The stock statements themselves run in the Postgres test; here, which of them each event calls.
    "@/lib/product-stock": {
      saleQuantity: realStock.saleQuantity,
      markStockSold: async (db, sessionId) => set({ sessionId, status: { in: ["held", "released"] } }, { status: "sold" }),
      releaseStockHold: async (db, sessionId) => set({ sessionId, status: "held" }, { status: "released" }),
      extendStockHold: async (db, sessionId, until) => set({ sessionId, status: "held" }, { expiresAt: until }),
    },
  });
  function set(where, data) {
    const hit = holds.filter((row) => matches(row, where));
    hit.forEach((row) => Object.assign(row, data));
    return hit.length;
  }
  const send = (next) => {
    event = next;
    return route.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };
  return { sales, holds, webhooks, send };
}

const META = { website_id: "web_1", button_id: "btn_a", button_name: "Poster", quantity: "2", stock_hold: "1" };
const session = (type, overrides = {}) => ({
  type,
  account: "acct_1",
  data: { object: { id: "cs_test_1", mode: "payment", payment_status: "paid", payment_intent: "pi_1", amount_total: 2000, currency: "eur", metadata: META, customer_details: { email: "buyer@example.com" }, ...overrides } },
});

test("a paid checkout sells its held units once, records the quantity and sends it to the seller's webhook", async () => {
  const h = await webhookHarness();
  assert.equal((await h.send(session("checkout.session.completed"))).status, 200);
  assert.equal(h.holds[0].status, "sold");
  assert.equal(h.sales.length, 1);
  assert.equal(h.sales[0].quantity, 2);
  assert.equal(h.sales[0].amount, 20);
  const [, , type, payload] = h.webhooks[0];
  assert.equal(type, "payment.completed");
  assert.equal(payload.quantity, 2);
  assert.equal(payload.amount, 20);

  assert.equal((await h.send(session("checkout.session.completed"))).status, 200);
  assert.equal(h.sales.length, 1, "a replayed event records nothing twice");
  assert.equal(h.holds[0].status, "sold");
  assert.equal(h.webhooks.length, 1);
});

test("a delayed payment keeps its units held for days, a failed one and an expired checkout give them back", async () => {
  const delayed = await webhookHarness();
  await delayed.send(session("checkout.session.completed", { payment_status: "unpaid" }));
  assert.equal(delayed.holds[0].status, "held");
  assert.ok(delayed.holds[0].expiresAt.getTime() - Date.now() > 24 * HOUR, "held while the bank transfer runs");
  assert.equal(delayed.sales.length, 0, "an unpaid checkout is not a sale");
  await delayed.send(session("checkout.session.async_payment_failed", { payment_status: "unpaid" }));
  assert.equal(delayed.holds[0].status, "released");

  const expired = await webhookHarness();
  await expired.send(session("checkout.session.expired", { payment_status: "unpaid" }));
  assert.equal(expired.holds[0].status, "released");
  await expired.send(session("checkout.session.expired", { payment_status: "unpaid" }));
  assert.equal(expired.holds[0].status, "released", "idempotent");

  const late = await webhookHarness();
  late.holds[0].status = "released";
  await late.send(session("checkout.session.async_payment_succeeded"));
  assert.equal(late.holds[0].status, "sold", "a payment that finished after its hold went stale is still a sale");
});

test("a duplicated product gets a new name within the limit and only Pro options on Pro", async () => {
  const copy = await loadModule("src/lib/product-copy.js", {}, pure);
  assert.equal(copy.copyName("Poster"), "Poster (copy)");
  assert.equal(copy.copyName("x".repeat(200)).length, 120);
  const source = { websiteId: "web_1", name: "Tip jar", price: 5, currency: "PLN", tipSettings: { min: 1 }, maxQuantity: 3, publishAt: NOW, unpublishAt: null, stockLimit: 2, pageEnabled: true, pageSlug: "tip" };
  const data = copy.duplicateData(source, { advanced: true, slug: "tip-abcde" });
  assert.equal(data.maxQuantity, null, "pay what you want never sells more than one");
  assert.equal(data.publishAt, NOW);
  assert.equal(data.pageSlug, "tip-abcde");
  assert.equal(copy.duplicateData({ ...source, pageSlug: null }, { slug: null }).pageEnabled, false);
});
