import assert from "node:assert/strict";
import { test } from "node:test";
import * as crypto from "node:crypto";
import { checkoutThemeModule, loadModule, workspaceFromSession } from "./helpers.mjs";

const USER = { id: "user_alice", email: "alice@example.com", discordUsername: "alice", stripeAccountId: "acct_alice", deletedAt: null };
const PHRASE = "DELETE alice";
const MINUTE = 60_000;

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

function harness({
  user = USER,
  sessionRow = { userId: USER.id, createdAt: new Date(Date.now() - MINUTE) },
  blockers = [],
  executeResult = { status: "ok", deletionId: "adel_1" },
  executeError = null,
  accounts = [{ access_token: "at_pay", refresh_token: "rt_pay", scope: "identify email guilds guilds.members.read" }],
  fetchImpl,
  limitOk = true,
  githubRow = null,
  env = {
    DISCORD_CLIENT_ID: "qp_id",
    DISCORD_CLIENT_SECRET: "qp_secret",
    QUICKSHOP_DISCORD_CLIENT_ID: "qs_id",
    QUICKSHOP_DISCORD_CLIENT_SECRET: "qs_secret",
  },
} = {}) {
  const calls = { sql: [], fetch: [], limits: [], sessionLookups: [], stripe: [], waits: [], logs: [] };
  const prisma = {
    user: { findUnique: async ({ where }) => (user && where.id === user.id ? user : null) },
    account: { findMany: async () => accounts },
    githubConnection: { findUnique: async ({ where }) => (githubRow && githubRow.userId === where.userId ? githubRow : null) },
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join("?");
      calls.sql.push({ sql, values });
      if (sql.includes('FROM "quicksystems"."sessions"')) {
        calls.sessionLookups.push(values);
        if (values[0] !== "tok_current" || !sessionRow || sessionRow.userId !== values[1]) return [];
        const age = Date.now() - new Date(sessionRow.createdAt).getTime();
        return [{ recent: age < 10 * MINUTE && age > -MINUTE }];
      }
      if (sql.includes("account_deletion_blockers")) return [{ blockers }];
      if (sql.includes("account_deletion_execute")) {
        if (executeError) throw executeError;
        return [{ result: executeResult }];
      }
      if (sql.includes("account_deletion_record_failure")) return [{ id: "adel_failed" }];
      if (sql.includes('UPDATE "quicksystems"."account_deletions"')) return [{ id: values[1] }];
      if (sql.includes("account_data_export")) return [{ data: { account: { id: user.id } } }];
      if (sql.includes('"quicksystems"."role_subscriptions"')) return [];
      if (sql.includes('"quicksystems"."team_members"')) return [];
      throw new Error(`unexpected sql ${sql}`);
    },
  };
  const fetchMock = async (url, init) => {
    calls.fetch.push({ url, init });
    if (fetchImpl) return fetchImpl(url, init);
    return new Response("{}", { status: 200 });
  };
  const log = (...args) => calls.logs.push(args.map(String).join(" "));
  const globals = {
    process: { env }, fetch: fetchMock, btoa, URLSearchParams, AbortSignal, JSON, Buffer,
    setTimeout: (run, ms) => { calls.waits.push(ms); run(); },
    console: { ...console, error: log, warn: log },
  };
  return { calls, prisma, globals };
}

