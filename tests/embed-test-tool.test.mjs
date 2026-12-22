import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { checkoutThemeModule, loadModule, workspaceFromSession, adminSessionDb } from "./helpers.mjs";

const ENV = { ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key", NEXTAUTH_URL: "https://quickpay.test" };
const WRITES = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany|\$executeRaw|\$queryRaw)$/;

function world() {
  const state = {
    users: [
      { id: "user_owner", deletedAt: null },
      { id: "user_other", deletedAt: null },
      { id: "user_gone", deletedAt: new Date() },
    ],
    websites: [
      { id: "web_1", ownerId: "user_owner", domain: "https://shop.example" },
      { id: "web_2", ownerId: "user_other", domain: "https://other.example" },
    ],
    buttons: [
      { id: "btn_1", websiteId: "web_1", name: 'VIP "gold" <rank>', price: 10, currency: "PLN" },
      { id: "btn_2", websiteId: "web_2", name: "Theirs", price: 5, currency: "EUR" },
    ],
    audit: [],
    calls: [],
    cookie: null,
    session: null,
    limits: new Map(),
  };
  const user = (id) => state.users.find((row) => row.id === id) ?? null;
  const website = (id) => state.websites.find((row) => row.id === id) ?? null;
  const handlers = {
    user: { findUnique: ({ where }) => user(where.id) },
    website: {
      findMany: ({ where }) =>
        state.websites
          .filter((row) => row.ownerId === where.ownerId && !user(row.ownerId)?.deletedAt)
          .map((row) => ({ ...row, buttons: state.buttons.filter((button) => button.websiteId === row.id) })),
    },
    checkoutButton: {
      findFirst: ({ where }) => {
        const row = state.buttons.find((button) => button.id === where.id && button.websiteId === where.websiteId);
        const site = row && website(row.websiteId);
        if (!site || site.ownerId !== where.website.ownerId || user(site.ownerId)?.deletedAt) return null;
        return { id: row.id, name: row.name, websiteId: row.websiteId };
      },
    },
    adminAuditLog: {
      create: ({ data }) => {
        state.audit.push(data);
        return data;
      },
    },
  };
  const prisma = new Proxy(
    {},
    {
      get: (_target, model) =>
        new Proxy(
          {},
          {
            get: (_inner, method) => async (args) => {
              state.calls.push(`${String(model)}.${String(method)}`);
              const handler = handlers[model]?.[method];
              if (!handler) throw new Error(`unexpected prisma call ${String(model)}.${String(method)}`);
              return handler(args);
            },
          }
        ),
    }
  );
  const rateLimit = async (key, { limit, failClosed }) => {
    assert.equal(failClosed, true, `${key} must fail closed`);
    const count = (state.limits.get(key) ?? 0) + 1;
    state.limits.set(key, count);
    return { ok: count <= limit, count, retryAfter: 60 };
  };
  const tooManyRequests = (retryAfter) => Response.json({ error: true, message: "Too many requests" }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
  return { state, prisma, rateLimit, tooManyRequests };
}

async function load(w) {
  const globals = { process: { env: ENV }, Buffer, URL, URLSearchParams, JSON, String, Number, Date };
  const adminAuth = await loadModule(
    "src/lib/admin-auth.js",
    {
      crypto: { default: crypto },
      "@/lib/prisma": { prisma: adminSessionDb() },
      "next/headers": { cookies: async () => ({ get: (name) => (name === "qp_admin" && w.state.cookie ? { value: w.state.cookie } : undefined) }) },
    },
    { ...globals, console }
  );
  const sandbox = await loadModule("src/lib/embed-sandbox.js", {}, globals);
  const limiter = { rateLimit: w.rateLimit, tooManyRequests: w.tooManyRequests };
  const session = { getSession: async () => w.state.session };
  const embedTest = await loadModule(
    "src/lib/embed-test.js",
    {
      "node:crypto": { randomUUID: crypto.randomUUID },
      "@/lib/admin-auth": adminAuth,
      "@/lib/embed-sandbox": sandbox,
      "@/lib/prisma": { prisma: w.prisma },
      "@/lib/rate-limit": limiter,
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
    },
    globals
  );
  const api = {
    ok: (data, init) => Response.json({ error: false, ...data }, init),
    fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
  };
  const sameOrigin = await loadModule("src/lib/same-origin.js", {}, globals);
  const start = await loadModule(
    "src/app/api/admin/embed-test/route.js",
    { "@/lib/admin-auth": adminAuth, "@/lib/api": api, "@/lib/embed-test": embedTest, "@/lib/rate-limit": limiter, "@/lib/same-origin": sameOrigin },
    globals
  );
  const page = await loadModule(
    "src/app/admin/embed-sandbox/route.js",
    { "@/lib/admin-auth": adminAuth, "@/lib/embed-sandbox": sandbox, "@/lib/embed-test": embedTest, "@/lib/rate-limit": limiter },
    globals
  );
  const preview = await loadModule(
    "src/app/embed-preview/route.js",
    { "@/lib/embed-sandbox": sandbox, "@/lib/embed-test": embedTest, "@/lib/rate-limit": limiter, "@/lib/session": session },
    globals
  );
  return { adminAuth, sandbox, embedTest, start, page, preview };
}

const post = (body, origin = "https://quickpay.test") => {
  const request = new Request("https://quickpay.test/api/admin/embed-test", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
  request.nextUrl = new URL(request.url);
  return request;
};

const get = (path) => {
  const request = new Request(`https://quickpay.test${path}`);
  request.nextUrl = new URL(request.url);
  return request;
};

async function signIn(w, mods, userId = "user_owner") {
  w.state.cookie = (await mods.adminAuth.sessionCookie()).value;
  w.state.session = userId ? { user: { id: userId } } : null;
}

function assertNoSideEffects(w) {
  const writes = w.state.calls.filter((call) => WRITES.test(call));
  assert.deepEqual([...new Set(writes)], writes.length ? ["adminAuditLog.create"] : []);
  for (const call of w.state.calls) assert.doesNotMatch(call, /^(order|sale|payLink|guildProduct|checkoutButton\.(?!findFirst)|user\.(?!findUnique)|website\.(?!findMany))/);
}

test("the checkout test needs both the admin password session and the admin's own quickpay account", async () => {
  const w = world();
  const mods = await load(w);

  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 404);
  w.state.session = { user: { id: "user_owner" } };
  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 404, "a signed in seller without the admin cookie");
  w.state.cookie = "123.forged";
  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 404);

  await signIn(w, mods, null);
  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 401, "admin cookie without an account");
  await signIn(w, mods, "user_gone");
  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 401, "a deleted account");
  await signIn(w, mods);
  assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }, "https://evil.example"))).status, 403);
  assert.equal(w.state.audit.length, 0);
});

