import assert from "node:assert/strict";
import { test } from "node:test";
import { runEmbed } from "./fake-dom.mjs";
import { loadModule, ownerWorkspace, workspaceFromSession, adminAuthStubs } from "./helpers.mjs";

const roles = await loadModule("src/lib/roles.js", {});
const origin = await loadModule("src/lib/origin.js", {});

test("roles with staff powers through channel overwrites cannot be sold", () => {
  const base = { id: "22", position: 1, managed: false, permissions: "0" };
  assert.match(roles.roleProblem({ ...base, channelPermissions: String(1n << 13n) }, { guildId: "1", botPosition: 5 }), /in some channels/);
  assert.match(roles.roleProblem({ ...base, channelPermissions: "invalid" }, { guildId: "1", botPosition: 5 }), /in some channels/);
  assert.equal(roles.roleProblem({ ...base, channelPermissions: String(1n << 10n) }, { guildId: "1", botPosition: 5 }), null);
  assert.equal(roles.roleProblem(base, { guildId: "1", botPosition: 5 }), null);
});

test("role sync keeps the channel overwrite bits and rejects garbage", () => {
  const [kept] = roles.normaliseRoles([{ id: "123456", name: "VIP", position: 2, permissions: "0", channel_permissions: "8192" }]);
  assert.equal(kept.channelPermissions, "8192");
  const [bad] = roles.normaliseRoles([{ id: "123456", name: "VIP", position: 2, permissions: "0", channel_permissions: "-1" }]);
  assert.equal(bad.channelPermissions, "invalid");
  const [old] = roles.normaliseRoles([{ id: "123456", name: "VIP", position: 2, permissions: "0" }]);
  assert.equal("channelPermissions" in old, false);
});

test("newer Discord moderation permissions are treated as staff", () => {
  for (const bit of [8n, 19n, 48n, 51n, 52n]) {
    assert.ok(roles.dangerousPermissionNames(String(1n << bit)).length > 0, `bit ${bit}`);
  }
});

test("sign-in only returns to paths on this site", () => {
  assert.equal(origin.safeCallbackPath("/dash/guilds/1"), "/dash/guilds/1");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/\u0000x", null, undefined, ""]) {
    assert.equal(origin.safeCallbackPath(bad), "/dash", String(bad));
  }
});

test("seller webhooks refuse private, mapped and unresolvable addresses", async () => {
  const hook = await loadModule("src/lib/deliver-webhook.js", {
    crypto: await import("node:crypto"),
    "node:dns/promises": { lookup: async () => [] },
    "node:dns": { default: {} },
    "node:http": { default: {} },
    "node:https": { default: {} },
    "node:net": await import("node:net"),
  }, { process, URL, Buffer, setTimeout, clearTimeout });
  for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "100.64.0.1", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "fd00::1", "0.0.0.0"]) {
    assert.equal(hook.isPrivateAddress(address), true, address);
  }
  assert.equal(hook.isPrivateAddress("1.1.1.1"), false);
  assert.equal(hook.isPrivateAddress("::ffff:1.1.1.1"), false);
  assert.equal(hook.isPrivateAddress("2606:4700:4700::1111"), false);
  assert.equal(await hook.resolvesPrivately("hooks.example", async () => [{ address: "1.1.1.1" }, { address: "10.0.0.1" }]), true);
  assert.equal(await hook.resolvesPrivately("hooks.example", async () => [{ address: "93.184.216.34" }]), false);
  assert.equal(await hook.resolvesPrivately("hooks.example", async () => { throw new Error("NXDOMAIN"); }), true);
  assert.equal(await hook.resolvesPrivately("[::1]"), true);
  // A lookup failure is told apart from a private address, so the delivery is retried rather than failed for good.
  assert.equal(await hook.classifyHost("hooks.example", async () => { throw new Error("EAI_AGAIN"); }), "unresolved");
  assert.equal(await hook.classifyHost("hooks.example", async () => []), "unresolved");
  assert.equal(await hook.classifyHost("hooks.example", async () => [{ address: "10.0.0.1" }]), "private");
  assert.equal(await hook.classifyHost("hooks.example", async () => [{ address: "93.184.216.34" }]), "public");
  assert.equal(await hook.classifyHost("[::1]"), "private");

  const pinned = (records, all = false) => new Promise((resolve) => {
    hook.publicOnlyLookup("hooks.example", { all }, (error, address, family) => resolve({ error, address, family }),
      (_host, _opts, cb) => cb(null, records));
  });
  assert.equal((await pinned([{ address: "10.0.0.5", family: 4 }])).error?.code, "EBLOCKEDHOST");
  assert.equal((await pinned([{ address: "93.184.216.34", family: 4 }, { address: "::ffff:127.0.0.1", family: 6 }])).error?.code, "EBLOCKEDHOST");
  const okSingle = await pinned([{ address: "93.184.216.34", family: 4 }]);
  assert.equal(okSingle.error, null);
  assert.equal(okSingle.address, "93.184.216.34");
  const okAll = await pinned([{ address: "93.184.216.34", family: 4 }], true);
  assert.equal(okAll.address[0].address, "93.184.216.34");
});

