import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { legalContent, legalFlag, legalModule } from "./legal-helpers.mjs";

const ON = { LEGAL_V2_PUBLISHED: "true" };
const content = await legalContent();
const VERSION = content.currentVersion("terms");
const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

function world() {
  const state = {
    users: new Map([["user_a", { id: "user_a", email: "a@example.test", deletedAt: null, deletionRequestedAt: null, accountType: "BASIC", stripeAccountId: "acct_a" }]]),
    acceptances: [],
    websites: [],
    stripe: [],
    guildChanges: [],
    reads: 0,
  };
  const prisma = {
    user: {
      findUnique: async ({ where }) => (state.users.has(where.id) ? { ...state.users.get(where.id) } : null),
      updateMany: async ({ where }) => ({ count: state.users.get(where.id)?.deletedAt ? 0 : 1 }),
    },
    legalAcceptance: {
      findMany: async ({ where }) => {
        state.reads += 1;
        return state.acceptances
          .filter((row) => row.userId === where.userId && row.app === where.app && where.document.in.includes(row.document))
          .map(({ document, version }) => ({ document, version }));
      },
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true);
        let count = 0;
        for (const row of data) {
          const exists = state.acceptances.some((a) => a.userId === row.userId && a.app === row.app && a.document === row.document && a.version === row.version);
          if (!exists) {
            state.acceptances.push({ ...row, acceptedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    account: {
      findMany: async ({ where }) => (where.userId === "user_a" ? [{ providerAccountId: "123456789012345678" }] : []),
    },
    website: {
      findUnique: async () => null,
      create: async ({ data }) => {
        state.websites.push(data);
        return { id: `web_${state.websites.length}`, domain: data.domain };
      },
    },
    guild: {
      updateMany: async ({ data }) => {
        state.guildChanges.push(data);
        return { count: 1 };
      },
      findUnique: async () => ({ name: "Server" }),
    },
  };
  prisma.$transaction = async (run) => run(prisma);
  const stripeClient = {
    accounts: { create: async () => ({ id: "acct_new" }), update: async () => {} },
    accountLinks: {
      create: async ({ account }) => {
        state.stripe.push(["link", account]);
        return { url: `https://connect.stripe.test/${account}` };
      },
    },
    customers: { create: async () => ({ id: "cus_new" }) },
    subscriptions: { list: async () => ({ data: [] }) },
    checkout: {
      sessions: {
        list: async () => ({ data: [] }),
        create: async () => {
          state.stripe.push(["checkout"]);
          return { url: "https://checkout.stripe.test/pro" };
        },
      },
    },
  };
  const stripe = { getStripe: () => stripeClient, isStripeConfigured: () => true, getBaseUrl: () => "https://quickpay.test" };
  return { state, prisma, stripe };
}

const session = (id = "user_a") => ({ getSession: async () => (id ? { user: { id } } : null) });
const post = (body, headers = {}) =>
  new Request("https://quickpay.test/api", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://quickpay.test", host: "quickpay.test", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const accept = (state, documents, version = VERSION) => {
  for (const document of documents) state.acceptances.push({ userId: "user_a", app: "quickpay", document, version, acceptedAt: new Date() });
};

async function guardedRoutes(w, env) {
  const legal = await legalModule(w.prisma, env);
  const globals = { URL, Math, Symbol, process: { env } };
  const managed = (guild) => ({
    assertGuildManager: async () => guild,
    checkGuildManager: async () => ({ guild, unavailable: false }),
  });
  const guildsLib = {
    ...managed({ id: "g1", name: "Server", ownerId: null, pendingOwnerId: "user_a", pendingOwnerAt: new Date(), isDiscordOwner: true }),
    financialGuild: async () => null,
    freshChargesEnabled: async () => true,
    payoutPermissions: () => ({ isFinancialOwner: false, isDiscordOwner: true, canClaim: true, canAccept: true }),
    transferIsLive: () => true,
  };
  const acceptGuild = { ...guildsLib, ...managed({ id: "g1", name: "Server", ownerId: "user_b", pendingOwnerId: "user_a", pendingOwnerAt: new Date(), isDiscordOwner: false }) };
  const payoutsDeps = (guilds) => ({
    "@/lib/handover-subscriptions": { subscriptionsStaying: async () => [], subscriptionsStayMessage: () => "" },
    "@/lib/session": session(),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
    "@/lib/guilds": guilds,
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/pay-link": { expireSellerCheckouts: async () => 0 },
    "@/lib/notices": { discordIdsFor: async () => new Map(), plainServerName: (name) => name },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/payout-events": { canSeePayoutEvents: () => true, payoutEventsFor: async () => [], recordPayoutChange: async () => {} },
    "@/lib/legal": legal,
  });
  return {
    legal,
    websites: await loadModule("src/app/api/websites/route.js", {
      crypto: { default: crypto },
      "@/lib/session": session(),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/origin": { normaliseOrigin: (value) => (typeof value === "string" ? new URL(value).origin : null), returnAddress: () => ({ value: null }) },
      "@/lib/legal": legal,
    }, globals),
    connect: await loadModule("src/app/api/stripe/connect/route.js", {
      "@/lib/session": session(),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/stripe": w.stripe,
      "@/lib/stripe-connect": { getOrCreateAccount: async (user) => user.stripeAccountId },
      "@/lib/legal": legal,
    }, globals),
    pro: await loadModule("src/app/api/subscription/checkout/route.js", {
      "@/lib/session": session(),
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/api": api,
      "@/lib/stripe": w.stripe,
      "@/lib/plan-billing": { ...(await loadModule("src/lib/plan-billing.js", {})), planPriceId: async () => "price_pro" },
      "@/lib/issuer": { ensureIssuerFooter: async () => false },
      "@/lib/origin": { returnUrlFor: (_path, base, fallback) => `${base}${fallback}` },
      "@/lib/legal": legal,
    }, globals),
    claim: await loadModule("src/app/api/guilds/[id]/payouts/route.js", payoutsDeps(guildsLib), globals),
    acceptHandover: await loadModule("src/app/api/guilds/[id]/payouts/route.js", payoutsDeps(acceptGuild), globals),
  };
}

const params = { params: Promise.resolve({ id: "g1" }) };
const calls = (r) => ({
  website: () => r.websites.POST(post({ domain: "https://shop.example" })),
  connect: () => r.connect.POST(),
  pro: () => r.pro.POST(post({})),
  claim: () => r.claim.POST(post({ action: "claim" }), params),
  accept: () => r.acceptHandover.POST(post({ action: "accept" }), params),
});
const NEEDS = { website: ["terms", "seller_terms", "dpa"], connect: ["terms", "seller_terms", "dpa"], pro: ["terms", "seller_terms"], claim: ["terms", "seller_terms", "dpa"], accept: ["terms", "seller_terms", "dpa"] };

test("with the flag off no guarded route asks for acceptance or reads the table", async () => {
  const w = world();
  const r = await guardedRoutes(w, {});
  for (const [name, call] of Object.entries(calls(r))) {
    const response = await call();
    const data = await response.json();
    assert.notEqual(data.code, "legal_acceptance_required", name);
    assert.ok(response.status < 400, `${name} ${response.status}`);
  }
  assert.equal(w.state.reads, 0);
});

test("with the flag on every guarded route refuses with 409 until the current documents are accepted", async () => {
  for (const [name, needs] of Object.entries(NEEDS)) {
    const w = world();
    const r = await guardedRoutes(w, ON);
    const blocked = await calls(r)[name]();
    assert.equal(blocked.status, 409, name);
    const body = await blocked.json();
    assert.equal(body.error, true);
    assert.equal(body.code, "legal_acceptance_required");
    assert.deepEqual(body.documents.map((d) => d.id), needs, name);
    for (const doc of body.documents) {
      assert.equal(doc.version, VERSION);
      assert.match(doc.url, /^\/(terms|seller-terms|dpa)$/);
      assert.ok(doc.title.pl && doc.title.en);
    }
    assert.equal(w.state.websites.length + w.state.stripe.length + w.state.guildChanges.length, 0, name);

    accept(w.state, needs);
    const allowed = await calls(r)[name]();
    assert.ok(allowed.status < 400, `${name} ${allowed.status}`);
  }
});

test("an acceptance of an older version or of another app does not satisfy the gate", async () => {
  const w = world();
  const r = await guardedRoutes(w, ON);
  accept(w.state, ["terms", "seller_terms", "dpa"], "2020-01-01");
  w.state.acceptances.push({ userId: "user_a", app: "quickshop", document: "terms", version: VERSION });
  const response = await r.connect.POST();
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).documents.map((d) => d.id), ["terms", "seller_terms", "dpa"]);
});

test("bumping a document version requires acceptance again", async () => {
  const w = world();
  accept(w.state, ["terms", "seller_terms", "dpa"]);
  const bumped = {
    ...content,
    currentVersion: (id) => (id === "seller_terms" ? "2027-01-01" : content.currentVersion(id)),
  };
  const legal = await loadModule(
    "src/lib/legal.js",
    { "@/lib/prisma": { prisma: w.prisma }, "@/content/legal-v2": bumped, "@/lib/legal-flag": await legalFlag(ON) },
    { process: { env: ON } }
  );
  const gate = await legal.legalGate("user_a", ["terms", "seller_terms", "dpa"]);
  assert.equal(gate.status, 409);
  const body = await gate.json();
  assert.deepEqual(body.documents.map((d) => [d.id, d.version]), [["seller_terms", "2027-01-01"]]);
  w.state.acceptances.push({ userId: "user_a", app: "quickpay", document: "seller_terms", version: "2027-01-01" });
  assert.equal(await legal.legalGate("user_a", ["terms", "seller_terms", "dpa"]), null);
});

test("the gate fails closed when the acceptance table cannot be read", async () => {
  const w = world();
  w.prisma.legalAcceptance.findMany = async () => {
    throw new Error("db down");
  };
  const legal = await legalModule(w.prisma, ON);
  const response = await legal.legalGate("user_a", ["terms"]);
  assert.equal(response.status, 503);
});

async function acceptRoute(w, env = ON, { userId = "user_a", limitOk = true } = {}) {
  const limits = [];
  const route = await loadModule("src/app/api/legal/accept/route.js", {
    "@/lib/session": session(userId),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
    "@/lib/same-origin": await loadModule("src/lib/same-origin.js", {}, { URL, process: { env } }),
    "@/lib/rate-limit": {
      rateLimit: async (key, options) => {
        limits.push([key, options]);
        return { ok: limitOk };
      },
    },
    "@/content/legal-v2": content,
    "@/lib/legal": await legalModule(w.prisma, env),
  }, { URL, process: { env } });
  return { route, limits };
}

const allDocs = () => ["terms", "seller_terms", "dpa"].map((id) => ({ id, version: VERSION }));

test("the accept endpoint records the current versions once and only for the signed-in user", async () => {
  const w = world();
  const { route, limits } = await acceptRoute(w);
  const response = await route.POST(post({ documents: allDocs() }));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).accepted.map((a) => a.id), ["terms", "seller_terms", "dpa"]);
  assert.deepEqual(w.state.acceptances.map((a) => [a.userId, a.app, a.document, a.version]), [
    ["user_a", "quickpay", "terms", VERSION],
    ["user_a", "quickpay", "seller_terms", VERSION],
    ["user_a", "quickpay", "dpa", VERSION],
  ]);
  assert.equal((await route.POST(post({ documents: allDocs(), userId: "user_b" }))).status, 200);
  assert.equal(w.state.acceptances.length, 3);
  assert.ok(w.state.acceptances.every((a) => !("ip" in a) && !("userAgent" in a)));
  assert.deepEqual(JSON.parse(JSON.stringify(limits[0])), ["legal:accept:user:user_a", { limit: 20, windowMs: 3_600_000, failClosed: true }]);
});

