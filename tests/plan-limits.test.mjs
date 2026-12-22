import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { acceptedLegalModule } from "./legal-helpers.mjs";

const globals = { URL, Math, Symbol, process: { env: {} } };
const plans = await loadModule("src/lib/plans.js", {}, { Intl, Math, JSON, URL });
const features = await loadModule("src/lib/plan-features.js", {}, { Intl, Math, JSON, URL });
const usage = await loadModule("src/lib/plan-usage.js", {}, { Intl, Math, JSON, URL });

test("the shared plan contract: resource limits and feature switches per plan", () => {
  const limits = (id) => ["discordServers", "websites", "activeProducts", "teamMembers"].map((key) => plans.planLimit(id, key));
  assert.deepEqual(limits("BASIC"), [1, 1, 25, 0]);
  assert.deepEqual(limits("PRO"), [3, 5, 250, 3]);
  assert.deepEqual(limits("NETWORK"), [null, null, null, 15]);
  // Unlimited still has a fair-use cap on the server.
  assert.equal(plans.enforcedLimit("NETWORK", "websites"), plans.FAIR_USE.websites);
  assert.equal(plans.enforcedLimit("NETWORK", "activeProducts"), plans.FAIR_USE.activeProducts);
  for (const feature of plans.PLAN_FEATURES) assert.equal(plans.planAllows("BASIC", feature), false, feature);
  for (const feature of ["branding", "advancedProducts", "scheduledPromotions", "advancedCoupons", "advancedAnalytics", "exports", "affiliates", "automations"]) {
    assert.equal(plans.planAllows("PRO", feature), true, feature);
  }
  for (const feature of ["apiAccess", "advancedRoles", "webhookEndpoints", "prioritySupport"]) {
    assert.equal(plans.planAllows("PRO", feature), false, feature);
    assert.equal(plans.planAllows("NETWORK", feature), true, feature);
  }
  // Prices and fees stay as they were.
  assert.deepEqual([5, 1.5, 0], ["BASIC", "PRO", "NETWORK"].map((id) => plans.planCatalog({})[id].feePercent));
  assert.equal(JSON.stringify(plans.planCatalog({}).PRO.prices), JSON.stringify({ PLN: 49, EUR: 12, USD: 12 }));
  assert.equal(JSON.stringify(plans.planCatalog({}).NETWORK.prices), JSON.stringify({ PLN: 119, EUR: 29, USD: 29 }));
});

test("quickpay and quickshop share the plan contract byte for byte", async (t) => {
  const own = await readFile(new URL("../src/lib/plans.js", import.meta.url), "utf8");
  let other;
  try {
    other = await readFile(new URL("../../quickshop/src/lib/plans.js", import.meta.url), "utf8");
  } catch {
    t.skip("quickshop is not checked out next to quickpay");
    return;
  }
  const shared = (source) => source.slice(source.indexOf("export const PLAN_IDS"));
  assert.equal(shared(own), shared(other));
});

test("a limit refuses only the next resource and names the plan that allows more", () => {
  const free = { accountType: "BASIC" };
  assert.equal(features.resourceCheck(free, "websites", 0).allowed, true);
  const full = features.resourceCheck(free, "websites", 1);
  assert.equal(full.allowed, false);
  assert.equal(full.upgrade.id, "PRO");
  assert.equal(full.message, "Websites: your plan allows 1. Upgrade to Pro to add more.");
  // A grandfathered seller far above the limit is told the plan that fits what they have.
  const crowded = features.resourceCheck(free, "websites", 7);
  assert.equal(crowded.allowed, false);
  assert.equal(crowded.upgrade.id, "NETWORK");
  // Network has no limit of its own, only the fair-use cap, and no upgrade to offer.
  const network = features.resourceCheck({ accountType: "NETWORK" }, "activeProducts", plans.FAIR_USE.activeProducts);
  assert.equal(network.allowed, false);
  assert.equal(network.fairUse, true);
  assert.equal(network.upgrade, null);
  assert.match(network.message, /fair-use limit/);
  // A grant counts like a subscription.
  const granted = { accountType: "BASIC", grantedPlan: "PRO", grantedPlanUntil: null };
  assert.equal(features.resourceCheck(granted, "discordServers", 2).allowed, true);
  assert.equal(features.resourceCheck(granted, "discordServers", 3).allowed, false);
});

