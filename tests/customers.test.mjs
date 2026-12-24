import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL, URLSearchParams };
const plain = (value) => JSON.parse(JSON.stringify(value));
const json = (body, init = {}) => Response.json(body, init);
const api = { ok: (data, init) => json({ error: false, ...data }, init), fail: (message, status = 400) => json({ error: true, message }, { status }) };

const filtersLib = await loadModule("src/lib/customer-filters.js", {}, pure);
const customersLib = await loadModule("src/lib/customers.js", {}, { ...pure, console });
const team = await loadModule("src/lib/team.js", { "node:crypto": crypto });

const SELLERS = {
  seller_free: { name: "Free", deletedAt: null, accountType: "BASIC" },
  seller_pro: { name: "Pro", deletedAt: null, accountType: "PRO" },
  seller_net: { name: "Net", deletedAt: null, accountType: "NETWORK" },
};

// The real workspace module over a stand-in database: the signed-in user, the team they asked for (the cookie)
// and their membership rows decide the workspace and its effective permissions, exactly as in production.
async function workspaceFor({ userId, cookie = null, members = [] }) {
  const db = {
    teamMember: {
      findUnique: async ({ where }) => {
        const { sellerId, userId: user } = where.sellerId_userId;
        const row = members.find((member) => member.sellerId === sellerId && member.userId === user);
        return row ? { createdAt: new Date("2026-01-01"), permissions: [], ...row, seller: SELLERS[sellerId] } : null;
      },
      findMany: async ({ where }) => members.filter((member) => member.sellerId === where.sellerId).map((member) => ({ createdAt: new Date("2026-01-01"), ...member })),
    },
  };
  const events = [];
  const lib = await loadModule("src/lib/workspace.js", {
    "next/headers": { cookies: async () => ({ get: (name) => (name === team.WORKSPACE_COOKIE && cookie ? { value: cookie } : undefined) }) },
    "next/navigation": { redirect: (to) => { throw new Error(`redirect ${to}`); } },
    "@/lib/api": api,
    "@/lib/prisma": { prisma: db },
    "@/lib/session": { getSession: async () => (userId ? { user: { id: userId } } : null), requireUser: async () => ({ id: userId }) },
    "@/lib/team": { ...team, recordTeamEvent: async (_db, event) => events.push(event) },
  });
  return { lib, events };
}

const ROUTE_DEPS = (workspace, prisma, customers = {}) => ({
  "@/lib/api": api,
  "@/lib/workspace": workspace.lib,
  "@/lib/prisma": { prisma },
  "@/lib/customers": { ...customersLib, ...customers },
  "@/lib/rate-limit": { rateLimit: async () => ({ ok: true, retryAfter: 0 }) },
});

const CUSTOMER = { id: "a".repeat(24), key: "e:ann@example.com", saleIds: ["sale_1"], emails: ["ann@example.com"], discordIds: [] };
// Only seller_pro, seller_free and seller_net have this customer; any other workspace gets nothing.
const findCustomer = (owners = ["seller_pro", "seller_free", "seller_net"]) => {
  const calls = [];
  const fn = async (_db, sellerId, id) => {
    calls.push(sellerId);
    return owners.includes(sellerId) && id === CUSTOMER.id ? CUSTOMER : null;
  };
  return { fn, calls };
};
const params = (values) => ({ params: Promise.resolve(values) });
const post = (body) => new Request("https://x/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function fakePrisma(sellerId, extra = {}) {
  const created = [];
  return {
    created,
    user: { findUnique: async ({ where }) => SELLERS[where.id] ?? SELLERS[sellerId] },
    customerNote: {
      create: async ({ data }) => (created.push(data), { id: "cnote_1", body: data.body, createdAt: new Date() }),
      deleteMany: async ({ where }) => ({ count: where.sellerId === "seller_free" || where.sellerId === "seller_pro" ? 1 : 0 }),
    },
    customerSegment: {
      count: async () => extra.segments ?? 0,
      create: async ({ data }) => (created.push(data), { id: "cseg_1", name: data.name, filters: data.filters }),
    },
    ...extra,
  };
}