test("the accept endpoint validates documents and versions", async () => {
  const w = world();
  const { route } = await acceptRoute(w);
  const cases = [
    [post("not json"), 400],
    [post({}), 400],
    [post({ documents: [] }), 400],
    [post({ documents: [{ id: "privacy", version: VERSION }] }), 400],
    [post({ documents: [{ id: "cookies", version: VERSION }] }), 400],
    [post({ documents: [{ id: "terms" }] }), 400],
    [post({ documents: [{ id: "terms", version: "x".repeat(33) }] }), 400],
    [post({ documents: [{ id: "terms", version: VERSION }, { id: "terms", version: VERSION }] }), 400],
    [post({ documents: [...allDocs(), { id: "terms", version: VERSION }] }), 400],
  ];
  for (const [request, status] of cases) assert.equal((await route.POST(request)).status, status);
  const stale = await route.POST(post({ documents: [{ id: "terms", version: "2020-01-01" }, { id: "dpa", version: VERSION }] }));
  assert.equal(stale.status, 409);
  const body = await stale.json();
  assert.equal(body.code, "legal_version_changed");
  assert.deepEqual(body.documents.map((d) => [d.id, d.version]), [["terms", VERSION]]);
  assert.equal(w.state.acceptances.length, 0);
});

test("the accept endpoint refuses cross-site requests, signed-out users, a closed limit and the flag off", async () => {
  const w = world();
  const { route } = await acceptRoute(w);
  assert.equal((await route.POST(post({ documents: allDocs() }, { origin: "https://evil.example" }))).status, 403);
  const noOrigin = new Request("https://quickpay.test/api", { method: "POST", body: JSON.stringify({ documents: allDocs() }), headers: { "sec-fetch-site": "cross-site" } });
  assert.equal((await route.POST(noOrigin)).status, 403);
  assert.equal((await (await acceptRoute(w, ON, { userId: null })).route.POST(post({ documents: allDocs() }))).status, 401);
  w.state.users.get("user_a").deletedAt = new Date();
  assert.equal((await route.POST(post({ documents: allDocs() }))).status, 401);
  w.state.users.get("user_a").deletedAt = null;
  assert.equal((await (await acceptRoute(w, ON, { limitOk: false })).route.POST(post({ documents: allDocs() }))).status, 429);
  assert.equal((await (await acceptRoute(w, {})).route.POST(post({ documents: allDocs() }))).status, 404);
  assert.equal(w.state.acceptances.length, 0);
});