test("rate limiter can fail closed for sensitive callers", async () => {
  const errors = [];
  const limiter = await loadModule("src/lib/rate-limit.js", {
    "node:crypto": await import("node:crypto"),
    "@/lib/housekeeping": await import("../src/lib/housekeeping.js"),
    "@/lib/prisma": { prisma: { $queryRaw: async () => { throw new Error("db down"); } } },
  }, { console: { ...console, error: (...args) => errors.push(args) } });
  assert.equal((await limiter.rateLimit("k")).ok, true);
  assert.equal((await limiter.rateLimit("k", { failClosed: true })).ok, false);
  assert.equal(errors.length, 2);
});

async function proxyModule() {
  const NextResponse = {
    next: () => ({ kind: "next" }),
    json: (body, init) => ({ kind: "json", status: init?.status, body }),
    redirect: (url) => ({ kind: "redirect", url: String(url) }),
  };
  return loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL });
}

function proxyRequest(path, { method = "POST", origin, cookie = true, host = "quickpay.example" } = {}) {
  const headers = new Map([["host", host]]);
  if (origin) headers.set("origin", origin);
  const url = new URL(`https://${host}${path}`);
  return {
    method,
    url: url.toString(),
    nextUrl: url,
    headers: { get: (name) => headers.get(name) ?? null },
    cookies: { has: (name) => cookie && name === "__Secure-next-auth.session-token" },
  };
}

test("cookie-authenticated API writes from another site are blocked", async () => {
  const { proxy } = await proxyModule();
  assert.equal(proxy(proxyRequest("/api/guilds/1/payouts", { origin: "https://evil.kotelek.dev" })).status, 403);
  assert.equal(proxy(proxyRequest("/api/sales/s/refund", { origin: "null" })).status, 403);
  assert.equal(proxy(proxyRequest("/api/guilds/1/payouts", { origin: "https://quickpay.example" })).kind, "next");
  assert.equal(proxy(proxyRequest("/api/guilds/1", { method: "GET", origin: "https://evil.example" })).kind, "next");
  assert.equal(proxy(proxyRequest("/api/webhooks/stripe", { origin: "https://evil.example" })).kind, "next");
  assert.equal(proxy(proxyRequest("/api/checkout-session", { origin: "https://shop.example" })).kind, "next");
  assert.equal(proxy(proxyRequest("/api/guilds/1", { origin: "https://evil.example", cookie: false })).kind, "next");
  assert.equal(proxy(proxyRequest("/dash", { method: "GET", cookie: false })).kind, "redirect");
});

