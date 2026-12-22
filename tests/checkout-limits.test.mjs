import assert from "node:assert/strict";
import { test } from "node:test";
import { checkoutThemeModule, loadModule, adminAuthStubs } from "./helpers.mjs";

function memoryLimits() {
  const rows = new Map();
  return {
    rows,
    prisma: {
      $queryRaw: async (strings, key) => {
        const sql = strings.join("?");
        const now = Date.now();
        if (sql.includes("INSERT INTO")) {
          const row = rows.get(key);
          if (!row || row.resetAt < now) rows.set(key, { count: 1, resetAt: now + 60_000 });
          else row.count += 1;
          const current = rows.get(key);
          return [{ count: current.count, resetAt: new Date(current.resetAt) }];
        }
        const row = rows.get(key);
        return row && row.resetAt >= now ? [{ count: row.count }] : [];
      },
      $executeRaw: async () => 0,
    },
  };
}

async function limiterWith(prisma) {
  return loadModule("src/lib/rate-limit.js", { "node:crypto": await import("node:crypto"), "@/lib/housekeeping": await import("../src/lib/housekeeping.js"), "@/lib/prisma": { prisma } }, { Math });
}

async function checkoutRoute() {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  const created = [];
  const retrieved = [];
  const button = {
    id: "btn_1",
    name: "VIP",
    price: 10,
    currency: "PLN",
    redirectUrl: null,
    website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: null, owner: { stripeAccountId: "acct_victim", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: {
      checkoutButton: { findFirst: async ({ where }) => (["web_v", "web_w", "web_x"].includes(where.websiteId) && where.id === "btn_1" ? button : null) },
      website: { findUnique: async ({ where }) => (["web_v", "web_w"].includes(where.id) ? { owner: { stripeAccountId: "acct_victim" } } : null) },
      discountCode: { findFirst: async () => null },
      affiliate: { findFirst: async () => null },
    } },
    "@/lib/stripe": {
      getStripe: () => ({ checkout: { sessions: {
        create: async (params, options) => { created.push(options.stripeAccount); return { client_secret: "cs_secret" }; },
        retrieve: async (id, params, options) => { retrieved.push(options.stripeAccount); return { status: "complete", payment_status: "paid", metadata: { website_id: "web_v", button_id: "btn_1" } }; },
      } } }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_platform",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
    "@/lib/rate-limit": limiter,
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
  }, { process: { env: {} }, URL, Math });
  const post = (ip, websiteId = "web_v", extra = {}) => route.POST(new Request("https://quickpay.example/api/checkout-session", {
    method: "POST",
    headers: { "x-vercel-forwarded-for": ip },
    body: JSON.stringify({ website_id: websiteId, button_id: "btn_1", ...extra }),
  }));
  const status = (ip, websiteId = "web_v") => route.GET(new Request(
    `https://quickpay.example/api/checkout-session?website_id=${websiteId}&session_id=cs_live_a1B2c3D4e5F6g7H8i9J0`,
    { headers: { "x-vercel-forwarded-for": ip } }
  ));
  return { route, post, status, created, retrieved, store, limiter };
}

test("a client the website's hard cap refused stays refused when it retries, while clients it let in keep their reopen", async () => {
  const { route, post, store, created } = await checkoutRoute();
  assert.equal((await post("203.0.113.60")).status, 200, "admitted before the cap");
  store.rows.set("session-site:web_v", { count: route.SITE_MAX_CLIENTS, resetAt: Date.now() + 60_000 });
  assert.equal((await post("203.0.113.61")).status, 429, "the first client over the cap is refused");
  for (let i = 0; i < 3; i += 1) assert.equal((await post("203.0.113.61")).status, 429, `retry ${i + 1} is refused too`);
  assert.equal((await post("2001:db8:9:1::1")).status, 429);
  assert.equal((await post("2001:db8:9:2::1")).status, 429, "another /64 of a refused /48 is refused");
  assert.equal((await post("203.0.113.60")).status, 200, "a client admitted earlier in the window keeps its reopen");
  assert.equal(created.length, 2);
  store.rows.get("session-site:web_v").resetAt = Date.now() - 1;
  for (const key of store.rows.keys()) if (key.startsWith("session-site-refused:")) store.rows.get(key).resetAt = Date.now() - 1;
  for (const key of store.rows.keys()) if (key.startsWith("session-site:web_v:")) store.rows.get(key).resetAt = Date.now() - 1;
  assert.equal((await post("203.0.113.61")).status, 200, "the next window starts fresh");
});

test("checkout status checks are bounded per client, per IPv6 /48 and per website, so one site cannot spend the platform's Stripe reads", async () => {
  const { status, retrieved, limiter, store } = await checkoutRoute();
  const one = [];
  for (let i = 0; i <= limiter.STATUS_CLIENT_LIMIT; i += 1) one.push((await status("203.0.113.70")).status);
  assert.equal(one.filter((s) => s === 200).length, limiter.STATUS_CLIENT_LIMIT);
  assert.equal(one.at(-1), 429);

  const network = [];
  for (let sub = 1; sub <= 10; sub += 1) {
    for (let i = 0; i < limiter.STATUS_CLIENT_LIMIT; i += 1) network.push((await status(`2001:db8:5:${sub.toString(16)}::1`)).status);
  }
  assert.equal(network.filter((s) => s === 200).length, limiter.STATUS_NETWORK_LIMIT, "one /48 gets 60 checks a minute however many /64s it uses");

  const before = retrieved.length;
  let ok = 0;
  for (let host = 1; host <= 40 && ok + before < limiter.STATUS_SITE_LIMIT + 50; host += 1) {
    for (let i = 0; i < limiter.STATUS_CLIENT_LIMIT; i += 1) if ((await status(`198.51.100.${host}`)).status === 200) ok += 1;
  }
  assert.equal(retrieved.length, limiter.STATUS_SITE_LIMIT, "the website's checks stop at its hard bound");
  assert.notEqual((await status("192.0.2.1", "web_w")).status, 429, "another website of the seller is unaffected");
  assert.equal((await status("192.0.2.2", "web_made_up")).status, 404);
  assert.equal(store.rows.has("session-status-site:web_made_up"), false, "a made-up website id uses no website budget");
  assert.equal(retrieved.length, limiter.STATUS_SITE_LIMIT + 1);
});

test("discount code tries are bounded per IPv6 /48 as well as per /64", async () => {
  const { route, post, store } = await checkoutRoute();
  // Code tries are counted per hour; the per-minute checkout limits are moved past their window between tries.
  const nextMinute = () => { for (const [key, row] of store.rows) if (key.startsWith("session")) row.resetAt = Date.now() - 1; };
  const statuses = [];
  const subnets = Math.ceil(route.CODE_TRY_NETWORK_LIMIT / route.CODE_TRY_LIMIT) + 1;
  for (let sub = 1; sub <= subnets; sub += 1) {
    for (let i = 0; i < route.CODE_TRY_LIMIT; i += 1) {
      nextMinute();
      statuses.push((await post(`2001:db8:6:${sub.toString(16)}::1`, "web_v", { code: "NOPE" })).status);
    }
  }
  assert.equal(statuses.filter((s) => s === 422).length, route.CODE_TRY_NETWORK_LIMIT, "a /48 has its own hourly allowance");
  assert.equal(statuses.filter((s) => s === 429).length, subnets * route.CODE_TRY_LIMIT - route.CODE_TRY_NETWORK_LIMIT);
  assert.equal((await post("203.0.113.80", "web_v", { code: "NOPE" })).status, 422, "an IPv4 buyer keeps their own tries");
});

test("a swarm of client keys cannot use up a website's checkout for its real buyers", async () => {
  const { route, post, created } = await checkoutRoute();
  const statuses = { 200: 0, 429: 0 };
  for (let key = 1; key <= 150; key += 1) {
    for (let i = 0; i < 10; i += 1) {
      const response = await post(`198.51.${Math.floor(key / 200)}.${key % 200}`);
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    }
  }
  assert.ok(statuses[429] > 0);
  for (let buyer = 1; buyer <= 5; buyer += 1) {
    assert.equal((await post(`203.0.113.${buyer}`)).status, 200, `buyer ${buyer}`);
  }
  assert.ok(created.length <= 150 * route.SITE_CLIENT_LIMIT + 5);
  assert.ok(created.every((account) => account === "acct_victim"));
});

test("a busy website still serves a buyer's reopen and a second buyer behind the same address", async () => {
  const { post } = await checkoutRoute();
  for (let key = 1; key <= 200; key += 1) assert.equal((await post(`198.51.${Math.floor(key / 200)}.${key % 200}`)).status, 200);
  assert.equal((await post("203.0.113.20")).status, 200);
  assert.equal((await post("203.0.113.20")).status, 200, "reopen");
  assert.equal((await post("203.0.113.20")).status, 200, "second buyer on the same NAT address");
  for (let host = 1; host <= 3; host += 1) assert.equal((await post(`2001:db8:77:1::${host}`)).status, 200);
});

test("one IPv6 allocation counts once towards a website's client cap and is bounded as a whole", async () => {
  const { route, post, store } = await checkoutRoute();
  const statuses = { 200: 0, 429: 0 };
  for (let net = 0; net <= route.SITE_MAX_CLIENTS; net += 1) {
    const response = await post(`2001:db8:a:${net.toString(16)}::1`);
    statuses[response.status] = (statuses[response.status] ?? 0) + 1;
  }
  assert.equal(statuses[200], route.SITE_NETWORK_LIMIT);
  assert.equal(store.rows.get("session-site:web_v").count, 1);
  assert.equal((await post("203.0.113.30")).status, 200);
  assert.equal((await post("2001:db8:b:1::1")).status, 200);
});

test("the seller-wide session count only raises an alert and never refuses a buyer", async () => {
  const errors = [];
  const { route, post, created, store } = await checkoutRoute();
  store.rows.set("session-seller:acct_victim", { count: route.SELLER_SESSION_LIMIT - 1, resetAt: Date.now() + 60_000 });
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    assert.equal((await post("203.0.113.40")).status, 200);
    assert.equal((await post("203.0.113.41")).status, 200);
    assert.equal((await post("203.0.113.42", "web_w")).status, 200);
  } finally {
    console.error = original;
  }
  assert.equal(created.length, 3);
  assert.equal(store.rows.get("session-seller:acct_victim").count, route.SELLER_SESSION_LIMIT + 2);
  assert.equal(errors.filter((line) => line.includes("seller acct_victim")).length, 1);
});