test("the admin can only test websites and buttons of their own account, and each start is audited", async () => {
  const w = world();
  const mods = await load(w);
  await signIn(w, mods);

  for (const body of [{ websiteId: "web_2", buttonId: "btn_2" }, { websiteId: "web_1", buttonId: "btn_2" }, { websiteId: "web_1" }, { websiteId: "web_1", buttonId: "../btn_1" }, null]) {
    const res = await mods.start.POST(post(body));
    assert.equal(res.status, 404, JSON.stringify(body));
  }
  assert.equal(w.state.audit.length, 0);

  const res = await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(typeof data.token, "string");
  assert.equal(data.expiresInMs, 30 * 60_000);
  assert.equal(w.state.audit.length, 1);
  const [row] = w.state.audit;
  assert.match(row.id, /^aud_[0-9a-f]{32}$/);
  assert.deepEqual(
    { actorId: row.actorId, app: row.app, action: row.action, targetType: row.targetType, targetId: row.targetId, detail: { ...row.detail } },
    { actorId: "user_owner", app: "quickpay", action: "embed_test", targetType: "website", targetId: "web_1", detail: { buttonId: "btn_1", dryRun: true } }
  );

  const sites = await mods.embedTest.ownWebsites("user_owner");
  assert.deepEqual(sites.map((site) => [site.id, site.buttons.map((button) => button.id)]), [["web_1", ["btn_1"]]]);
  assertNoSideEffects(w);
});