test("public checkout rejects non-string ids before touching the database", async () => {
  let queried = false;
  const { POST } = await loadModule("src/app/api/checkout-session/route.js", await checkoutSessionDeps(() => { queried = true; }));
  for (const body of [{ website_id: { not: "" }, button_id: "btn_1" }, { website_id: "web_1", button_id: { in: [] } }, { website_id: "web_1", button_id: "btn_1", return_url: { a: 1 } }]) {
    const response = await POST(new Request("https://quickpay.example/api/checkout-session", { method: "POST", body: JSON.stringify(body) }));
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  assert.equal(queried, false);
});

async function checkoutSessionDeps(onQuery, { appId = "ca_platform", onStripe = () => {} } = {}) {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../src/app/api/checkout-session/route.js", import.meta.url), "utf8"));
  const specifiers = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  const deps = {};
  const prisma = new Proxy({}, { get: () => new Proxy({}, { get: () => async () => { onQuery(); return null; } }) });
  for (const specifier of specifiers) {
    deps[specifier] = new Proxy({}, {
      get: (_t, name) => {
        if (name === "prisma") return prisma;
        if (name === "rateLimit") return async () => ({ ok: true });
        if (name === "clientIp") return () => "1.1.1.1";
        if (name === "isStripeConfigured") return () => true;
        if (name === "platformApplicationId") return () => appId;
        if (name === "getStripe") return () => { onStripe(); return new Proxy({}, { get: () => { throw new Error("Stripe must not be called"); } }); };
        return () => undefined;
      },
      ownKeys: () => [],
    });
  }
  const exportsFor = async (specifier) => {
    const names = new Set();
    for (const m of source.matchAll(new RegExp(`import \\{([^}]+)\\} from "${specifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}"`, "g"))) {
      for (const n of m[1].split(",")) names.add(n.trim().split(" as ")[0].trim());
    }
    return Object.fromEntries([...names].map((n) => [n, deps[specifier][n]]));
  };
  return Object.fromEntries(await Promise.all(specifiers.map(async (s) => [s, await exportsFor(s)])));
}

test("public checkout refuses to create Stripe sessions while the Connect application id is unset", async () => {
  let queried = false;
  let stripeUsed = false;
  const { POST } = await loadModule("src/app/api/checkout-session/route.js", await checkoutSessionDeps(() => { queried = true; }, { appId: null, onStripe: () => { stripeUsed = true; } }));
  const response = await POST(new Request("https://quickpay.example/api/checkout-session", { method: "POST", body: JSON.stringify({ website_id: "web_1", button_id: "btn_1" }) }));
  assert.equal(response.status, 503);
  assert.equal(queried, false);
  assert.equal(stripeUsed, false);
});

test("bot callbacks reject non-string ids", async () => {
  let queried = false;
  const prisma = new Proxy({}, { get: () => new Proxy({}, { get: () => async () => { queried = true; return null; } }) });
  for (const path of ["src/app/api/bot/revocations/complete/route.js", "src/app/api/bot/deliveries/complete/route.js", "src/app/api/bot/deliveries/failed/route.js"]) {
    const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL(`../${path}`, import.meta.url), "utf8"));
    const deps = {};
    for (const m of source.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)) {
      deps[m[2]] = Object.fromEntries(m[1].split(",").map((n) => n.trim().split(" as ")[0].trim()).filter(Boolean).map((n) => [n,
        n === "prisma" ? prisma : n === "checkBotSecret" ? () => true : () => undefined]));
    }
    const { POST } = await loadModule(path, deps);
    const response = await POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: { not: "" }, reason: "x" }) }));
    assert.equal(response.status, 400, path);
  }
  assert.equal(queried, false);
});

test("moving payouts only closes the old owner's checkouts Stripe really expired, never paid ones", async () => {
  const links = [
    { id: "pl_paid", sessionId: "cs_paid", status: "PENDING", discountCodeId: "d1" },
    { id: "pl_open", sessionId: "cs_open", status: "PENDING", discountCodeId: "d1" },
    { id: "pl_flaky", sessionId: "cs_flaky", status: "PENDING", discountCodeId: "d1" },
  ];
  const marked = [];
  const prisma = {
    payLink: {
      findMany: async () => links,
      findFirst: async ({ where }) => links.find((l) => l.id === where.id && where.status.in.includes(l.status)) ?? null,
      updateMany: async ({ where, data }) => {
        const link = links.find((l) => l.id === where.id);
        if (!link) return { count: 0 };
        if ("status" in data) marked.push(link.id);
        Object.assign(link, data);
        return { count: 1 };
      },
    },
    user: { findUnique: async () => ({ stripeAccountId: "acct_old" }) },
    sale: { findMany: async () => [{ payLinkId: "pl_paid" }] },
    discountCode: { updateMany: async () => ({ count: 1 }) },
  };
  const calls = [];
  const stripe = {
    checkout: {
      sessions: {
        expire: async (id, params, options) => {
          calls.push([id, options.stripeAccount]);
          if (id === "cs_flaky") throw new Error("network");
          return { status: "expired" };
        },
        retrieve: async () => ({ status: "open" }),
      },
    },
  };
  const { expireSellerCheckouts } = await loadModule("src/lib/pay-link.js", {
    "node:crypto": { randomBytes: () => Buffer.alloc(12) },
    "@/lib/prisma": { prisma },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => stripe, isStripeConfigured: () => true },
    "@/lib/product-codes": { releaseCode: async () => {} },
  }, { Buffer });
  const expired = await expireSellerCheckouts({ guildId: "g", sellerId: "old" });
  assert.equal(expired, 1);
  assert.deepEqual(marked, ["pl_open"]);
  assert.ok(calls.every(([, account]) => account === "acct_old"));
  assert.ok(!calls.some(([id]) => id === "cs_paid"));
});