test("filters are read strictly from the query string and saved segments", () => {
  const f = filtersLib.readCustomerFilters({ q: "  Ann  ", refunded: "1", subscribed: "on", min: "12,5", currency: "eur", from: "2026-11-30", to: "2026-11-01", sort: "spend", page: "3" });
  assert.deepEqual(plain(f), { q: "Ann", refunded: true, subscribed: true, min: 12.5, currency: "EUR", from: "2026-11-01", to: "2026-11-30", sort: "spend", page: 3 });
  const bad = filtersLib.readCustomerFilters({ min: "-4", currency: "XXX", from: "2026-02-31", to: "yesterday", sort: "drop table", page: "-1", refunded: "maybe" });
  assert.deepEqual(plain(bad), { q: "", refunded: false, subscribed: false, min: null, currency: "PLN", from: null, to: null, sort: "last", page: 1 });
  assert.equal(filtersLib.readCustomerFilters({ q: "x".repeat(500) }).q.length, filtersLib.MAX_QUERY);
  assert.equal(filtersLib.readCustomerFilters({ min: "1e12" }).min, filtersLib.MAX_SPEND);
  assert.equal(filtersLib.customersHref(filtersLib.readCustomerFilters({})), "/dash/customers");
  assert.equal(filtersLib.customersHref(f, 1), "/dash/customers?q=Ann&refunded=1&subscribed=1&min=12.5&currency=EUR&from=2026-11-01&to=2026-11-30&sort=spend");
  // Read back, the link gives the same filters.
  assert.deepEqual(plain(filtersLib.readCustomerFilters(Object.fromEntries(new URL(`https://x${filtersLib.customersHref(f, 3)}`).searchParams))), plain(f));
  // The Filters button counts what its panel holds: the search and the sort order sit outside it, two dates are one filter.
  assert.equal(filtersLib.panelFilters(f), 4);
  assert.equal(filtersLib.panelFilters(filtersLib.readCustomerFilters({ q: "Ann", sort: "spend", currency: "EUR" })), 0);
  assert.equal(filtersLib.panelFilters(filtersLib.readCustomerFilters({ min: "5", to: "2026-11-30" })), 2);
  const window = filtersLib.purchaseWindow(f);
  assert.equal(window.from.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(window.until.toISOString(), "2026-12-01T00:00:00.000Z", "the end day is included");

  assert.ok(filtersLib.segmentInput({ name: " " }).error);
  assert.ok(filtersLib.segmentInput({ name: "x".repeat(61) }).error);
  const segment = filtersLib.segmentInput({ name: " Big spenders ", filters: { min: "500", sort: "spend", page: "4", evil: "1; drop" } });
  assert.deepEqual(plain(segment.data), { name: "Big spenders", filters: { min: "500", sort: "spend" } }, "only known filters are kept, never the page");
});

test("customer keys: a Discord id wins over an email, and emails are normalized", () => {
  assert.equal(customersLib.saleCustomerKey({ customerEmail: " Ann@Example.COM ", discordUserId: null }), "e:ann@example.com");
  assert.equal(customersLib.saleCustomerKey({ customerEmail: "ann@example.com", discordUserId: "123" }), "d:123");
  assert.equal(customersLib.saleCustomerKey({ customerEmail: "  ", discordUserId: "" }), null);
  assert.deepEqual(plain(customersLib.customerKeys({ key: "d:1", discordIds: ["1"], emails: ["a@b.c"] })), ["d:1", "e:a@b.c"]);
  assert.ok(customersLib.noteInput({ body: "   " }).error);
  assert.ok(customersLib.noteInput({ body: "x".repeat(2001) }).error);
  assert.equal(customersLib.noteInput({ body: " Called about a refund \r\n" }).value, "Called about a refund");
});

test("the customer CSV is formula-safe and lists spend per currency", () => {
  const csv = customersLib.customersCsv([
    { email: "=cmd|calc@x.io", discordUserId: null, firstAt: new Date("2026-01-01T00:00:00Z"), lastAt: new Date("2026-02-01T00:00:00Z"), orders: 2, spend: [{ currency: "PLN", amount: 10 }, { currency: "JPY", amount: 500 }], refunds: 1, disputes: 0, activeSubscriptions: 0 },
  ]);
  const [header, row] = csv.trim().split("\r\n");
  assert.equal(header, customersLib.CUSTOMERS_CSV_HEADER.join(","));
  assert.ok(row.startsWith(`"'=cmd|calc@x.io"`), row);
  assert.ok(row.includes(`"10.00 PLN; 500 JPY"`), row);
});

test("roles: admin manages customers, support and viewer see them, developer does not", () => {
  assert.ok(team.can("admin", "customers.view") && team.can("admin", "customers.manage"));
  assert.ok(team.can("support", "customers.view") && !team.can("support", "customers.manage"));
  assert.ok(team.can("viewer", "customers.view") && !team.can("viewer", "customers.manage"));
  assert.ok(!team.can("developer", "customers.view") && !team.can("developer", "customers.manage"));
});

test("notes need Pro to add, stay deletable after a downgrade, and need customers.manage", async () => {
  const route = async (workspace, prisma, found = findCustomer()) => loadModule("src/app/api/customers/[id]/notes/route.js", ROUTE_DEPS(workspace, prisma, { findCustomer: found.fn }));
  const body = post({ body: "Prefers email" });

  const free = await route(await workspaceFor({ userId: "seller_free" }), fakePrisma("seller_free"));
  const refused = await free.POST(body.clone(), params({ id: CUSTOMER.id }));
  assert.equal(refused.status, 403);
  const refusal = await refused.json();
  assert.equal(refusal.code, "plan_feature");
  assert.equal(refusal.upgrade.id, "PRO");

  const proDb = fakePrisma("seller_pro");
  const pro = await route(await workspaceFor({ userId: "seller_pro" }), proDb);
  const added = await pro.POST(body.clone(), params({ id: CUSTOMER.id }));
  assert.equal(added.status, 200);
  assert.deepEqual(plain(proDb.created), [{ sellerId: "seller_pro", customerKey: CUSTOMER.key, body: "Prefers email", authorId: "seller_pro" }]);

  // A viewer on the Pro team can read customers but not write notes.
  const viewer = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "viewer" }] }), fakePrisma("seller_pro"));
  assert.equal((await viewer.POST(body.clone(), params({ id: CUSTOMER.id }))).status, 403);

  // An admin of the Pro team writes into the Pro seller's workspace.
  const adminDb = fakePrisma("seller_pro");
  const admin = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "admin" }] }), adminDb);
  assert.equal((await admin.POST(body.clone(), params({ id: CUSTOMER.id }))).status, 200);
  assert.equal(adminDb.created[0].sellerId, "seller_pro");
  assert.equal(adminDb.created[0].authorId, "mia");

  const deleteRoute = await loadModule("src/app/api/customers/[id]/notes/[noteId]/route.js", ROUTE_DEPS(await workspaceFor({ userId: "seller_free" }), fakePrisma("seller_free"), { findCustomer: findCustomer().fn }));
  const removed = await deleteRoute.DELETE(new Request("https://x/api", { method: "DELETE" }), params({ id: CUSTOMER.id, noteId: "cnote_1" }));
  assert.equal(removed.status, 200, "existing notes can still be deleted on Free");
});