async function load(options = {}) {
  const h = harness(options);
  const sessionUserId = "sessionUserId" in options ? options.sessionUserId : USER.id;
  const lib = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma: h.prisma } }, h.globals);
  const secretBox = await loadModule("src/lib/secret-box.js", { "node:crypto": crypto }, h.globals);
  const githubRevoke = await loadModule("src/lib/github-revoke.js", { "@/lib/secret-box": secretBox }, h.globals);
  const route = await loadModule("src/app/api/account/deletion/route.js", {
    "@/lib/session": { getSession: async () => (sessionUserId ? { user: { id: sessionUserId } } : null) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => (sessionUserId ? { user: { id: sessionUserId } } : null) }),
    "@/lib/prisma": { prisma: h.prisma },
    "@/lib/github-revoke": githubRevoke,
    "@/lib/api": api,
    "@/lib/rate-limit": {
      rateLimit: async (key, opts) => {
        h.calls.limits.push({ key, opts });
        return options.limitOk === false ? { ok: false, retryAfter: 30 } : { ok: true, retryAfter: 0 };
      },
      tooManyRequests: (retryAfter) => Response.json({ error: true, message: "Too many requests" }, { status: 429, headers: { "Retry-After": String(retryAfter) } }),
    },
    "@/lib/stripe": {
      isStripeConfigured: () => options.stripeConfigured !== false,
      getStripe: () => ({
        accounts: {
          update: async (accountId, params) => {
            h.calls.stripe.push({ accountId, params });
            if (options.stripeError) throw options.stripeError;
            return {};
          },
        },
      }),
    },
    "@/lib/account-deletion": lib,
  }, h.globals);
  return { ...h, lib, route, secretBox };
}

function post(body, { cookie = "__Secure-next-auth.session-token=tok_current" } = {}) {
  const headers = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return new Request("https://quickpay.example/api/account/deletion", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const executed = (calls) => calls.sql.filter((entry) => entry.sql.includes("account_deletion_execute"));
const revocations = (calls) => calls.sql.filter((entry) => entry.sql.includes('UPDATE "quicksystems"."account_deletions"'));

test("deletion requires a signed-in, existing, not yet deleted account", async () => {
  const anonymous = await load({ sessionUserId: null });
  assert.equal((await anonymous.route.POST(post({ confirm: PHRASE }))).status, 401);
  assert.equal((await anonymous.route.GET()).status, 401);
  assert.equal(executed(anonymous.calls).length, 0);

  const tombstone = await load({ user: { ...USER, deletedAt: new Date() } });
  assert.equal((await tombstone.route.POST(post({ confirm: PHRASE }))).status, 401);
  assert.equal((await tombstone.route.GET()).status, 401);
  assert.equal(executed(tombstone.calls).length, 0);
});

test("GET lists the blockers and the exact confirmation phrase", async () => {
  const blockers = [{ code: "shops", items: [{ id: "shop_1", name: "Mine" }] }];
  const { route } = await load({ blockers });
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { error: false, blockers, warnings: [], phrase: PHRASE });
});

test("the phrase falls back to the email when no Discord username is stored", async () => {
  const { lib } = await load();
  assert.equal(lib.confirmationPhrase({ email: "bob@example.com", discordUsername: null }), "DELETE bob@example.com");
  assert.equal(lib.confirmationPhrase({ email: "bob@example.com", discordUsername: "bobby" }), "DELETE bobby");
});

test("a wrong, partial or legacy confirmation phrase deletes nothing", async () => {
  for (const body of [{ confirm: "DELETE" }, { confirm: "delete alice" }, { confirm: `${PHRASE} ` }, { confirm: ["DELETE alice"] }, {}, "not json"]) {
    const { route, calls } = await load();
    const response = await route.POST(post(body));
    assert.equal(response.status, 422, JSON.stringify(body));
    assert.equal(executed(calls).length, 0);
    assert.equal(calls.fetch.length, 0);
  }
});

test("deletion needs a login from the last 10 minutes on this exact session", async () => {
  const stale = await load({ sessionRow: { userId: USER.id, createdAt: new Date(Date.now() - 11 * MINUTE) } });
  const staleResponse = await stale.route.POST(post({ confirm: PHRASE }));
  assert.equal(staleResponse.status, 403);
  assert.equal((await staleResponse.json()).reauth, true);
  assert.equal(executed(stale.calls).length, 0);

  const noCookie = await load();
  assert.equal((await noCookie.route.POST(post({ confirm: PHRASE }, { cookie: null }))).status, 403);

  const otherUser = await load({ sessionRow: { userId: "user_mallory", createdAt: new Date() } });
  assert.equal((await otherUser.route.POST(post({ confirm: PHRASE }))).status, 403);

  const unknownToken = await load();
  assert.equal((await unknownToken.route.POST(post({ confirm: PHRASE }, { cookie: "next-auth.session-token=tok_other" }))).status, 403);

  const devCookie = await load();
  assert.equal((await devCookie.route.POST(post({ confirm: PHRASE }, { cookie: "next-auth.session-token=tok_current" }))).status, 200);
});

test("recentLogin asks Postgres about this session token and user, with a 10 minute window", async () => {
  const { lib, calls } = await load();
  assert.equal(await lib.recentLogin(post({}), USER.id), true);
  const [lookup] = calls.sql.filter((entry) => entry.sql.includes('FROM "quicksystems"."sessions"'));
  assert.match(lookup.sql, /"createdAt" > now\(\) - interval '10 minutes'/);
  assert.deepEqual(lookup.values, ["tok_current", USER.id]);
  for (const answer of [[], [{ recent: false }], [{ recent: null }], [{ recent: "true" }]]) {
    const h = harness();
    h.prisma.$queryRaw = async () => answer;
    const isolated = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma: h.prisma } }, h.globals);
    assert.equal(await isolated.recentLogin(post({}), USER.id), false, JSON.stringify(answer));
  }
  assert.equal(await lib.recentLogin(post({}, { cookie: null }), USER.id), false);
  assert.equal(await lib.recentLogin(post({}), null), false);
});