test("reading, exporting and deleting the account never pass through the legal gate", async () => {
  for (const path of [
    "src/app/api/account/export/route.js",
    "src/app/api/account/deletion/route.js",
    "src/app/api/sales/export/route.js",
    "src/lib/account-deletion.js",
    "src/app/api/stripe/status/route.js",
    "src/app/api/stripe/dashboard/route.js",
    "src/app/api/subscription/portal/route.js",
  ]) {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /@\/lib\/legal|legalGate/, path);
  }

  const queries = [];
  const prisma = {
    user: { findUnique: async () => ({ id: "user_a", deletedAt: null }) },
    $queryRaw: async (strings) => {
      queries.push(strings.join("?"));
      return [{ data: { account: { id: "user_a" }, legalAcceptances: [] } }];
    },
  };
  const lib = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma } }, { process: { env: ON }, fetch: async () => new Response("{}") });
  const route = await loadModule("src/app/api/account/export/route.js", {
    "@/lib/session": session(),
    "@/lib/account-deletion": lib,
  }, { process: { env: ON } });
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).legalAcceptances, []);
  assert.ok(queries.some((sql) => sql.includes("account_data_export")));
});

test("preview access needs a listed Discord id unless running in development", async () => {
  const w = world();
  const legal = await legalModule(w.prisma, {});
  assert.equal(await legal.canPreviewLegal("user_a", {}), false);
  assert.equal(await legal.canPreviewLegal("user_a", { LEGAL_PREVIEW_USER_IDS: "999999999999999999" }), false);
  assert.equal(await legal.canPreviewLegal("user_a", { LEGAL_PREVIEW_USER_IDS: " 999999999999999999, 123456789012345678 " }), true);
  assert.equal(await legal.canPreviewLegal("user_b", { LEGAL_PREVIEW_USER_IDS: "123456789012345678" }), false);
  assert.equal(await legal.canPreviewLegal(null, { LEGAL_PREVIEW_USER_IDS: "123456789012345678" }), false);
  assert.equal(await legal.canPreviewLegal("user_a", { LEGAL_PREVIEW_USER_IDS: "user_a" }), false);
  assert.equal(await legal.canPreviewLegal(null, { NODE_ENV: "development" }), true);
  assert.equal(await legal.canPreviewLegal("user_a", { NODE_ENV: "production", LEGAL_PREVIEW_USER_IDS: "" }), false);
});