test("attacker networks within their per-site budgets cannot refuse a fresh buyer of the seller", async () => {
  const errors = [];
  const { route, post, created, store } = await checkoutRoute();
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  let attacker = 0;
  try {
    for (let net = 1; net <= 25; net += 1) {
      for (let sub = 1; sub <= 12; sub += 1) {
        for (let i = 0; i < route.SITE_CLIENT_LIMIT; i += 1) {
          if ((await post(`2001:db8:${net.toString(16)}:${sub.toString(16)}::1`)).status === 200) attacker += 1;
        }
      }
    }
    assert.equal(attacker, 25 * route.SITE_NETWORK_LIMIT);
    assert.ok(store.rows.get("session-seller:acct_victim").count > route.SELLER_SESSION_LIMIT);
    assert.equal((await post("203.0.113.9")).status, 200);
    assert.equal((await post("2001:db8:ff:1::1")).status, 200);
    assert.equal((await post("203.0.113.10", "web_w")).status, 200);
  } finally {
    console.error = original;
  }
  assert.equal(created.length, attacker + 3);
  assert.equal(errors.filter((line) => line.includes("seller acct_victim")).length, 1);
});

test("one network is bounded across all of a seller's websites without refusing other buyers", async () => {
  const { route, post, created, store } = await checkoutRoute();
  const statuses = { 200: 0, 429: 0 };
  const sites = ["web_v", "web_w", "web_x"];
  for (const [index, site] of sites.entries()) {
    for (let sub = 1; sub <= 12; sub += 1) {
      for (let i = 0; i < route.SITE_CLIENT_LIMIT; i += 1) {
        const response = await post(`2001:db8:a:${(index * 100 + sub).toString(16)}::1`, site);
        statuses[response.status] = (statuses[response.status] ?? 0) + 1;
      }
    }
  }
  assert.equal(statuses[200], route.SELLER_NETWORK_LIMIT);
  assert.equal(statuses[429], sites.length * route.SITE_NETWORK_LIMIT - route.SELLER_NETWORK_LIMIT);
  assert.ok(store.rows.get("session-seller:acct_victim:2001:db8:a::/48").count > route.SELLER_NETWORK_LIMIT);
  assert.equal((await post("2001:db8:a:999::1", "web_x")).status, 429);
  assert.equal((await post("2001:db8:b:1::1", "web_x")).status, 200);
  assert.equal((await post("203.0.113.50", "web_x")).status, 200);
  assert.equal(created.length, route.SELLER_NETWORK_LIMIT + 2);
});

