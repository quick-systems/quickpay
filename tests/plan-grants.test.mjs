import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule, workspaceFromSession, adminSessionDb } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const ENV = { ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key", NEXTAUTH_URL: "https://quickpay.test" };
const NOW = new Date("2026-12-13T12:00:00Z");
const plans = await loadModule("src/lib/plans.js", {}, { Intl, Math, JSON, URL, Date });
const plain = (value) => JSON.parse(JSON.stringify(value));

const seller = (extra = {}) => ({
  id: "user_seller",
  name: "Seller",
  email: "seller@example.test",
  discordUsername: "seller",
  accountType: "BASIC",
  stripeSubscriptionId: null,
  grantedPlan: null,
  grantedPlanUntil: null,
  grantedPlanNote: null,
  deletedAt: null,
  updatedAt: NOW,
  ...extra,
});

test("the effective plan is the higher of the subscription and an unexpired grant", () => {
  const status = (accountType, grantedPlan, grantedPlanUntil = null) => plain(plans.planStatus({ accountType, grantedPlan, grantedPlanUntil }, NOW));
  assert.deepEqual(status("BASIC", null), { plan: "BASIC", subscribed: "BASIC", grant: null, granted: false });
  assert.deepEqual(status("BASIC", "NETWORK"), { plan: "NETWORK", subscribed: "BASIC", grant: { plan: "NETWORK", until: null }, granted: true });
  assert.equal(status("PRO", "NETWORK").plan, "NETWORK");
  assert.equal(status("BASIC", "PRO").plan, "PRO");
  assert.deepEqual(status("NETWORK", "PRO"), { plan: "NETWORK", subscribed: "NETWORK", grant: { plan: "PRO", until: null }, granted: false });
  assert.equal(status("PRO", "PRO").granted, true, "a grant equal to the subscription covers it, so the page shows the grant");
  assert.equal(status("PRO", "PRO").plan, "PRO");
  assert.equal(status("BASIC", "BASIC").plan, "BASIC");

  assert.equal(plans.effectivePlan({ accountType: "BASIC", grantedPlan: "NETWORK" }), "NETWORK");
  assert.equal(plans.planOf({ accountType: "BASIC", grantedPlan: "NETWORK" }), "NETWORK", "a user row means the plan the seller has now");
  assert.equal(plans.planOf("BASIC"), "BASIC");
  assert.equal(plans.isPaidPlan({ accountType: "BASIC", grantedPlan: "PRO" }), true);
  assert.equal(plans.isPaidPlan("BASIC"), false);
  assert.deepEqual(
    [plans.shopLimitFor({ accountType: "PRO", grantedPlan: "NETWORK" }), plans.analyticsDaysFor({ accountType: "BASIC", grantedPlan: "NETWORK" })],
    [null, 365]
  );
  assert.equal(plans.hasProThemes({ accountType: "BASIC", grantedPlan: "PRO" }), true);
});

test("a grant ends at its last moment, and a broken end date never counts", () => {
  const user = (until) => ({ accountType: "PRO", grantedPlan: "NETWORK", grantedPlanUntil: until });
  assert.equal(plans.effectivePlan(user(new Date(NOW.getTime() + 1)), NOW), "NETWORK");
  assert.equal(plans.effectivePlan(user(NOW), NOW), "PRO");
  assert.equal(plans.effectivePlan(user("2026-12-12T23:59:59.999Z"), NOW), "PRO");
  assert.equal(plans.effectivePlan(user("2026-12-31T23:59:59.999Z"), NOW), "NETWORK");
  assert.equal(plans.effectivePlan(user("not a date"), NOW), "PRO");
  assert.equal(plans.activeGrant(user(NOW), NOW), null);
  assert.equal(plans.activeGrant({ grantedPlan: "BASIC" }, NOW), null);
  assert.equal(plans.activeGrant(null, NOW), null);
});

test("fees follow the effective plan and a seller's own rate still wins over a grant", () => {
  const until = new Date(Date.now() + 86_400_000);
  assert.equal(plans.feePercentForUser({ accountType: "BASIC", grantedPlan: "NETWORK" }), 0);
  assert.equal(plans.feePercentForUser({ accountType: "BASIC", grantedPlan: "PRO", grantedPlanUntil: until }), 1.5);
  assert.equal(plans.feePercentForUser({ accountType: "PRO", grantedPlan: "NETWORK", grantedPlanUntil: "2020-01-01T00:00:00Z" }), 1.5);
  assert.equal(plans.feePercentForUser({ accountType: "BASIC", grantedPlan: "NETWORK", feePercentOverride: "2.5" }), 2.5);
  assert.equal(plans.feePercentForUser({ accountType: "NETWORK", grantedPlan: "PRO", feePercentOverride: 0 }), 0);
  assert.equal(plans.feePercentForUser({ accountType: "BASIC", grantedPlan: "NETWORK" }, { PLAN_FEE_PERCENT_NETWORK: "0.5" }), 0.5);
});

test("a grant covers its own plan and the ones below it, and reads as granted with its last day", () => {
  const network = { plan: "NETWORK", until: null };
  const pro = { plan: "PRO", until: "2026-12-31T23:59:59.999Z" };
  assert.deepEqual(["BASIC", "PRO", "NETWORK"].map((id) => plans.grantCovers(network, id)), [true, true, true]);
  assert.deepEqual(["BASIC", "PRO", "NETWORK"].map((id) => plans.grantCovers(pro, id)), [true, true, false]);
  assert.equal(plans.grantCovers(null, "PRO"), false);
  assert.equal(plans.grantLabel(network), "Network, granted");
  assert.equal(plans.grantLabel(pro), "Pro, granted until 31 December 2026");
  assert.equal(plans.grantLabel(null), null);
});

test("the plan filter matches a subscription or an unexpired grant", () => {
  const where = plans.planWhere(["PRO", "NETWORK"], NOW);
  const prisma = memoryPrisma({
    user: [
      seller({ id: "subscribed", accountType: "PRO" }),
      seller({ id: "granted", grantedPlan: "NETWORK" }),
      seller({ id: "granted_later", grantedPlan: "PRO", grantedPlanUntil: new Date("2027-01-01T00:00:00Z") }),
      seller({ id: "expired", grantedPlan: "NETWORK", grantedPlanUntil: new Date("2026-12-01T00:00:00Z") }),
      seller({ id: "free" }),
    ],
  });
  return prisma.prisma.user.findMany({ where }).then((rows) => {
    assert.deepEqual(rows.map((row) => row.id), ["subscribed", "granted", "granted_later"]);
  });
});

async function grantsLib(world) {
  return loadModule(
    "src/lib/plan-grants.js",
    { "node:crypto": { randomUUID: crypto.randomUUID }, "@/lib/prisma": { prisma: world.prisma }, "@/lib/plans": plans },
    { Date, JSON, Number, String }
  );
}

test("an admin's grant input is Pro or Network, an optional future last day and a short note", async () => {
  const lib = await grantsLib(memoryPrisma());
  const parse = (body) => plain(lib.parseGrant(body, NOW));
  assert.deepEqual(parse({ plan: "network", until: null, note: "  owner  " }), { grant: { plan: "NETWORK", until: null, note: "owner" } });
  assert.deepEqual(parse({ plan: "PRO", until: "2026-12-13", note: "trial\n week" }), {
    grant: { plan: "PRO", until: "2026-12-13T23:59:59.999Z", note: "trial week" },
  });
  assert.match(parse({ plan: "free", note: "x" }).error, /Pro or Network/);
  assert.match(parse({ plan: "basic", note: "x" }).error, /Pro or Network/);
  assert.match(parse({ plan: "pro", until: "2026-12-12", note: "x" }).error, /today or later/);
  assert.match(parse({ plan: "pro", until: "2027-02-30", note: "x" }).error, /does not exist/);
  assert.match(parse({ plan: "pro", until: "13/12/2026", note: "x" }).error, /last day/);
  assert.match(parse({ plan: "pro", until: "2040-01-01", note: "x" }).error, /within 10 years/);
  assert.match(parse({ plan: "pro", note: "   " }).error, /note/);
  assert.match(parse({ plan: "pro", note: "x".repeat(201) }).error, /200/);
  assert.equal(parse({ plan: "pro", note: "x".repeat(200) }).grant.note.length, 200);
});

test("granting, changing and revoking only touch the grant columns and each writes one audit entry", async () => {
  const world = memoryPrisma({ user: [seller({ accountType: "PRO", stripeSubscriptionId: "sub_1" }), seller({ id: "user_gone", deletedAt: NOW })] });
  const lib = await grantsLib(world);
  const row = () => world.tables.user[0];

  const given = await lib.savePlanGrant({ actorId: "user_admin", userId: "user_seller", grant: { plan: "NETWORK", until: null, note: "owner" } });
  assert.equal(given.seller.plan, "NETWORK");
  assert.equal(given.seller.granted, true);
  assert.deepEqual([row().accountType, row().stripeSubscriptionId, row().grantedPlan, row().grantedPlanNote], ["PRO", "sub_1", "NETWORK", "owner"]);

  const until = new Date("2027-01-31T23:59:59.999Z");
  await lib.savePlanGrant({ actorId: "user_admin", userId: "user_seller", grant: { plan: "PRO", until, note: "partner" } });
  assert.deepEqual([row().grantedPlan, row().grantedPlanUntil, row().grantedPlanNote], ["PRO", until, "partner"]);

  const revoked = await lib.savePlanGrant({ actorId: "user_admin", userId: "user_seller", grant: null });
  assert.equal(revoked.seller.plan, "PRO");
  assert.deepEqual([row().accountType, row().grantedPlan, row().grantedPlanUntil, row().grantedPlanNote], ["PRO", null, null, null]);

  const audit = world.tables.adminAuditLog;
  assert.deepEqual(audit.map((entry) => entry.action), ["plan_granted", "plan_grant_changed", "plan_grant_revoked"]);
  for (const entry of audit) {
    assert.deepEqual([entry.actorId, entry.app, entry.targetType, entry.targetId, entry.detail.via], ["user_admin", "quickpay", "user", "user_seller", "admin"]);
    assert.match(entry.id, /^aud_[0-9a-f]{32}$/);
  }
  assert.deepEqual(plain(audit[1].detail.before), { plan: "NETWORK", until: null, note: "owner" });
  assert.deepEqual(plain(audit[1].detail.after), { plan: "PRO", until: "2027-01-31T23:59:59.999Z", note: "partner" });
  assert.equal(audit[2].detail.after, null);

  assert.equal((await lib.savePlanGrant({ actorId: "user_admin", userId: "user_seller", grant: null })).status, 409);
  assert.equal((await lib.savePlanGrant({ actorId: "user_admin", userId: "user_gone", grant: { plan: "PRO", until: null, note: "x" } })).status, 404);
  assert.equal((await lib.savePlanGrant({ actorId: "user_admin", userId: "nobody", grant: { plan: "PRO", until: null, note: "x" } })).status, 404);
  assert.equal(world.tables.user[1].grantedPlan, null);
  assert.equal(audit.length, 3);
});

async function adminRoute(world, state) {
  const globals = { process: { env: ENV }, Buffer, URL, URLSearchParams, JSON, String, Number, Date };
  const adminAuth = await loadModule(
    "src/lib/admin-auth.js",
    {
      crypto: { default: crypto },
      "@/lib/prisma": { prisma: adminSessionDb() },
      "next/headers": { cookies: async () => ({ get: (name) => (name === "qp_admin" && state.cookie ? { value: state.cookie } : undefined) }) },
    },
    { ...globals, console }
  );
  const embedTest = await loadModule(
    "src/lib/embed-test.js",
    {
      "node:crypto": { randomUUID: crypto.randomUUID },
      "@/lib/admin-auth": adminAuth,
      "@/lib/embed-sandbox": { isSandboxId: () => false },
      "@/lib/prisma": { prisma: world.prisma },
      "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
      "@/lib/session": { getSession: async () => state.session },
      "@/lib/workspace": workspaceFromSession({ getSession: async () => state.session }),
    },
    globals
  );
  const api = {
    ok: (data, init) => Response.json({ error: false, ...data }, init),
    fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
  };
  const route = await loadModule(
    "src/app/api/admin/plan-grants/route.js",
    {
      "@/lib/admin-auth": adminAuth,
      "@/lib/api": api,
      "@/lib/embed-test": embedTest,
      "@/lib/plan-grants": await grantsLib(world),
      "@/lib/same-origin": await loadModule("src/lib/same-origin.js", {}, globals),
    },
    globals
  );
  return { route, adminAuth };
}

const request = (method, body, { origin = "https://quickpay.test", query = "" } = {}) => {
  const req = new Request(`https://quickpay.test/api/admin/plan-grants${query}`, {
    method,
    headers: { "content-type": "application/json", ...(origin ? { origin } : { "sec-fetch-site": "same-origin" }) },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
  req.nextUrl = new URL(req.url);
  return req;
};

test("only a signed in admin can look up, grant, change or revoke plans", async () => {
  const world = memoryPrisma({ user: [seller(), seller({ id: "user_admin", name: "Admin" }), seller({ id: "user_gone", deletedAt: NOW })] });
  const state = { cookie: null, session: null };
  const { route, adminAuth } = await adminRoute(world, state);
  const grant = { userId: "user_seller", plan: "network", until: null, note: "owner" };
  const attempts = () => [
    route.GET(request("GET", null, { origin: null, query: "?q=user_seller" })),
    route.POST(request("POST", grant)),
    route.DELETE(request("DELETE", { userId: "user_seller" })),
  ];
  const statuses = async () => (await Promise.all(attempts())).map((res) => res.status);

  assert.deepEqual(await statuses(), [404, 404, 404], "no admin cookie");
  state.session = { user: { id: "user_seller" } };
  assert.deepEqual(await statuses(), [404, 404, 404], "a signed in seller without the admin cookie");
  state.cookie = "123.forged";
  assert.deepEqual(await statuses(), [404, 404, 404], "a forged cookie");
  state.cookie = (await adminAuth.sessionCookie()).value;
  state.session = null;
  assert.deepEqual(await statuses(), [401, 401, 401], "admin cookie without an account");
  state.session = { user: { id: "user_gone" } };
  assert.deepEqual(await statuses(), [401, 401, 401], "a deleted account");
  state.session = { user: { id: "user_admin" } };
  const crossSite = await route.POST(request("POST", grant, { origin: "https://evil.example" }));
  assert.equal(crossSite.status, 403);
  assert.equal(world.tables.user[0].grantedPlan, null);
  assert.equal(world.tables.adminAuditLog, undefined);

  const found = await (await route.GET(request("GET", null, { origin: null, query: "?q=user_seller" }))).json();
  assert.deepEqual(found.sellers.map((row) => row.id), ["user_seller"]);
  assert.equal((await route.POST(request("POST", { ...grant, plan: "free" }))).status, 400);
  const given = await route.POST(request("POST", grant));
  assert.equal(given.status, 200);
  assert.equal((await given.json()).seller.plan, "NETWORK");
  assert.equal(world.tables.adminAuditLog[0].actorId, "user_admin");
  assert.equal((await route.DELETE(request("DELETE", { userId: "user_seller" }))).status, 200);
  assert.equal((await route.DELETE(request("DELETE", { userId: "user_seller" }))).status, 409);
  assert.deepEqual(world.tables.adminAuditLog.map((entry) => entry.action), ["plan_granted", "plan_grant_revoked"]);
});