test("feature checks name the cheapest plan with the feature", () => {
  const check = features.featureCheck({ accountType: "BASIC" }, "affiliates");
  assert.equal(check.allowed, false);
  assert.equal(check.upgrade.id, "PRO");
  assert.equal(check.message, "Affiliates: available on the Pro plan.");
  assert.equal(features.featureCheck({ accountType: "PRO" }, "apiAccess").upgrade.id, "NETWORK");
  assert.equal(features.featureCheck({ accountType: "NETWORK" }, "apiAccess").allowed, true);
  assert.throws(() => features.assertFeature({ accountType: "PRO" }, "webhookEndpoints"), (error) => error.code === "plan_feature");
  // The pricing page and usage page list only features the plan contract knows.
  for (const feature of features.QUICKPAY_FEATURES) assert.ok(plans.PLAN_FEATURES.includes(feature.key), feature.key);
});

test("plan limit messages translate to Polish by pattern", async () => {
  const i18n = await loadModule("src/lib/i18n.js", {}, { Intl, Math, JSON, URL });
  const api = (await loadModule("src/content/i18n/pl/api.js", {})).default;
  const pl = i18n.createT("pl", {}, api);
  assert.equal(pl.api("Websites: your plan allows 1. Upgrade to Pro to add more."), "Strony: Twój plan pozwala na 1. Przejdź na plan Pro, aby dodać więcej.");
  assert.equal(pl.api("Affiliates: available on the Pro plan."), "Partnerzy: dostępne w planie Pro.");
});

function fakeDb({ plan = "BASIC", guilds = 0, websites = 0, buttons = [], guildProducts = [], roleProducts = [], closed = false } = {}) {
  const calls = [];
  const db = {
    user: {
      updateMany: async ({ where }) => {
        calls.push(["lock", where.id]);
        return { count: closed ? 0 : 1 };
      },
      findUnique: async ({ where }) => ({ id: where.id, accountType: plan, grantedPlan: null, grantedPlanUntil: null }),
    },
    guild: { count: async () => guilds },
    website: { count: async () => websites },
    checkoutButton: { count: async ({ where }) => buttons.filter((row) => row.active === where.active).length },
    guildProduct: { count: async ({ where }) => guildProducts.filter((row) => row.active === where.active).length },
    roleSubscriptionProduct: { count: async ({ where }) => roleProducts.filter((row) => row.active === where.active).length },
    teamMember: { count: async () => 0 },
  };
  return { db, calls };
}

test("reserveSlot locks the seller before counting, and only active products count", async () => {
  const { db, calls } = fakeDb({ buttons: [{ active: true }, { active: false }], guildProducts: Array.from({ length: 23 }, () => ({ active: true })), roleProducts: [{ active: false }] });
  assert.equal(await usage.countActiveProducts(db, "user_a"), 24);
  const ok = await usage.reserveSlot(db, "user_a", "activeProducts");
  assert.equal(ok.ok, true);
  assert.deepEqual(calls[0], ["lock", "user_a"]);
  const { db: full } = fakeDb({ guildProducts: Array.from({ length: 25 }, () => ({ active: true })) });
  const refused = await usage.reserveSlot(full, "user_a", "activeProducts");
  assert.equal(refused.ok, false);
  const response = usage.slotRefused(refused);
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.code, "plan_limit");
  assert.equal(body.upgrade.id, "PRO");
  const { db: gone } = fakeDb({ closed: true });
  assert.equal((await usage.reserveSlot(gone, "user_a", "websites")).closed, true);
});