test("starting a test is rate limited per admin before anything is looked up or audited", async () => {
  const w = world();
  const mods = await load(w);
  await signIn(w, mods);
  for (let i = 0; i < 10; i++) assert.equal((await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).status, 200);
  const limited = await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "60");
  assert.equal(w.state.audit.length, 10);
  assert.deepEqual([...w.state.limits.keys()], ["embed-test:user_owner"]);
});

test("the sandbox page needs a fresh token issued to the same admin and renders the real embed for it", async () => {
  const w = world();
  const mods = await load(w);
  await signIn(w, mods);
  const { token } = await (await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).json();
  const calls = w.state.calls.length;

  const bad = [
    `/admin/embed-sandbox`,
    `/admin/embed-sandbox?t=${token}x`,
    `/admin/embed-sandbox?t=${mods.adminAuth.signAdminToken({ uid: "user_other", w: "web_1", b: "btn_1" }, 60_000)}`,
    `/admin/embed-sandbox?t=${mods.adminAuth.signAdminToken({ uid: "user_owner", w: "web_1", b: "btn_1" }, -1)}`,
    `/admin/embed-sandbox?t=${mods.adminAuth.signAdminToken({ uid: "user_owner", w: "web_2", b: "btn_2" }, 60_000)}`,
    `/admin/embed-sandbox?t=${(await mods.adminAuth.sessionCookie()).value}`,
  ];
  for (const path of bad) assert.equal((await mods.page.GET(get(path))).status, 404, path);

  const query = new URLSearchParams({ t: token, bg: "dark", variant: "outline", shape: "pill", state: "unavailable", label: '"><script>alert(1)</script>', open: "1" });
  const res = await mods.page.GET(get(`/admin/embed-sandbox?${query}`));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "private, no-store");
  assert.match(res.headers.get("Content-Type"), /text\/html/);
  const html = await res.text();
  assert.match(html, /<html lang="en" data-bg="dark">/);
  assert.match(html, /<quickpay-checkout-button website-id="web_1" checkout-button-id="btn_1" label="&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;">/);
  assert.match(html, /<h1>VIP &quot;gold&quot; &lt;rank&gt;<\/h1>/);
  assert.match(html, /<script src="\/quickpay\.v1\.js" data-quickpay-sandbox="\{&quot;variant&quot;:&quot;outline&quot;,&quot;shape&quot;:&quot;pill&quot;,&quot;state&quot;:&quot;unavailable&quot;,&quot;open&quot;:true\}"><\/script>/);
  assert.doesNotMatch(html, /<script>alert/);

  w.state.cookie = null;
  assert.equal((await mods.page.GET(get(`/admin/embed-sandbox?t=${token}`))).status, 404, "the token alone is not enough");
  await signIn(w, mods, "user_other");
  assert.equal((await mods.page.GET(get(`/admin/embed-sandbox?t=${token}`))).status, 404, "another admin account cannot reuse it");

  assert.equal(w.state.calls.slice(calls).filter((call) => WRITES.test(call)).length, 0, "loading the sandbox writes nothing");
  assertNoSideEffects(w);
});

test("sandbox page loads are rate limited too", async () => {
  const w = world();
  const mods = await load(w);
  await signIn(w, mods);
  const { token } = await (await mods.start.POST(post({ websiteId: "web_1", buttonId: "btn_1" }))).json();
  for (let i = 0; i < 120; i++) assert.equal((await mods.page.GET(get(`/admin/embed-sandbox?t=${token}`))).status, 200);
  assert.equal((await mods.page.GET(get(`/admin/embed-sandbox?t=${token}`))).status, 429);
});