test("blockers stop the deletion before any token is revoked", async () => {
  const blockers = [{ code: "guild_payouts", items: [{ id: "1", name: "Server" }] }, { code: "pro_subscription" }];
  const { route, calls } = await load({ blockers });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).blockers, blockers);
  assert.equal(calls.fetch.length, 0);
  assert.equal(executed(calls).length, 0);
});

test("a blocker that appears inside the transaction is reported, not ignored", async () => {
  const blockers = [{ code: "shops", items: [{ id: "shop_new", name: "Late" }] }];
  const { route } = await load({ executeResult: { status: "blocked", blockers } });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).blockers, blockers);
});

test("a confirmed deletion revokes Discord with the issuing app and calls the shared SQL function", async () => {
  const { route, calls } = await load({
    accounts: [
      { access_token: "at_pay", refresh_token: "rt_pay", scope: "identify email guilds guilds.members.read" },
      { access_token: "at_shop", refresh_token: null, scope: "identify email" },
    ],
  });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.deleted, true);
  assert.equal(body.status, "ok");

  assert.equal(calls.fetch.length, 2);
  const [pay, shop] = calls.fetch;
  assert.equal(pay.url, "https://discord.com/api/oauth2/token/revoke");
  assert.equal(pay.init.headers.Authorization, `Basic ${btoa("qp_id:qp_secret")}`);
  assert.equal(new URLSearchParams(pay.init.body).get("token"), "rt_pay");
  assert.equal(new URLSearchParams(pay.init.body).get("token_type_hint"), "refresh_token");
  assert.equal(shop.init.headers.Authorization, `Basic ${btoa("qs_id:qs_secret")}`);
  assert.equal(new URLSearchParams(shop.init.body).get("token"), "at_shop");
  assert.equal(new URLSearchParams(shop.init.body).get("token_type_hint"), "access_token");

  const [call] = executed(calls);
  assert.equal(call.values[0], USER.id);
  assert.equal(call.values[1], "quickpay");
  assert.equal(JSON.parse(call.values[2]).status, "pending");
  assert.ok(calls.sql.indexOf(call) < calls.sql.indexOf(revocations(calls)[0]));
  const [recorded] = revocations(calls);
  assert.equal(recorded.values[1], "adel_1");
  const discord = JSON.parse(recorded.values[0]);
  assert.deepEqual(discord.results.map((result) => [result.app, result.status]), [["quickpay", "revoked"], ["quickshop", "revoked"]]);
  assert.equal(JSON.stringify(calls.sql).includes("rt_pay"), false);

  assert.deepEqual(calls.limits.map((limit) => limit.key), [`account-deletion:${USER.id}`]);
  assert.equal(calls.limits[0].opts.failClosed, true);
});

