import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";

const SERVER = "500000000000000001";
const plain = (value) => JSON.parse(JSON.stringify(value));
const guildList = [{ id: SERVER, name: "Shop", owner: true, permissions: "8" }];

async function discordWith(responses) {
  const fetched = [];
  const waits = [];
  const account = { id: "acc", access_token: "tok", refresh_token: null, expires_at: Math.floor(Date.now() / 1000) + 86400, scope: "identify email guilds" };
  const discord = await loadModule("src/lib/discord.js", {
    "node:crypto": await import("node:crypto"),
    "@/lib/prisma": { prisma: { account: { findFirst: async () => account, update: async () => account } } },
  }, {
    BigInt,
    URLSearchParams,
    process: { env: {} },
    setTimeout: (fn, ms) => {
      waits.push(ms);
      fn();
      return 0;
    },
    console: { ...console, error: () => {} },
    fetch: async (url, init) => {
      fetched.push(init);
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return new Response(JSON.stringify(next.body), { status: next.status, headers: next.headers ?? {} });
    },
  });
  return { discord, fetched, waits };
}

const rateLimited = (retryAfter, headers) => ({ status: 429, body: { message: "You are being rate limited.", retry_after: retryAfter, global: false }, headers });

test("a fresh server check that Discord rate limits briefly waits for retry_after and asks once more", async () => {
  const { discord, fetched, waits } = await discordWith([rateLimited(1.2), { status: 200, body: guildList }]);
  const result = await discord.getManageableGuilds("user_1", { fresh: true });
  assert.deepEqual(plain(result.guilds.map((g) => g.id)), [SERVER]);
  assert.equal(result.unavailable, undefined);
  assert.equal(fetched.length, 2);
  assert.deepEqual(plain(waits), [1200]);
});

test("the Retry-After header wins over the body and a long wait is not taken", async () => {
  const header = await discordWith([rateLimited(9, { "retry-after": "1" }), { status: 200, body: guildList }]);
  assert.equal((await header.discord.getManageableGuilds("user_1", { fresh: true })).guilds.length, 1);
  assert.deepEqual(plain(header.waits), [1000]);

  const long = await discordWith([rateLimited(30)]);
  const result = await long.discord.getManageableGuilds("user_1", { fresh: true });
  assert.deepEqual(plain(result), { guilds: [], reauthorise: false, unavailable: true });
  assert.equal(long.fetched.length, 1);
  assert.deepEqual(plain(long.waits), []);
});

test("a server check that Discord keeps refusing reports Discord as unavailable, not as a missing server", async () => {
  const limited = await discordWith([rateLimited(0.5), rateLimited(0.5)]);
  assert.deepEqual(plain(await limited.discord.getManageableGuilds("user_1", { fresh: true })), { guilds: [], reauthorise: false, unavailable: true });
  assert.equal(limited.fetched.length, 2);

  const down = await discordWith([{ status: 502, body: {} }]);
  assert.equal((await down.discord.getManageableGuilds("user_1", { fresh: true })).unavailable, true);

  const offline = await discordWith([new Error("network down")]);
  assert.equal((await offline.discord.getManageableGuilds("user_1", { fresh: true })).unavailable, true);

  const revoked = await discordWith([{ status: 401, body: { message: "401: Unauthorized" } }]);
  assert.deepEqual(plain(await revoked.discord.getManageableGuilds("user_1", { fresh: true })), { guilds: [], reauthorise: true });
});

async function guildsWith(list) {
  return loadModule("src/lib/guilds.js", {
    "@/lib/prisma": { prisma: { guild: { findUnique: async () => ({ id: SERVER, botAdded: true, ownerId: null, pendingOwnerId: null, pendingOwnerAt: null }) } } },
    "@/lib/discord": { getManageableGuilds: async () => list },
    "@/lib/stripe-connect": { getAccountStatus: async () => ({ chargesEnabled: true }) },
    "@/lib/stripe": { isStripeConfigured: () => true },
  });
}

test("checkGuildManager tells an unreachable Discord apart from a server the user cannot manage", async () => {
  const busy = await guildsWith({ guilds: [], reauthorise: false, unavailable: true });
  assert.deepEqual(plain(await busy.checkGuildManager(SERVER, "user_1", { fresh: true })), { guild: null, unavailable: true });
  assert.equal(await busy.assertGuildManager(SERVER, "user_1", { fresh: true }), null);

  const stranger = await guildsWith({ guilds: [], reauthorise: false });
  assert.deepEqual(plain(await stranger.checkGuildManager(SERVER, "user_1", { fresh: true })), { guild: null, unavailable: false });

  const owner = await guildsWith({ guilds: guildList, reauthorise: false });
  const { guild, unavailable } = await owner.checkGuildManager(SERVER, "user_1", { fresh: true });
  assert.equal(unavailable, false);
  assert.equal(guild.id, SERVER);
  assert.equal(guild.isDiscordOwner, true);
});