test("the dashboard preview shows only the signed in seller's own buttons and ignores admin options", async () => {
  const w = world();
  const mods = await load(w);
  assert.equal((await mods.preview.GET(get("/embed-preview?website=web_1&button=btn_1"))).status, 404);
  w.state.session = { user: { id: "user_other" } };
  assert.equal((await mods.preview.GET(get("/embed-preview?website=web_1&button=btn_1"))).status, 404);
  w.state.session = { user: { id: "user_owner" } };
  const res = await mods.preview.GET(get("/embed-preview?website=web_1&button=btn_1&bg=dark&variant=soft&state=unavailable&label=x&open=1"));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /data-bg="dark"/);
  assert.match(html, /data-quickpay-sandbox="\{\}"/);
  assert.doesNotMatch(html, /label=/);
  assertNoSideEffects(w);
});

test("sandbox options fall back to safe defaults", async () => {
  const sandbox = await loadModule("src/lib/embed-sandbox.js", {}, { URLSearchParams, JSON, String });
  const parse = (query, options) => ({ ...sandbox.sandboxOptions(new URLSearchParams(query), options) });
  assert.deepEqual(parse("bg=pink&variant=neon&shape=&state=broken&label=%20%20hi%0athere%20"), { bg: "light", variant: "site", shape: "site", state: "live", label: "hi there", open: false });
  assert.equal(parse(`label=${"x".repeat(200)}`).label.length, sandbox.SANDBOX_LABEL_MAX);
  assert.deepEqual(parse("bg=dark&variant=soft&label=x", { full: false }), { bg: "dark", variant: "site", shape: "site", state: "live", label: "", open: false });
  const round = parse(sandbox.sandboxQuery({ bg: "dark", variant: "outline", shape: "square", state: "loading", label: "Get VIP", open: true }).toString());
  assert.deepEqual(round, { bg: "dark", variant: "outline", shape: "square", state: "loading", label: "Get VIP", open: true });
  assert.equal(sandbox.sandboxQuery({ bg: "light", variant: "site", shape: "site", state: "live", label: "", open: false }).toString(), "");
});

async function checkoutSession(body) {
  const created = [];
  const route = await loadModule(
    "src/app/api/checkout-session/route.js",
    {
      "@/lib/guilds": { chargesEnabled: async () => true },
      "@/lib/prisma": {
        prisma: {
          checkoutButton: {
            findFirst: async () => ({
              id: "btn_1",
              name: "VIP",
              price: 10,
              currency: "PLN",
              redirectUrl: null,
              website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: null, checkoutTheme: null, locale: "pl", owner: { stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
            }),
          },
        },
      },
      "@/lib/stripe": {
        getStripe: () => ({ checkout: { sessions: { create: async (params) => (created.push(params), { client_secret: "cs_1" }) } } }),
        isStripeConfigured: () => true,
        platformApplicationId: () => "ca_1",
      },
      "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
      "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.9", networkKey: (value) => value, tooManyRequests: () => new Response(null, { status: 429 }) },
      "@/lib/origin": { normaliseOrigin: (value) => value },
      "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
      "@/lib/buyer-legal": { buyerLegalLinks: (_env, locale) => ({ terms: `https://quickpay.test/terms?lang=${locale}`, privacy: `https://quickpay.test/privacy?lang=${locale}` }) },
      "@/lib/checkout-theme": await checkoutThemeModule(),
      "@/lib/locales": { stripeLocale: () => "pl" },
    },
    { process: { env: { STRIPE_PUBLISHABLE_KEY: "pk_1" } }, URL, Math }
  );
  const res = await route.POST(new Request("https://quickpay.test/api/checkout-session", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), created };
}

test("a dry run checkout runs every check but never creates a Stripe session", async () => {
  const dry = await checkoutSession({ website_id: "web_1", button_id: "btn_1", dry_run: true });
  assert.equal(dry.status, 200);
  assert.equal(dry.created.length, 0);
  assert.deepEqual(dry.body, { error: false, dry_run: true, legal: { terms: "https://quickpay.test/terms?lang=pl", privacy: "https://quickpay.test/privacy?lang=pl" } });

  for (const value of ["true", 1, {}]) {
    const real = await checkoutSession({ website_id: "web_1", button_id: "btn_1", dry_run: value });
    assert.equal(real.created.length, 1, JSON.stringify(value));
    assert.equal(real.body.client_secret, "cs_1");
  }
});