test("a refund that lands before delivery never strips a role the buyer already had", async () => {
  for (const [alreadyHeld, expected] of [[true, false], [false, true]]) {
    const writes = [];
    const sale = {
      id: "sale_1", delivered: false, deliveredAt: null, guildId: "g", discordUserId: "u", grantRoleId: "r",
      roleDurationDays: 30, roleExpiresAt: null, roleRemovedAt: null, roleGranted: true,
      refundedAt: new Date(), deliveryCode: null, deliveryError: null,
    };
    const prisma = {
      sale: {
        findUnique: async () => ({ ...sale }),
        findFirst: async () => null,
        updateMany: async ({ data }) => { writes.push(data); return { count: 1 }; },
      },
    };
    const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../src/app/api/bot/deliveries/complete/route.js", import.meta.url), "utf8"));
    const deps = {};
    for (const m of source.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)) {
      deps[m[2]] = Object.fromEntries(m[1].split(",").map((n) => n.trim().split(" as ")[0].trim()).filter(Boolean).map((n) => [n,
        n === "prisma" ? prisma
          : n === "checkBotSecret" ? () => true
          : n === "isHeld" ? () => false
          : n === "activeRoleSaleWhere" ? () => ({})
          : async () => null]));
    }
    const lib = await loadModule("src/lib/deliveries.js", {
      "@/lib/prisma": { prisma },
      "@/lib/product-codes": { OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" },
    });
    deps["@/lib/deliveries"].roleGrantedFor = lib.roleGrantedFor;
    const { POST } = await loadModule("src/app/api/bot/deliveries/complete/route.js", deps);
    const response = await POST(new Request("https://quickpay.example", { method: "POST", body: JSON.stringify({ sale_id: "sale_1", role_already_held: alreadyHeld }) }));
    assert.equal(response.status, 200);
    assert.equal(writes.at(-1).roleGranted, expected, `alreadyHeld=${alreadyHeld}`);
  }
});

async function embedApiOrigin(currentScript, HTMLScriptElement) {
  const fetched = [];
  const embed = await runEmbed({
    fetch: async (url) => {
      fetched.push(url);
      throw new Error("offline");
    },
    before: ({ document }) => {
      document.currentScript = currentScript;
    },
    scriptClass: HTMLScriptElement,
  });
  assert.equal(embed.requests.length, 1);
  return new URL(fetched[0]).origin;
}

test("page markup that clobbers document.currentScript cannot redirect the embed's API calls", async () => {
  class HTMLScriptElement {
    constructor(src) { this.src = src; }
  }
  assert.equal(await embedApiOrigin({ src: "https://attacker.example/x", name: "currentScript" }, HTMLScriptElement), "https://quickpay.kotelek.dev");
  assert.equal(await embedApiOrigin(new HTMLScriptElement("https://attacker.example/quickpay.v1.js"), HTMLScriptElement), "https://quickpay.kotelek.dev");
  assert.equal(await embedApiOrigin(null, HTMLScriptElement), "https://quickpay.kotelek.dev");
  assert.equal(await embedApiOrigin(new HTMLScriptElement("https://quickpay.kotelek.dev/quickpay.v1.js"), HTMLScriptElement), "https://quickpay.kotelek.dev");
  assert.equal(await embedApiOrigin(new HTMLScriptElement("http://localhost:3000/quickpay.v1.js"), HTMLScriptElement), "http://localhost:3000");
});

test("product roles are refused until the server's roles have been synced", async () => {
  const input = await loadModule("src/lib/product-input.js", {
    "@/lib/currencies": { MIN_CHARGE_MINOR: 200, ZERO_DECIMAL: new Set(), fromMinorUnits: (a) => a / 100, isCurrency: () => true, toMinorUnits: (a) => Math.round(a * 100) },
    "@/lib/roles": { roleProblem: roles.roleProblem },
  });
  const body = { name: "VIP", price: 10, currency: "PLN", grantRoleId: "900000000000000777" };
  for (const guild of [{ id: "1", roles: null }, { id: "1" }, { id: "1", roles: "x" }]) {
    assert.equal(input.parseProductInput(body, guild).error, input.ROLES_NOT_SYNCED);
  }
  const staff = { id: "900000000000000777", position: 2, managed: false, permissions: "8" };
  assert.match(input.parseProductInput(body, { id: "1", roles: [staff], botRolePosition: 10 }).error, /staff permissions/);
  const plain = { ...staff, permissions: "0" };
  assert.equal(input.parseProductInput(body, { id: "1", roles: [plain], botRolePosition: 10 }).data.grantRoleId, "900000000000000777");
  assert.equal(input.parseProductInput({ ...body, grantRoleId: "", deliveryMessage: "hi" }, { id: "1", roles: null }).data.grantRoleId, null);
});