test("a single client stays bounded per website and the website keeps a hard cap on sessions", async () => {
  const { route, post, created, store } = await checkoutRoute();
  for (let i = 0; i < route.SITE_CLIENT_LIMIT; i += 1) assert.equal((await post("203.0.113.9")).status, 200);
  assert.equal((await post("203.0.113.9")).status, 429);
  store.rows.set("session-site:web_v", { count: route.SITE_MAX_CLIENTS, resetAt: Date.now() + 60_000 });
  assert.equal((await post("203.0.113.10")).status, 429);
  assert.equal(created.length, route.SITE_CLIENT_LIMIT);
});

test("IPv6 clients share one limiter key per /64 and mapped IPv4 collapses to the IPv4 key", async () => {
  const limiter = await limiterWith({});
  const request = (ip) => new Request("https://quickpay.example", { headers: { "x-vercel-forwarded-for": ip } });
  assert.equal(limiter.clientIp(request("2001:db8:5:6::abcd")), "2001:db8:5:6::/64");
  assert.equal(limiter.clientIp(request("2001:0db8:0005:0006:ffff:1:2:3")), "2001:db8:5:6::/64");
  assert.equal(limiter.clientIp(request("[2001:db8:5:6::1]")), "2001:db8:5:6::/64");
  assert.notEqual(limiter.clientIp(request("2001:db8:5:7::1")), "2001:db8:5:6::/64");
  assert.equal(limiter.clientIp(request("::ffff:203.0.113.5")), "203.0.113.5");
  assert.equal(limiter.clientIp(request("::ffff:cb00:7105")), "203.0.113.5");
  assert.equal(limiter.clientIp(request("203.0.113.5")), "203.0.113.5");
  assert.equal(limiter.clientIp(request("::1")), "0:0:0:0::/64");

  const { post, created } = await checkoutRoute();
  const statuses = [];
  for (let host = 1; host <= 40; host += 1) statuses.push((await post(`2001:db8:a:b::${host.toString(16)}`)).status);
  assert.equal(statuses.filter((status) => status === 200).length, 5);
  assert.equal(created.length, 5);
});