test("Discord revoke failures are recorded and never block the deletion", async () => {
  for (const fetchImpl of [
    async () => { throw new TypeError("fetch failed"); },
    async () => new Response("nope", { status: 503 }),
    async () => new Response("bad", { status: 401 }),
  ]) {
    const { route, calls } = await load({ fetchImpl });
    const response = await route.POST(post({ confirm: PHRASE }));
    assert.equal(response.status, 200);
    const discord = JSON.parse(revocations(calls)[0].values[0]);
    assert.equal(discord.results[0].status, "failed");
  }

  const missing = await load({ env: {}, accounts: [{ access_token: "a", refresh_token: "r", scope: "identify email" }] });
  assert.equal((await missing.route.POST(post({ confirm: PHRASE }))).status, 200);
  assert.equal(missing.calls.fetch.length, 0);
  assert.deepEqual(JSON.parse(revocations(missing.calls)[0].values[0]).results, [{ app: "quickshop", status: "skipped", reason: "missing_credentials" }]);

  const broken = await load({ accounts: null });
  broken.prisma.account.findMany = async () => { throw new Error("db hiccup"); };
  assert.equal((await broken.route.POST(post({ confirm: PHRASE }))).status, 200);
  assert.equal(JSON.parse(revocations(broken.calls)[0].values[0]).results[0].status, "failed");
});

test("Discord tokens are revoked only after the deletion succeeded, never when it is blocked or fails", async () => {
  const blocked = await load({ executeResult: { status: "blocked", blockers: [{ code: "shops" }] } });
  assert.equal((await blocked.route.POST(post({ confirm: PHRASE }))).status, 409);
  assert.equal(blocked.calls.fetch.length, 0);
  assert.equal(revocations(blocked.calls).length, 0);

  const failed = await load({ executeError: new Error("deadlock detected") });
  assert.equal((await failed.route.POST(post({ confirm: PHRASE }))).status, 500);
  assert.equal(failed.calls.fetch.length, 0);
  const failure = failed.calls.sql.find((entry) => entry.sql.includes("account_deletion_record_failure"));
  assert.equal(failure.values[3], "null");

  const order = [];
  const done = await load({ fetchImpl: async () => { order.push("revoke"); return new Response("{}", { status: 200 }); } });
  const execute = done.prisma.$queryRaw;
  done.prisma.$queryRaw = async (strings, ...values) => {
    if (strings.join("?").includes("account_deletion_execute")) order.push("execute");
    return execute(strings, ...values);
  };
  assert.equal((await done.route.POST(post({ confirm: PHRASE }))).status, 200);
  assert.deepEqual(order, ["execute", "revoke"]);
});

test("a repeated deletion is idempotent", async () => {
  const { route } = await load({ executeResult: { status: "already_deleted", deletedAt: "2026-11-28T00:00:00.000Z" } });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "already_deleted");
});

test("a failing transaction is reported, recorded as failed and can be retried", async () => {
  const { route, calls } = await load({ executeError: new Error("deadlock detected") });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 500);
  assert.match((await response.json()).message, /Nothing was removed/);
  const failure = calls.sql.find((entry) => entry.sql.includes("account_deletion_record_failure"));
  assert.ok(failure);
  assert.deepEqual(failure.values.slice(0, 3), [USER.id, "quickpay", "deadlock detected"]);
});

test("deletion attempts are rate limited per account", async () => {
  const { route, calls } = await load({ limitOk: false });
  assert.equal((await route.POST(post({ confirm: PHRASE }))).status, 429);
  assert.equal(executed(calls).length, 0);
});