test("the usage page marks resources above the plan without hiding anything", async () => {
  const { db } = fakeDb({ guilds: 3, websites: 1, guildProducts: Array.from({ length: 40 }, () => ({ active: true })) });
  const report = await usage.planUsage(db, { id: "user_a", accountType: "BASIC" });
  const row = (key) => report.resources.find((entry) => entry.key === key);
  assert.equal(row("discordServers").over, true);
  assert.equal(row("discordServers").used, 3);
  assert.equal(row("websites").over, false);
  assert.equal(row("websites").full, true);
  assert.equal(row("activeProducts").over, true);
  assert.equal(row("activeProducts").upgrade.id, "PRO");
  assert.equal(report.plan.feePercent, 5);
  assert.equal(report.features.affiliates, false);
});

function websiteWorld(plan, existing) {
  const state = { websites: existing.map((domain, index) => ({ id: `web_old_${index}`, ownerId: "user_a", domain })) };
  const prisma = {
    user: {
      updateMany: async () => ({ count: 1 }),
      findUnique: async ({ where }) => ({ id: where.id, accountType: plan, grantedPlan: null, grantedPlanUntil: null }),
    },
    website: {
      findUnique: async ({ where }) => state.websites.find((row) => row.domain === where.domain) ?? null,
      count: async ({ where }) => state.websites.filter((row) => row.ownerId === where.ownerId).length,
      create: async ({ data }) => {
        const row = { id: `web_${state.websites.length + 1}`, ...data };
        state.websites.push(row);
        return { id: row.id, domain: row.domain };
      },
      update: async ({ where }) => ({ id: where.id }),
    },
    $transaction: async (fn) => fn(prisma),
  };
  return { state, prisma };
}

async function websitesRoute(world) {
  const session = { getSession: async () => ({ user: { id: "user_a" } }) };
  return loadModule("src/app/api/websites/route.js", {
    "@/lib/legal": await acceptedLegalModule(),
    crypto: { default: crypto },
    "@/lib/session": session,
    "@/lib/workspace": workspaceFromSession(session),
    "@/lib/prisma": { prisma: world.prisma },
    "@/lib/api": {
      ok: (data, init) => Response.json({ error: false, ...data }, init),
      fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
    },
    "@/lib/origin": {
      normaliseOrigin: (value) => (typeof value === "string" && value.startsWith("https://") ? new URL(value).origin : null),
      returnAddress: () => ({ value: null }),
    },
  }, globals);
}

const add = (domain) => new Request("https://quickpay.test/api/websites", { method: "POST", body: JSON.stringify({ domain }) });

test("Free adds one website; a grandfathered seller keeps every website but cannot add another", async () => {
  const fresh = websiteWorld("BASIC", []);
  const route = await websitesRoute(fresh);
  assert.equal((await route.POST(add("https://one.example"))).status, 201);
  const second = await route.POST(add("https://two.example"));
  assert.equal(second.status, 403);
  const body = await second.json();
  assert.equal(body.code, "plan_limit");
  assert.equal(body.upgrade.name, "Pro");
  assert.equal(fresh.state.websites.length, 1);

  const legacy = websiteWorld("BASIC", ["https://a.example", "https://b.example", "https://c.example"]);
  const legacyRoute = await websitesRoute(legacy);
  assert.equal((await legacyRoute.POST(add("https://d.example"))).status, 403);
  assert.equal(legacy.state.websites.length, 3, "nothing the seller had is removed");
  // Adding a website the seller already has still answers as before.
  assert.equal((await legacyRoute.POST(add("https://a.example"))).status, 409);
});

test("Pro adds up to five websites and Network more", async () => {
  const pro = websiteWorld("PRO", ["https://1.example", "https://2.example", "https://3.example", "https://4.example"]);
  const proRoute = await websitesRoute(pro);
  assert.equal((await proRoute.POST(add("https://5.example"))).status, 201);
  assert.equal((await proRoute.POST(add("https://6.example"))).status, 403);
  const network = websiteWorld("NETWORK", Array.from({ length: 20 }, (_, index) => `https://n${index}.example`));
  assert.equal((await (await websitesRoute(network)).POST(add("https://more.example"))).status, 201);
});