async function payoutsRoute(check) {
  const changes = [];
  const api = {
    ok: (data, init) => Response.json({ error: false, ...data }, init),
    fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
  };
  const route = await loadModule("src/app/api/guilds/[id]/payouts/route.js", {
    "@/lib/handover-subscriptions": { subscriptionsStaying: async () => [], subscriptionsStayMessage: () => "" },
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: { $transaction: async () => changes.push("transaction") } },
    "@/lib/api": api,
    "@/lib/guilds": {
      checkGuildManager: check,
      financialGuild: async () => null,
      freshChargesEnabled: async () => true,
      payoutPermissions: () => ({ isFinancialOwner: false, isDiscordOwner: true, canClaim: true, canAccept: true }),
      transferIsLive: () => true,
    },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/pay-link": { expireSellerCheckouts: async () => 0 },
    "@/lib/notices": { discordIdsFor: async () => new Map(), plainServerName: (name) => name },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/payout-events": { canSeePayoutEvents: () => true, payoutEventsFor: async () => [], recordPayoutChange: async () => {} },
    "@/lib/legal": { legalGate: async () => null, SELLER_DOCUMENTS: ["terms", "seller_terms", "dpa"] },
  }, { URL, Math, Symbol, process: { env: {} } });
  const post = (body) =>
    route.POST(new Request(`https://quickpay.test/api/guilds/${SERVER}/payouts`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), {
      params: Promise.resolve({ id: SERVER }),
    });
  return { post, changes };
}

test("a claim retried while Discord is busy answers 503 with a retry hint and changes nothing", async () => {
  const { post, changes } = await payoutsRoute(async () => ({ guild: null, unavailable: true }));
  for (const action of ["claim", "accept"]) {
    const response = await post({ action, confirm: true });
    assert.equal(response.status, 503, action);
    const body = await response.json();
    assert.equal(body.error, true);
    assert.match(body.message, /Discord did not confirm your server access just now/);
    assert.doesNotMatch(body.message, /Unknown server/);
  }
  assert.deepEqual(changes, []);

  const stranger = await payoutsRoute(async () => ({ guild: null, unavailable: false }));
  const refused = await stranger.post({ action: "claim", confirm: true });
  assert.equal(refused.status, 404);
  assert.equal((await refused.json()).message, "Unknown server");
});

async function legalClient() {
  return loadModule("src/lib/legal-client.js", {}, { CustomEvent: globalThis.CustomEvent ?? class extends Event {} });
}

const LEGAL_409 = () =>
  Response.json(
    { error: true, code: "legal_acceptance_required", message: "Accept the current terms to continue.", documents: [{ id: "terms", version: "2026-12-05" }] },
    { status: 409 }
  );

test("the first Use click continues the claim by itself once the terms are accepted, without a second click", async () => {
  const client = await legalClient();
  const sent = [];
  const replies = [LEGAL_409(), Response.json({ error: false, ownerId: "user_1" })];
  const request = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return replies.shift();
  };
  let asked = 0;
  const response = await client.legalFetch(`/api/guilds/${SERVER}/payouts`, { method: "POST", body: JSON.stringify({ action: "claim", confirm: true }) }, {
    request,
    ask: async (documents) => {
      asked += 1;
      assert.deepEqual(documents.map((d) => d.id), ["terms"]);
      return true;
    },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ownerId, "user_1");
  assert.equal(asked, 1);
  assert.deepEqual(sent, [{ action: "claim", confirm: true }, { action: "claim", confirm: true }]);
});

test("declined terms or a failing continuation leave the claim unsaved and report why", async () => {
  const client = await legalClient();
  let calls = 0;
  const declined = await client.legalFetch("/p", { method: "POST", body: "{}" }, {
    request: async () => {
      calls += 1;
      return LEGAL_409();
    },
    ask: async () => false,
  });
  assert.equal(declined.status, 409);
  assert.equal(calls, 1);

  const replies = [LEGAL_409(), Response.json({ error: true, message: "Discord did not confirm your server access just now. Wait a few seconds and try again." }, { status: 503 })];
  const busy = await client.legalFetch("/p", { method: "POST", body: "{}" }, { request: async () => replies.shift(), ask: async () => true });
  assert.equal(busy.status, 503);
  assert.match((await busy.json()).message, /Wait a few seconds/);
});

test("a dialog that resolves its acceptance twice still continues the claim only once", async () => {
  const client = await legalClient();
  const target = new EventTarget();
  target.addEventListener(client.LEGAL_ACCEPTANCE_EVENT, (event) => {
    event.preventDefault();
    event.detail.resolve(true);
    event.detail.resolve(true);
    event.detail.resolve(false);
  });
  const replies = [LEGAL_409(), Response.json({ error: false, ownerId: "user_1" }), Response.json({ error: false, ownerId: "user_1" })];
  let calls = 0;
  const response = await client.legalFetch("/p", { method: "POST", body: "{}" }, {
    request: async () => {
      calls += 1;
      return replies.shift();
    },
    ask: (documents) => client.requestLegalAcceptance(documents, target),
  });
  assert.equal(response.status, 200);
  assert.equal(calls, 2);
});