test("the proxy blocks cross-site deletion requests that carry the session cookie", async () => {
  const NextResponse = {
    next: () => ({ kind: "next" }),
    json: (body, init) => ({ kind: "json", status: init?.status, body }),
    redirect: (url) => ({ kind: "redirect", url: String(url) }),
  };
  const { proxy } = await loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL });
  const request = (origin) => {
    const url = new URL("https://quickpay.example/api/account/deletion");
    const headers = new Map([["host", "quickpay.example"], ["origin", origin]]);
    return {
      method: "POST",
      url: url.toString(),
      nextUrl: url,
      headers: { get: (name) => headers.get(name) ?? null },
      cookies: { has: (name) => name === "__Secure-next-auth.session-token" },
    };
  };
  assert.equal(proxy(request("https://evil.example")).status, 403);
  assert.equal(proxy(request("https://quickpay.example")).kind, "next");
});

test("deleted or deleting accounts cannot sign in or keep a session", async () => {
  const closed = { deletedAt: new Date(), deletionRequestedAt: new Date() };
  const prisma = {
    account: {
      findUnique: async ({ where, select }) => {
        assert.ok(select.user, "the linked user state must be read");
        const id = where.provider_providerAccountId.providerAccountId;
        if (id === "111") return { id: "acc_closed", user: closed };
        if (id === "222") return { id: "acc_open", user: { deletedAt: null, deletionRequestedAt: null } };
        if (id === "333") return { id: "acc_pending", user: { deletedAt: null, deletionRequestedAt: new Date() } };
        return null;
      },
    },
    user: {
      findUnique: async ({ where }) => (where.id === "user_gone" ? { id: "user_gone", accounts: [], credentials: [], sessions: [], ...closed } : null),
    },
    $queryRaw: async (_strings, email) => (email === "gone@example.com" ? [{ id: "user_gone" }] : []),
  };
  const sessions = new Map([
    ["tok_closed", { session: { sessionToken: "tok_closed" }, user: { id: "user_gone", ...closed } }],
    ["tok_open", { session: { sessionToken: "tok_open" }, user: { id: "user_ok", deletedAt: null, deletionRequestedAt: null } }],
  ]);
  const auth = await loadModule("src/lib/auth.js", {
    "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
    "@next-auth/prisma-adapter": { PrismaAdapter: () => ({ getSessionAndUser: async (token) => sessions.get(token) ?? null, createUser: async () => ({}) }) },
    "@/lib/prisma": { prisma },
    "@/lib/discord-username": await loadModule("src/lib/discord-username.js"),
  }, { process: { env: {} }, BigInt });
  const signIn = (providerAccountId, profile) => auth.authOptions.callbacks.signIn({ account: { provider: "discord", providerAccountId }, profile });

  assert.equal(await signIn("111", { email: "x@example.com", verified: true }), false);
  assert.equal(await signIn("333", { email: "x@example.com", verified: true }), false);
  assert.equal(await signIn("222", { email: "x@example.com", verified: true }), true);
  assert.equal(await signIn("999", { email: "gone@example.com", verified: true }), false);
  assert.equal(await signIn("999", { email: "fresh@example.com", verified: true }), true);

  assert.equal(await auth.authOptions.adapter.getSessionAndUser("tok_closed"), null);
  assert.equal((await auth.authOptions.adapter.getSessionAndUser("tok_open")).user.id, "user_ok");
  assert.equal(await auth.authOptions.adapter.getSessionAndUser("tok_missing"), null);
  assert.equal(typeof auth.authOptions.adapter.createUser, "function");
});

test("requireUser treats a tombstoned account as signed out", async () => {
  const redirects = [];
  const session = await loadModule("src/lib/session.js", {
    "next-auth": { getServerSession: async () => ({ user: { id: "user_gone" } }) },
    "next/navigation": { redirect: (path) => { redirects.push(path); throw new Error("NEXT_REDIRECT"); } },
    "@/lib/auth": { authOptions: {} },
    "@/lib/prisma": { prisma: { user: { findUnique: async () => ({ id: "user_gone", deletedAt: new Date() }) } } },
  });
  await assert.rejects(session.requireUser(), /NEXT_REDIRECT/);
  assert.deepEqual(redirects, ["/auth"]);
});