test("a member of seller A never reaches seller B's customers", async () => {
  // Mia is on seller_pro's team. With no cookie, or a cookie for a team she is not on, she acts in her own account.
  const members = [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "admin" }];
  for (const cookie of [null, "seller_net"]) {
    const found = findCustomer(["seller_net"]);
    const route = await loadModule("src/app/api/customers/[id]/data/route.js", ROUTE_DEPS(await workspaceFor({ userId: "mia", cookie, members }), fakePrisma("mia"), { findCustomer: found.fn }));
    const response = await route.GET(new Request("https://x/api"), params({ id: CUSTOMER.id }));
    assert.equal(response.status, 404, String(cookie));
    assert.deepEqual(found.calls, ["mia"], "the lookup is scoped to the workspace's seller, never the cookie's");
  }
  const found = findCustomer(["seller_net"]);
  const inTeam = await loadModule("src/app/api/customers/[id]/erase/route.js", ROUTE_DEPS(await workspaceFor({ userId: "mia", cookie: "seller_pro", members }), fakePrisma("seller_pro"), { findCustomer: found.fn }));
  assert.equal((await inTeam.POST(post({ confirm: "erase" }), params({ id: CUSTOMER.id }))).status, 404);
  assert.deepEqual(found.calls, ["seller_pro"]);
});