test("client addresses come from the platform's headers, not a caller-chosen first X-Forwarded-For hop", async () => {
  const limiter = await loadModule("src/lib/rate-limit.js", {
    "node:crypto": await import("node:crypto"),
    "@/lib/housekeeping": await import("../src/lib/housekeeping.js"),
    "@/lib/prisma": { prisma: {} },
  });
  const request = (headers) => new Request("https://quickpay.example", { headers });
  assert.equal(limiter.clientIp(request({ "x-vercel-forwarded-for": "203.0.113.5", "x-real-ip": "198.51.100.1", "x-forwarded-for": "1.2.3.4, 203.0.113.5" })), "203.0.113.5");
  assert.equal(limiter.clientIp(request({ "x-real-ip": "198.51.100.1", "x-forwarded-for": "1.2.3.4, 198.51.100.1" })), "198.51.100.1");
  assert.equal(limiter.clientIp(request({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.9" })), "203.0.113.9");
  for (const spoofed of ["10.0.0.1", "10.0.0.2", "10.0.0.3"]) {
    assert.equal(limiter.clientIp(request({ "x-vercel-forwarded-for": "203.0.113.5", "x-forwarded-for": `${spoofed}, 203.0.113.5` })), "203.0.113.5");
  }
  assert.equal(limiter.clientIp(request({})), "unknown");
  assert.equal(limiter.clientIp(request({ "x-real-ip": "a".repeat(500) })), "unknown");
  assert.equal(limiter.clientIp(request({ "x-vercel-forwarded-for": "all", "x-real-ip": "198.51.100.7" })), "198.51.100.7");
  for (const forged of ["all", "failed", "slow:1.2.3.4", "999.1.1.1", "1.2.3", "::gggg", "admin-login:all"]) {
    assert.equal(limiter.clientKey(forged), "unknown", forged);
  }
  const long = limiter.limitKey(`session:${"b".repeat(400)}`);
  assert.ok(long.length <= 128);
  assert.match(long, /^session:sha256:[0-9a-f]{64}$/);
  assert.notEqual(limiter.limitKey(`session:${"b".repeat(400)}`), limiter.limitKey(`session:${"b".repeat(399)}c`));
  assert.equal(limiter.limitKey("admin-login:1.2.3.4"), "admin-login:1.2.3.4");
});

test("admin login and public checkout key their limits on the verified client address", async () => {
  const keys = [];
  const limiter = { rateLimit: async (key) => { keys.push(key); return { ok: false, retryAfter: 5 }; }, tooManyRequests: (s) => new Response(null, { status: 429, headers: { "Retry-After": String(s) } }) };
  const real = await loadModule("src/lib/rate-limit.js", { "node:crypto": await import("node:crypto"), "@/lib/housekeeping": await import("../src/lib/housekeeping.js"), "@/lib/prisma": { prisma: {} } });
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: () => false, isAdminConfigured: () => true, sessionCookie: () => ({}) },
    "@/lib/rate-limit": { ...limiter, clientIp: real.clientIp, networkKey: real.networkKey, currentCount: async () => 0 },
  });
  const response = await POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": "203.0.113.5", "x-forwarded-for": "6.6.6.6, 203.0.113.5" }, body: "{}" }));
  assert.equal(response.status, 429);
  assert.deepEqual(keys, ["admin-login:203.0.113.5"]);
  await POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": "2001:db8:5:6::abcd" }, body: "{}" }));
  assert.deepEqual(keys, ["admin-login:203.0.113.5", "admin-login:2001:db8:5::/48"]);
});

test("the guild webhook test is throttled per user and per server before calling Discord", async () => {
  const fetched = [];
  const limits = [];
  let allow = true;
  const { POST } = await loadModule("src/app/api/guilds/[id]/test/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: { guild: { findUnique: async () => ({ webhookUrl: "https://discord.com/api/webhooks/1/bad" }) } } },
    "@/lib/api": { ok: (data) => Response.json(data), fail: (message, status = 400) => Response.json({ message }, { status }) },
    "@/lib/guilds": { assertGuildManager: async () => true },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async (key, options) => { limits.push([key, options]); return { ok: allow }; } },
  }, { AbortSignal, fetch: async (url, init) => { fetched.push([url, init]); return new Response("{}", { status: 401 }); } });
  const call = () => POST(new Request("https://quickpay.example", { method: "POST" }), { params: Promise.resolve({ id: "g1" }) });
  assert.equal((await call()).status, 502);
  assert.deepEqual(limits.map(([key]) => key), ["webhook-test:user:user_1", "webhook-test:guild:g1"]);
  assert.ok(limits.every(([, options]) => options.failClosed === true));
  assert.ok(fetched[0][1].signal instanceof AbortSignal);
  allow = false;
  assert.equal((await call()).status, 429);
  assert.equal(fetched.length, 1);
});