test("website buttons of a deleted seller are gone: no name, price, branding or referral, and no visit counted", async () => {
  const owner = { id: "user_gone", stripeAccountId: "acct_1", deletedAt: new Date(), affiliateCookieDays: 30 };
  const visits = [];
  const theme = { shopName: "Gone shop", logoUrl: "https://cdn.example/logo.png" };
  const route = await loadModule("src/app/api/checkout-button/route.js", {
    "@/lib/affiliate-visits": { countAffiliateVisitSafely: async (entry) => (visits.push(entry), true) },
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": {
      prisma: {
        checkoutButton: { findFirst: async () => ({ id: "btn_1", name: "Rank", price: 5, currency: "PLN", website: { checkoutTheme: theme, domainVerifiedAt: new Date(0), owner } }) },
        affiliate: { findFirst: async () => ({ id: "aff_1", code: "FRIEND" }) },
        discountCode: { findFirst: async () => null },
      },
    },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), clientIp: () => "1.1.1.1", tooManyRequests: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
  });
  const url = new URL("https://quickpay.example/api/checkout-button?website_id=web_1&button_id=btn_1&ref=FRIEND");
  const request = Object.assign(new Request(url), { nextUrl: url });
  const gone = await route.GET(request);
  assert.equal(gone.status, 404);
  const body = await gone.json();
  assert.deepEqual(body, { error: true, message: "Unknown button" });
  assert.deepEqual(visits, [], "no referral visit is counted for a deleted seller");
  owner.deletedAt = null;
  const live = await (await route.GET(request)).json();
  assert.equal(live.button.sellable, true);
  assert.equal(live.referral.code, "FRIEND");
  assert.equal(visits.length, 1);
});

test("the data export covers both apps through the shared SQL function", async () => {
  const h = harness();
  const lib = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma: h.prisma } }, h.globals);
  const route = await loadModule("src/app/api/account/export/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: USER.id } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: USER.id } }) }),
    "@/lib/account-deletion": lib,
  }, h.globals);
  const response = await route.GET();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.account.id, USER.id);
  assert.match(data.scope, /quickshop/);
  assert.ok(h.calls.sql.some((entry) => entry.sql.includes("account_data_export")));
});

test("after a deletion the Stripe account metadata that names the user is cleared, best effort", async () => {
  const done = await load();
  const response = await done.route.POST(post({ confirm: PHRASE }));
  assert.equal((await response.json()).stripe, "cleared");
  assert.deepEqual(JSON.parse(JSON.stringify(done.calls.stripe)), [{ accountId: "acct_alice", params: { metadata: { quickpay_user: "", quickshop_user: "" } } }]);

  const failing = await load({ stripeError: new Error("stripe down") });
  const failed = await failing.route.POST(post({ confirm: PHRASE }));
  assert.equal(failed.status, 200);
  assert.equal((await failed.json()).stripe, "failed");

  const repeat = await load({ executeResult: { status: "already_deleted" } });
  await repeat.route.POST(post({ confirm: PHRASE }));
  assert.equal(repeat.calls.stripe.length, 0);

  const blocked = await load({ blockers: [{ code: "shops", items: [] }] });
  await blocked.route.POST(post({ confirm: PHRASE }));
  assert.equal(blocked.calls.stripe.length, 0);
});