test("segments need Pro to save, at most 20, and customers.manage", async () => {
  const route = async (workspace, prisma) => loadModule("src/app/api/customers/segments/route.js", { ...ROUTE_DEPS(workspace, prisma), "@/lib/customer-filters": filtersLib });
  const body = post({ name: "Refunded", filters: { refunded: "1" } });
  const free = await (await route(await workspaceFor({ userId: "seller_free" }), fakePrisma("seller_free"))).POST(body.clone());
  assert.equal(free.status, 403);
  assert.equal((await free.json()).code, "plan_feature");
  const db = fakePrisma("seller_pro");
  assert.equal((await (await route(await workspaceFor({ userId: "seller_pro" }), db)).POST(body.clone())).status, 200);
  assert.deepEqual(plain(db.created), [{ sellerId: "seller_pro", name: "Refunded", filters: { refunded: "1" }, createdById: "seller_pro" }]);
  const full = await (await route(await workspaceFor({ userId: "seller_pro" }), fakePrisma("seller_pro", { segments: 20 }))).POST(body.clone());
  assert.equal(full.status, 409);
  const support = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "support" }] }), fakePrisma("seller_pro"));
  assert.equal((await support.POST(body.clone())).status, 403);
});

test("the customer CSV needs the exports feature and a role that may export", async () => {
  const rows = [];
  const route = async (workspace, sellerId) =>
    loadModule("src/app/api/customers/export/route.js", {
      ...ROUTE_DEPS(workspace, fakePrisma(sellerId), {
        customerRows: async (_db, seller, filters) => {
          rows.push([seller, filters.refunded]);
          return { rows: [], total: 0 };
        },
      }),
      "@/lib/customer-filters": filtersLib,
    }, { URL });
  const request = new Request("https://x/api/customers/export?refunded=1");
  assert.equal((await (await route(await workspaceFor({ userId: "seller_free" }), "seller_free")).GET(request)).status, 403);
  const ok = await (await route(await workspaceFor({ userId: "seller_pro" }), "seller_pro")).GET(request);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /text\/csv/);
  assert.deepEqual(rows, [["seller_pro", true]]);
  // Support sees customers but has no export permission.
  const support = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "support" }] }), "seller_pro");
  assert.equal((await support.GET(request)).status, 403);
  const developer = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "developer" }] }), "seller_pro");
  assert.equal((await developer.GET(request)).status, 403);
});