test("the flag reads LEGAL_V2_PUBLISHED and defaults to off", async () => {
  const flag = await legalFlag({});
  assert.equal(flag.legalPublished({}), false);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "false" }), false);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "0" }), false);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "true" }), true);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: " ON " }), true);
  assert.equal(flag.legalPath("seller_terms", true), "/seller-terms");
  assert.equal(flag.legalPath("seller_terms", false), "/legal/preview/seller-terms");
});

test("the quickpay dashboard banner shows only after a version bump of an accepted document and only with the flag on", async () => {
  const w = world();
  w.state.acceptances.push({ userId: "user_a", app: "quickpay", document: "terms", version: "2020-01-01" });
  w.state.acceptances.push({ userId: "user_a", app: "quickpay", document: "dpa", version: (await legalContent()).currentVersion("dpa") });
  const legal = await legalModule(w.prisma, ON);
  assert.deepEqual(JSON.parse(JSON.stringify((await legal.reacceptanceNeeded("user_a")).map((doc) => doc.id))), ["terms"]);
  assert.deepEqual(JSON.parse(JSON.stringify(await legal.reacceptanceNeeded("user_new"))), []);
  const off = await legalModule(w.prisma, {});
  assert.deepEqual(JSON.parse(JSON.stringify(await off.reacceptanceNeeded("user_a"))), []);
  w.prisma.legalAcceptance.findMany = async () => {
    throw new Error("db down");
  };
  assert.deepEqual(JSON.parse(JSON.stringify(await legal.reacceptanceNeeded("user_a"))), []);
  const layout = await readFile(new URL("../src/app/dash/layout.js", import.meta.url), "utf8");
  assert.match(layout, /await reacceptanceNeeded\(user\.id\)/);
  assert.match(layout, /<LegalReacceptBanner documents=\{legal\} \/>/);
});