test("the deletion check finds a subscription that still bills the customer even when it is not the tracked one", async () => {
  const rows = new Map([["user_a", { id: "user_a", stripeSubscriptionId: "sub_B", stripeSubscriptionStatus: "active", stripeCustomerId: "cus_a", deletedAt: null }]]);
  const writes = [];
  const prisma = { user: {
    findUnique: async ({ where }) => rows.get(where.id) ?? null,
    updateMany: async ({ where, data }) => {
      const row = rows.get(where.id);
      if (!row || row.stripeSubscriptionId !== where.stripeSubscriptionId || row.deletedAt !== where.deletedAt) return { count: 0 };
      writes.push(data);
      Object.assign(row, data);
      return { count: 1 };
    },
  } };
  const subs = {
    sub_A: { id: "sub_A", status: "past_due", metadata: { userId: "user_a" } },
    sub_B: { id: "sub_B", status: "canceled", metadata: { userId: "user_a" } },
    sub_X: { id: "sub_X", status: "active", metadata: { userId: "someone_else" } },
  };
  const listed = [];
  const stripe = { subscriptions: {
    retrieve: async (id) => subs[id],
    list: async (params) => { listed.push(params); return { data: [subs.sub_X, subs.sub_B, subs.sub_A] }; },
  } };
  const lib = await loadModule("src/lib/account-deletion.js", { "@/lib/prisma": { prisma } });
  await lib.refreshSubscriptionStatus("user_a", stripe);
  assert.deepEqual(JSON.parse(JSON.stringify(listed)), [{ customer: "cus_a", status: "all", limit: 100 }]);
  assert.equal(rows.get("user_a").stripeSubscriptionId, "sub_A");
  assert.equal(rows.get("user_a").stripeSubscriptionStatus, "past_due");

  subs.sub_A.status = "canceled";
  await lib.refreshSubscriptionStatus("user_a", stripe);
  assert.equal(rows.get("user_a").stripeSubscriptionId, "sub_A");
  assert.equal(rows.get("user_a").stripeSubscriptionStatus, "canceled");

  rows.set("user_b", { id: "user_b", stripeSubscriptionId: null, stripeCustomerId: "cus_b", deletedAt: null });
  subs.sub_A.status = "active";
  subs.sub_A.metadata = { userId: "user_b" };
  await lib.refreshSubscriptionStatus("user_b", stripe);
  assert.equal(rows.get("user_b").stripeSubscriptionId, "sub_A");
  assert.equal(rows.get("user_b").stripeSubscriptionStatus, "active");
});

const GITHUB_ENV = {
  DISCORD_CLIENT_ID: "qp_id",
  DISCORD_CLIENT_SECRET: "qp_secret",
  QUICKSHOP_DISCORD_CLIENT_ID: "qs_id",
  QUICKSHOP_DISCORD_CLIENT_SECRET: "qs_secret",
  GITHUB_OAUTH_CLIENT_ID: "Iv1.qpclient",
  GITHUB_OAUTH_CLIENT_SECRET: "gh-secret",
  THEME_TOKEN_KEY: crypto.randomBytes(32).toString("base64"),
};

async function githubRow(env = GITHUB_ENV) {
  const box = await loadModule("src/lib/secret-box.js", { "node:crypto": crypto }, { Buffer, process: { env } });
  const sealed = box.seal("gho_quickpaytoken", `github-token:${USER.id}`, env);
  return { userId: USER.id, tokenCiphertext: sealed.ciphertext, tokenIv: sealed.iv, tokenTag: sealed.tag, keyVersion: sealed.keyVersion, revokedAt: null };
}

test("deleting the account from quickpay revokes the GitHub grant after the SQL deletion succeeded", async () => {
  const order = [];
  const { route, calls } = await load({
    env: GITHUB_ENV,
    githubRow: await githubRow(),
    accounts: [],
    fetchImpl: async (url) => {
      order.push(String(url));
      return new Response(null, { status: 204 });
    },
  });
  const response = await route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.github, "revoked");
  const github = calls.fetch.filter((call) => String(call.url).startsWith("https://api.github.com/"));
  assert.equal(github.length, 1);
  assert.equal(github[0].url, "https://api.github.com/applications/Iv1.qpclient/grant");
  assert.equal(github[0].init.method, "DELETE");
  assert.equal(github[0].init.headers.Authorization, `Basic ${btoa("Iv1.qpclient:gh-secret")}`);
  assert.deepEqual(JSON.parse(github[0].init.body), { access_token: "gho_quickpaytoken" });
  const executeAt = calls.sql.findIndex((entry) => entry.sql.includes("account_deletion_execute"));
  assert.ok(executeAt >= 0);
  assert.equal(JSON.stringify(body).includes("gho_quickpaytoken"), false);
  assert.equal(JSON.stringify(calls.sql).includes("gho_quickpaytoken"), false);
});