test("CSV export neutralises formulas after any separator a spreadsheet may split on", async () => {
  const sales = [{
    createdAt: new Date("2026-01-01T00:00:00Z"), source: "GUILD", itemName: "Role;=1+1;", amount: 10, currency: "PLN",
    customerEmail: "a@b.c", refundedAt: null, discordUserId: "1", delivered: true, guild: { name: "Srv;=HYPERLINK(\"x\")" },
    disputeId: "dp_1", disputeOutcome: null,
  }, {
    createdAt: new Date("2026-01-01T00:00:00Z"), source: "WEBSITE", itemName: "@SUM(A1)", amount: 10, currency: "PLN",
    customerEmail: "-cmd|calc", refundedAt: null, website: { domain: "x\t=1" }, disputeId: null, disputeOutcome: null,
  }];
  const { GET } = await loadModule("src/app/api/sales/export/route.js", {
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/prisma": { prisma: { sale: { findMany: async () => sales } } },
    "@/lib/sales-csv": await loadModule("src/lib/sales-csv.js", { "@/components/dash/sales/status": { deliveryStatus: () => "delivered" } }),
  });
  const csv = await (await GET()).text();
  const [, first, second] = csv.split("\n");
  assert.match(first, /"Role;'=1\+1;"/);
  assert.match(first, /"Srv;'=HYPERLINK\(""x""\)"/);
  assert.match(first, /,"open","",""$/);
  assert.match(second, /,"'@SUM\(A1\)",/);
  assert.match(second, /"'-cmd\|calc"/);
  assert.match(second, /"x\t'=1"/);
  for (const line of [first, second]) {
    assert.doesNotMatch(line.replace(/"(?:[^"]|"")*"/g, ""), /;/);
    assert.doesNotMatch(line, /(^|[;,\t|])\s*[=+\-@](?!\d)/);
  }
});