test("erasing needs customers.manage and the confirmation word, is refused with reasons, and leaves an audit event", async () => {
  const erased = [];
  const route = async (workspace, blockers = []) =>
    loadModule(
      "src/app/api/customers/[id]/erase/route.js",
      ROUTE_DEPS(workspace, fakePrisma("seller_free"), {
        findCustomer: findCustomer().fn,
        eraseBlockers: async () => blockers,
        eraseCustomer: async (_db, sellerId, customer) => (erased.push([sellerId, customer.id]), { sales: 1, tips: 0, subscriptions: 0, deliveries: 0, notes: 2 }),
      }),
    );
  const owner = await workspaceFor({ userId: "seller_free" });
  const free = await route(owner);
  assert.equal((await free.POST(post({}), params({ id: CUSTOMER.id }))).status, 400, "the word is required");
  assert.equal((await free.POST(post({ confirm: "yes" }), params({ id: CUSTOMER.id }))).status, 400);

  const blocked = await (await route(owner, ["role", "dispute"])).POST(post({ confirm: "erase" }), params({ id: CUSTOMER.id }));
  assert.equal(blocked.status, 409);
  const reasons = await blocked.json();
  assert.deepEqual(reasons.reasons, [customersLib.ERASE_REASONS.role, customersLib.ERASE_REASONS.dispute]);
  assert.deepEqual(erased, []);

  const done = await free.POST(post({ confirm: " Erase " }), params({ id: CUSTOMER.id }));
  assert.equal(done.status, 200, "erasing is available on every plan");
  assert.deepEqual(erased, [["seller_free", CUSTOMER.id]]);
  assert.deepEqual(plain(owner.events), [{ sellerId: "seller_free", actorId: "seller_free", action: "customer.erased", detail: { sales: 1, subscriptions: 0, notes: 2 } }]);
  assert.ok(!JSON.stringify(owner.events).includes("ann@"), "the audit event holds no personal data");

  for (const role of ["viewer", "support", "developer"]) {
    const member = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role }] }));
    assert.equal((await member.POST(post({ confirm: "erase" }), params({ id: CUSTOMER.id }))).status, 403, role);
  }
});

test("the data export is a JSON download for customers.manage, with an audit event", async () => {
  const route = async (workspace) =>
    loadModule("src/app/api/customers/[id]/data/route.js", ROUTE_DEPS(workspace, fakePrisma("seller_pro"), {
      findCustomer: findCustomer().fn,
      customerDataExport: async () => ({ identifiers: { emails: CUSTOMER.emails }, purchases: [{ id: "sale_1" }], subscriptions: [], notes: [] }),
    }));
  const owner = await workspaceFor({ userId: "seller_pro" });
  const response = await (await route(owner)).GET(new Request("https://x/api"), params({ id: CUSTOMER.id }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /attachment; filename="quickpay-customer-a{24}\.json"/);
  assert.equal((await response.json()).purchases.length, 1);
  assert.equal(owner.events[0].action, "customer.exported");
  const viewer = await route(await workspaceFor({ userId: "mia", cookie: "seller_pro", members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "viewer" }] }));
  assert.equal((await viewer.GET(new Request("https://x/api"), params({ id: CUSTOMER.id }))).status, 403);
});

test("a member's own customers.manage works on Network and stops after a downgrade", async () => {
  const route = async (cookie) =>
    loadModule("src/app/api/customers/[id]/data/route.js", ROUTE_DEPS(await workspaceFor({
      userId: "mia",
      cookie,
      members: [
        { id: "tm1", sellerId: "seller_net", userId: "mia", role: "viewer", permissions: ["customers.view", "customers.manage"] },
        { id: "tm2", sellerId: "seller_pro", userId: "mia", role: "viewer", permissions: ["customers.view", "customers.manage"] },
      ],
    }), fakePrisma(cookie), { findCustomer: findCustomer().fn, customerDataExport: async () => ({ purchases: [] }) }));
  assert.equal((await (await route("seller_net")).GET(new Request("https://x/api"), params({ id: CUSTOMER.id }))).status, 200);
  assert.equal((await (await route("seller_pro")).GET(new Request("https://x/api"), params({ id: CUSTOMER.id }))).status, 403, "on Pro the viewer role's defaults apply");
});