test("quickpay never revokes GitHub when the deletion is blocked or fails, and a GitHub error never blocks it", async () => {
  for (const options of [{ executeResult: { status: "blocked", blockers: [{ code: "x" }] } }, { executeError: new Error("tx failed") }]) {
    const { route, calls } = await load({ env: GITHUB_ENV, githubRow: await githubRow(), accounts: [], ...options });
    const response = await route.POST(post({ confirm: PHRASE }));
    assert.notEqual(response.status, 200);
    assert.equal(calls.fetch.filter((call) => String(call.url).startsWith("https://api.github.com/")).length, 0);
  }
  const failing = await load({ env: GITHUB_ENV, githubRow: await githubRow(), accounts: [], fetchImpl: async () => new Response(null, { status: 500 }) });
  const response = await failing.route.POST(post({ confirm: PHRASE }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).github, "failed");
  assert.equal(failing.calls.fetch.filter((call) => String(call.url).startsWith("https://api.github.com/")).length, 3);
  assert.deepEqual(failing.calls.waits, [200, 800]);
  const warning = failing.calls.logs.find((line) => line.includes("GitHub grant revoke after deletion failed"));
  assert.match(warning, /HTTP 500\) after 3 attempt/);
  assert.equal(warning.includes(USER.id) || warning.includes("gho_quickpaytoken"), false);

  const unconfigured = await load({ githubRow: await githubRow(), accounts: [] });
  const quiet = await unconfigured.route.POST(post({ confirm: PHRASE }));
  assert.equal((await quiet.json()).github, "failed");
  assert.equal(unconfigured.calls.fetch.length, 0);
});

test("quickpay and quickshop share the byte identical GitHub revoke and secret box modules", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const file of ["github-revoke.js", "secret-box.js"]) {
    const mine = await readFile(new URL(`../src/lib/${file}`, import.meta.url), "utf8");
    const other = await readFile(new URL(`../../quickshop/src/lib/${file}`, import.meta.url), "utf8");
    assert.equal(mine, other, file);
  }
});

test("a transient GitHub failure is retried with backoff and a permanent one is not", async () => {
  const replies = [503, 429, 204];
  const flaky = await load({ env: GITHUB_ENV, githubRow: await githubRow(), accounts: [], fetchImpl: async () => new Response(null, { status: replies.shift() }) });
  const response = await flaky.route.POST(post({ confirm: PHRASE }));
  assert.equal((await response.json()).github, "revoked");
  assert.equal(flaky.calls.fetch.length, 3);
  assert.deepEqual(flaky.calls.waits, [200, 800]);

  let thrown = 0;
  const offline = await load({ env: GITHUB_ENV, githubRow: await githubRow(), accounts: [], fetchImpl: async () => {
    thrown += 1;
    if (thrown === 1) throw new TypeError("fetch failed");
    return new Response(null, { status: 404 });
  } });
  assert.equal((await (await offline.route.POST(post({ confirm: PHRASE }))).json()).github, "revoked");
  assert.equal(thrown, 2);

  const rejected = await load({ env: GITHUB_ENV, githubRow: await githubRow(), accounts: [], fetchImpl: async () => new Response(null, { status: 401 }) });
  assert.equal((await (await rejected.route.POST(post({ confirm: PHRASE }))).json()).github, "failed");
  assert.equal(rejected.calls.fetch.length, 1);
  assert.deepEqual(rejected.calls.waits, []);
});