test("CSV export neutralises a formula hidden behind quotes and quotes every cell", async () => {
  const sales = [{
    createdAt: new Date("2026-01-01T00:00:00Z"), source: "GUILD", itemName: 'Role;"=1+1;', amount: 10, currency: "PLN",
    customerEmail: null, refundedAt: null, discordUserId: "1", delivered: true, guild: { name: 'A;" \'=HYPERLINK(CHAR(104))' },
    disputeId: null, disputeOutcome: null,
  }, {
    createdAt: new Date("2026-01-01T00:00:00Z"), source: "GUILD", itemName: '""+cmd', amount: 10, currency: "PLN",
    customerEmail: " \t-2+3", refundedAt: null, discordUserId: "1", delivered: true, guild: { name: "plain" },
    disputeId: null, disputeOutcome: null,
  }];
  const { GET } = await loadModule("src/app/api/sales/export/route.js", {
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/prisma": { prisma: { sale: { findMany: async () => sales } } },
    "@/lib/sales-csv": await loadModule("src/lib/sales-csv.js", { "@/components/dash/sales/status": { deliveryStatus: () => "delivered" } }),
  });
  const csv = await (await GET()).text();
  const [, ...lines] = csv.split("\n");
  for (const line of lines) {
    const cells = line.match(/"(?:[^"]|"")*"/g);
    assert.equal(cells.join(","), line);
    for (const field of line.split(/[;,|\t]/)) {
      const lenient = field.replace(/^[\s"']*/, "");
      const raw = field.replace(/^[\s"]*/, "");
      if (/^[=+\-@]/.test(lenient)) assert.match(raw, /^'/, field);
    }
  }
  assert.match(lines[0], /"Role;""'=1\+1;"/);
  assert.match(lines[1], /"""""'\+cmd"/);
  assert.match(lines[1], /" \t'-2\+3"/);
});

async function authWith({ accounts = [], users = [] }) {
  const prisma = {
    account: {
      findUnique: async ({ where }) => accounts.find((a) => a.provider === where.provider_providerAccountId.provider
        && a.providerAccountId === where.provider_providerAccountId.providerAccountId) ?? null,
    },
    user: {
      findUnique: async ({ where }) => {
        const user = users.find((u) => u.id === where.id);
        return user ? { id: user.id, accounts: accounts.filter((a) => a.userId === user.id).slice(0, 1), credentials: [], sessions: [] } : null;
      },
    },
    $queryRaw: async (_strings, email) => users.filter((u) => u.email.trim().toLowerCase() === email).slice(0, 2).map((u) => ({ id: u.id })),
  };
  const { authOptions } = await loadModule("src/lib/auth.js", {
    "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
    "@next-auth/prisma-adapter": { PrismaAdapter: () => ({}) },
    "@/lib/prisma": { prisma },
    "@/lib/discord-username": await loadModule("src/lib/discord-username.js"),
  }, { process: { env: {} }, BigInt });
  return (providerAccountId, profile) =>
    authOptions.callbacks.signIn({ account: { provider: "discord", providerAccountId }, profile });
}

test("Discord sign-in never binds a new Discord identity to an account another Discord identity owns", async () => {
  const signIn = await authWith({
    users: [{ id: "victim", email: "owner@example.com" }, { id: "legacy", email: "legacy@example.com" }],
    accounts: [{ provider: "discord", providerAccountId: "111", userId: "victim" }],
  });
  assert.equal(await signIn("222", { email: "owner@example.com", verified: true }), false);
  assert.equal(await signIn("111", { email: "owner@example.com", verified: true }), true);
  assert.equal(await signIn("111", { email: "owner@example.com", verified: false }), true);
  assert.equal(await signIn("333", { email: "legacy@example.com", verified: true }), true);
  assert.equal(await signIn("333", { email: "legacy@example.com", verified: false }), false);
  assert.equal(await signIn("333", { email: "legacy@example.com" }), false);
  assert.equal(await signIn("444", { email: "new@example.com", verified: true }), true);
  assert.equal(await signIn("444", { email: "new@example.com", verified: false }), false);
  assert.equal(await signIn("555", { verified: true }), false);
});

test("the bot secret check refuses wrong, empty, longer and shorter secrets, and fails closed when none is set", async () => {
  const { loadModule } = await import("./helpers.mjs");
  const check = async (env, header) => {
    const mod = await loadModule("src/lib/bot-auth.js", { "node:crypto": await import("node:crypto") }, { process: { env }, Buffer });
    const headers = header == null ? {} : { "x-bot-secret": header };
    return mod.checkBotSecret(new Request("https://quickpay.example/api/bot/deliveries", { headers }));
  };
  const env = { BOT_SECRET: "s3cret-value-for-the-bot" };
  assert.equal(await check(env, "s3cret-value-for-the-bot"), true);
  for (const wrong of ["", "s3cret-value-for-the-boT", "s3cret", "s3cret-value-for-the-bot-and-more", null]) {
    assert.equal(await check(env, wrong), false, JSON.stringify(wrong));
  }
  assert.equal(await check({}, ""), false);
  assert.equal(await check({ BOT_SECRET: "" }, ""), false);
});

test("the cross-site exemption covers its directories and exact routes only, never a path that merely starts like one", async () => {
  const { proxy } = await proxyModule();
  const evil = { origin: "https://evil.example" };
  for (const path of ["/api/checkout-session", "/api/checkout-button", "/api/csp-report", "/api/bot/deliveries", "/api/webhooks/stripe", "/api/auth/signout"]) {
    assert.equal(proxy(proxyRequest(path, evil)).kind, "next", path);
  }
  for (const path of ["/api/checkout-sessionX", "/api/checkout-session-admin", "/api/checkout-buttons", "/api/csp-reports", "/api/botnet"]) {
    assert.equal(proxy(proxyRequest(path, evil)).status, 403, path);
  }
});
