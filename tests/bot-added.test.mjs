import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const ENV = { NEXTAUTH_SECRET: "test-secret-for-the-invite-state-0123456789" };
const GUILD = "123456789012345678";
const OTHER = "876543210987654321";

const inviteState = () => loadModule("src/lib/bot-invite-state.js", { "node:crypto": crypto }, { process: { env: ENV }, Buffer, Date });

test("an add-the-bot state is signed for one user and one server, and expires", async () => {
  const lib = await inviteState();
  const now = Date.now();
  const state = lib.inviteState(GUILD, "user_1", now);
  assert.match(state, new RegExp(`^${GUILD}\\.[0-9a-z]+\\.[A-Za-z0-9_-]{32}$`));
  assert.equal(lib.checkInviteState(state, "user_1", now), GUILD);
  assert.equal(lib.checkInviteState(state, "user_2", now), null, "another user");
  assert.equal(lib.checkInviteState(state.replace(GUILD, OTHER), "user_1", now), null, "another server");
  assert.equal(lib.checkInviteState(`${state.slice(0, -1)}${state.endsWith("A") ? "B" : "A"}`, "user_1", now), null, "a changed signature");
  assert.equal(lib.checkInviteState(GUILD, "user_1", now), null, "the bare server id the old links carried");
  assert.equal(lib.checkInviteState(state, "user_1", now + lib.INVITE_STATE_TTL_MS + 1000), null, "expired");
  assert.equal(lib.checkInviteState(state, "user_1", now, { NEXTAUTH_SECRET: "another-secret-entirely-0123456789" }), null);
  assert.equal(lib.inviteState(GUILD, "user_1", now, {}), null, "no key, no state");
  assert.equal(lib.checkInviteState(state, "user_1", now, {}), null);
});

async function addedPage({ userId = "user_1", manageable = [{ id: GUILD, name: "Guild" }], limiter } = {}) {
  const writes = [];
  const lookups = [];
  const counts = new Map();
  const rateLimit = limiter ?? (async (key, { limit }) => {
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { ok: counts.get(key) <= limit };
  });
  const page = await loadModule("src/app/dash/guilds/added/page.js", {
    "next/navigation": { redirect: (to) => { throw Object.assign(new Error("redirect"), { to }); } },
    "@/lib/prisma": { prisma: { guild: { upsert: async (args) => (writes.push(args), { setupCompleted: false }) } } },
    "@/lib/workspace": { requireOwnWorkspace: async () => ({ id: userId }) },
    "@/lib/discord": { getManageableGuilds: async (id) => (lookups.push(id), { guilds: manageable }) },
    "@/lib/bot-invite-state": await inviteState(),
    "@/lib/rate-limit": { rateLimit },
  }, { process: { env: ENV } });
  const visit = async (query) => {
    try {
      await page.default({ searchParams: Promise.resolve(query) });
    } catch (error) {
      if (error.to) return error.to;
      throw error;
    }
    throw new Error("the page always redirects");
  };
  return { visit, writes, lookups };
}

test("Discord's return with this user's signed state marks the server as having the bot", async () => {
  const { visit, writes } = await addedPage();
  const state = (await inviteState()).inviteState(GUILD, "user_1");
  assert.equal(await visit({ state, guild_id: GUILD, code: "abc", permissions: "268435456" }), `/dash/guilds/${GUILD}/welcome`);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].where.id, GUILD);
  assert.equal(writes[0].update.botAdded, true);
});

test("a made-up or foreign return link changes nothing and only leads to the server's page", async () => {
  const { visit, writes } = await addedPage();
  const lib = await inviteState();
  const cases = [
    [{ state: GUILD, guild_id: GUILD }, `/dash/guilds/${GUILD}`],
    [{ guild_id: GUILD }, `/dash/guilds/${GUILD}`],
    [{ state: lib.inviteState(GUILD, "user_attacker"), guild_id: GUILD }, `/dash/guilds/${GUILD}`],
    [{ state: lib.inviteState(OTHER, "user_1"), guild_id: GUILD }, `/dash/guilds/${GUILD}`],
    // A cancelled authorisation comes back with an error and no guild_id.
    [{ state: lib.inviteState(GUILD, "user_1"), error: "access_denied" }, "/dash"],
    [{ state: lib.inviteState(GUILD, "user_1"), guild_id: "../../admin" }, "/dash"],
    [{}, "/dash"],
  ];
  for (const [query, target] of cases) assert.equal(await visit(query), target, JSON.stringify(query));
  assert.equal(writes.length, 0);

  // A valid state for a server the user no longer manages writes nothing either.
  const lost = await addedPage({ manageable: [] });
  assert.equal(await lost.visit({ state: lib.inviteState(GUILD, "user_1"), guild_id: GUILD }), "/dash");
  assert.equal(lost.writes.length, 0);
});

test("add-the-bot links carry the signed state, and without a key no state the return page would accept", async () => {
  const discordWith = async (env) =>
    loadModule("src/lib/discord.js", {
      "node:crypto": crypto,
      "@/lib/prisma": { prisma: {} },
      "@/lib/bot-invite-state": await loadModule("src/lib/bot-invite-state.js", { "node:crypto": crypto }, { process: { env }, Buffer, Date }),
    }, { process: { env }, URLSearchParams, BigInt });
  const lib = await inviteState();
  const url = new URL((await discordWith(ENV)).botInviteUrl(GUILD, "https://quickpay.test/dash/guilds/added", "user_1"));
  assert.equal(url.searchParams.get("redirect_uri"), "https://quickpay.test/dash/guilds/added");
  assert.equal(url.searchParams.get("guild_id"), GUILD);
  assert.equal(lib.checkInviteState(url.searchParams.get("state"), "user_1"), GUILD);
  assert.equal(new URL((await discordWith(ENV)).botInviteUrl(GUILD)).searchParams.has("state"), false);
  const keyless = new URL((await discordWith({})).botInviteUrl(GUILD, "https://quickpay.test/dash/guilds/added", "user_1"));
  assert.equal(keyless.searchParams.has("state"), false);
});

test("a second return with the same state only repeats the same answer", async () => {
  const { visit, writes } = await addedPage();
  const state = (await inviteState()).inviteState(GUILD, "user_1");
  const first = await visit({ state, guild_id: GUILD });
  const again = await visit({ state, guild_id: GUILD });
  assert.equal(again, first);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], writes[0], "the same idempotent upsert, nothing else");
});

test("returns are limited per account, valid or not, and past the limit nothing is looked up or written", async () => {
  const { visit, writes, lookups } = await addedPage();
  const lib = await inviteState();
  for (let i = 0; i < 20; i++) assert.equal(await visit({ state: lib.inviteState(GUILD, "user_attacker"), guild_id: GUILD }), `/dash/guilds/${GUILD}`);
  assert.equal(await visit({ state: lib.inviteState(GUILD, "user_1"), guild_id: GUILD }), "/dash", "even a valid state, once over the limit");
  assert.equal(writes.length, 0);
  assert.equal(lookups.length, 0);

  // When the limiter cannot answer, the page refuses rather than calling Discord.
  const down = await addedPage({ limiter: async () => ({ ok: false, retryAfter: 60 }) });
  assert.equal(await down.visit({ state: lib.inviteState(GUILD, "user_1"), guild_id: GUILD }), "/dash");
  assert.equal(down.writes.length + down.lookups.length, 0);
});