test("admin login has a global cap on attempts in addition to the per-address limit", async () => {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: () => false, isAdminConfigured: () => true, sessionCookie: () => ({}) },
    "@/lib/rate-limit": limiter,
  });
  const statuses = [];
  for (let i = 0; i < 60; i += 1) {
    const response = await POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": `198.51.100.${i}` }, body: "{}" }));
    statuses.push(response.status);
  }
  assert.equal(statuses.filter((status) => status === 401).length, 50);
  assert.ok(statuses.slice(50).every((status) => status === 429));

  const failing = await limiterWith({ $queryRaw: async () => { throw new Error("db down"); } });
  const closed = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: () => true, isAdminConfigured: () => true, sessionCookie: () => ({}) },
    "@/lib/rate-limit": failing,
  });
  assert.equal((await closed.POST(new Request("https://quickpay.example", { method: "POST", body: "{}" }))).status, 429);
});

test("a flood of wrong admin passwords slows every address down and the owner gets in once the checked guess window passes", async () => {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  const errors = [];
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: (password) => password === "owner-secret", isAdminConfigured: () => true, sessionCookie: () => ({ name: "qp_admin", value: "v", options: { path: "/", maxAge: 60 } }) },
    "@/lib/rate-limit": limiter,
  }, { console: { ...console, error: (...args) => errors.push(args.join(" ")) } });
  const login = (ip, password) => POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": ip }, body: JSON.stringify({ password }) }));
  for (let minute = 0; minute < 15; minute += 1) {
    for (let i = 0; i < 5; i += 1) await login(`198.51.100.${minute}`, `guess-${minute}-${i}`);
  }
  assert.ok(store.rows.get("admin-login:failed").count > 50);
  assert.equal(errors.length, 1);
  assert.equal((await login("203.0.113.77", "owner-secret")).status, 429);
  store.rows.get("admin-login:checked").resetAt = 0;
  assert.equal((await login("203.0.113.77", "owner-secret")).status, 200);
  store.rows.get("admin-login:checked").resetAt = 0;
  const failedBefore = store.rows.get("admin-login:failed").count;
  const attacker = [];
  for (let i = 0; i < 5; i += 1) attacker.push((await login("198.51.100.200", `late-${i}`)).status);
  assert.deepEqual(attacker, [429, 429, 429, 429, 429]);
  assert.equal(store.rows.get("admin-login:failed").count - failedBefore, 3);
  assert.equal(store.rows.has("admin-login:all"), false);
  await login("all", "nope");
  assert.equal(store.rows.has("admin-login:all"), false);
  assert.equal(store.rows.get("admin-login:unknown").count, 1);
});

test("admin login limits group IPv6 by /48 and cap checked guesses platform-wide once over the failure cap", async () => {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  let checked = 0;
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs,
      checkPassword: (password) => { checked += 1; return password === "owner-secret"; },
      isAdminConfigured: () => true,
      sessionCookie: () => ({ name: "qp_admin", value: "v", options: { path: "/", maxAge: 60 } }),
    },
    "@/lib/rate-limit": limiter,
  }, { console: { ...console, error: () => {} } });
  const login = (ip, password = "guess") => POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": ip }, body: JSON.stringify({ password }) }));

  for (let sub = 1; sub <= 11; sub += 1) {
    for (let i = 0; i < 5; i += 1) await login(`2001:db8:1:${sub.toString(16)}::1`);
  }
  assert.equal(checked, 5);
  assert.equal(store.rows.get("admin-login:2001:db8:1::/48").count, 55);

  for (let host = 1; host <= 12; host += 1) {
    for (let i = 0; i < 5; i += 1) await login(`198.51.100.${host}`);
  }
  assert.ok(store.rows.get("admin-login:failed").count > 50);
  store.rows.get("admin-login:checked").resetAt = 0;

  let before = checked;
  for (let sub = 100; sub < 1100; sub += 1) {
    for (let i = 0; i < 4; i += 1) await login(`2001:db8:2:${sub.toString(16)}::1`);
  }
  assert.equal(checked - before, 3);
  store.rows.get("admin-login:checked").resetAt = 0;
  store.rows.get("admin-login:2001:db8:2::/48").resetAt = 0;
  before = checked;
  for (let sub = 2000; sub < 2010; sub += 1) assert.equal((await login(`2001:db8:2:${sub.toString(16)}::1`, "owner-secret")).status, 429);
  assert.equal(checked, before);

  store.rows.get("admin-login:checked").resetAt = 0;
  before = checked;
  for (let net = 0x100; net < 0x140; net += 1) {
    for (let i = 0; i < 3; i += 1) await login(`2001:db8:${net.toString(16)}:1::1`);
  }
  assert.equal(checked - before, 3);
  assert.equal((await login("2001:db8:fff:1::1", "owner-secret")).status, 429);

  store.rows.get("admin-login:checked").resetAt = 0;
  assert.equal((await login("2001:db8:fff:1::1", "owner-secret")).status, 200);
});

test("a concurrent burst that crosses the admin failure cap cannot get more passwords checked than the cap allows", async () => {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  let checked = 0;
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: () => { checked += 1; return false; }, isAdminConfigured: () => true, sessionCookie: () => ({}) },
    "@/lib/rate-limit": limiter,
  }, { console: { ...console, error: () => {} } });
  const burst = [];
  for (let host = 0; host < 200; host += 1) {
    for (let i = 0; i < 5; i += 1) {
      burst.push(POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": `198.51.${100 + (host >> 8)}.${host & 255}` }, body: "{}" })));
    }
  }
  const statuses = (await Promise.all(burst)).map((response) => response.status);
  assert.ok(checked <= 50 + 3, `checked ${checked}`);
  assert.equal(statuses.filter((status) => status === 401).length, Math.min(checked, 50));
});

test("refused owner retries while the checked guess window is held do not use up the owner's own slow budget", async () => {
  const store = memoryLimits();
  const limiter = await limiterWith(store.prisma);
  const { POST } = await loadModule("src/app/api/admin/login/route.js", {
    "@/lib/admin-auth": { ...adminAuthStubs, checkPassword: (password) => password === "owner-secret", isAdminConfigured: () => true, sessionCookie: () => ({ name: "qp_admin", value: "v", options: { path: "/", maxAge: 60 } }) },
    "@/lib/rate-limit": limiter,
  }, { console: { ...console, error: () => {} } });
  const login = (ip, password) => POST(new Request("https://quickpay.example", { method: "POST", headers: { "x-vercel-forwarded-for": ip }, body: JSON.stringify({ password }) }));
  for (let host = 0; host < 15; host += 1) {
    for (let i = 0; i < 5; i += 1) await login(`198.51.100.${host}`, `guess-${host}-${i}`);
  }
  const owner = [];
  for (let minute = 0; minute < 5; minute += 1) {
    store.rows.set("admin-login:checked", { count: 3, resetAt: Date.now() + 60_000 });
    store.rows.get("admin-login:203.0.113.77")?.resetAt && (store.rows.get("admin-login:203.0.113.77").resetAt = 0);
    owner.push((await login("203.0.113.77", "owner-secret")).status);
  }
  assert.deepEqual(owner, [429, 429, 429, 429, 429]);
  assert.equal(store.rows.has("admin-login:slow:203.0.113.77"), false);
  store.rows.get("admin-login:checked").resetAt = 0;
  assert.equal((await login("203.0.113.77", "owner-secret")).status, 200);
});
