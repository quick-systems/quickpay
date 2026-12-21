import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const callbackHandler = require(new URL("../node_modules/next-auth/core/lib/callback-handler.js", import.meta.url).pathname).default;

function linkingWorld({ users = [], accounts = [], sessions = [], credentials = [] } = {}) {
  const state = { users: users.map((u) => ({ ...u })), accounts: [...accounts], sessions: [...sessions], credentials: [...credentials] };
  let next = 0;
  const prisma = {
    account: {
      findUnique: async ({ where }) => {
        const key = where.provider_providerAccountId;
        const row = state.accounts.find((a) => a.provider === key.provider && a.providerAccountId === key.providerAccountId);
        if (!row) return null;
        const user = state.users.find((u) => u.id === row.userId);
        return { id: row.id, user: { deletedAt: user?.deletedAt ?? null, deletionRequestedAt: user?.deletionRequestedAt ?? null } };
      },
    },
    user: {
      findUnique: async ({ where }) => {
        const user = state.users.find((u) => u.id === where.id);
        if (!user) return null;
        const now = Date.now();
        return {
          image: user.image ?? null,
          deletedAt: user.deletedAt ?? null,
          deletionRequestedAt: user.deletionRequestedAt ?? null,
          accounts: state.accounts.filter((a) => a.userId === user.id).slice(0, 1),
          credentials: state.credentials.filter((c) => c.userId === user.id).slice(0, 1),
          sessions: state.sessions.filter((s) => s.userId === user.id && s.expires.getTime() > now).slice(0, 1),
        };
      },
    },
    $queryRaw: async (_strings, email) =>
      state.users.filter((u) => u.email.trim().toLowerCase() === email).slice(0, 2).map((u) => ({ id: u.id })),
  };
  const base = {
    getUser: async (id) => state.users.find((u) => u.id === id) ?? null,
    getUserByEmail: async (email) => state.users.find((u) => u.email === email) ?? null,
    getUserByAccount: async ({ provider, providerAccountId }) => {
      const row = state.accounts.find((a) => a.provider === provider && a.providerAccountId === providerAccountId);
      return row ? state.users.find((u) => u.id === row.userId) ?? null : null;
    },
    createUser: async (data) => {
      const user = { id: `user_new_${++next}`, ...data };
      state.users.push(user);
      return user;
    },
    linkAccount: async (account) => {
      state.accounts.push({ id: `acc_${++next}`, ...account });
      return account;
    },
    createSession: async (session) => {
      state.sessions.push(session);
      return session;
    },
    getSessionAndUser: async (sessionToken) => {
      const session = state.sessions.find((s) => s.sessionToken === sessionToken);
      if (!session) return null;
      return { session, user: state.users.find((u) => u.id === session.userId) };
    },
  };
  return { state, prisma, base };
}

async function loadAuth(world) {
  return loadModule("src/lib/auth.js", {
    "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
    "@next-auth/prisma-adapter": { PrismaAdapter: () => world.base },
    "@/lib/prisma": { prisma: world.prisma },
    "@/lib/discord-username": await loadModule("src/lib/discord-username.js"),
  }, { process: { env: {} }, BigInt });
}

function runCallback(auth, { sessionToken, providerAccountId, email }) {
  return callbackHandler({
    sessionToken,
    profile: { id: providerAccountId, email: email.toLowerCase(), name: "x" },
    account: { provider: "discord", type: "oauth", providerAccountId },
    options: {
      adapter: auth.authOptions.adapter,
      jwt: {},
      events: {},
      session: { strategy: "database", maxAge: 3600, generateSessionToken: () => `tok_${providerAccountId}_${Math.random()}` },
      provider: { allowDangerousEmailAccountLinking: true },
    },
  });
}

const hourAhead = () => new Date(Date.now() + 3600_000);

test("a Discord email that differs only by case cannot adopt an already linked user", async () => {
  const world = linkingWorld({
    users: [{ id: "victim", email: "owner@example.test" }],
    accounts: [{ id: "a1", provider: "discord", providerAccountId: "111", userId: "victim" }],
  });
  const auth = await loadAuth(world);
  const signIn = (id, profile) => auth.authOptions.callbacks.signIn({ account: { provider: "discord", providerAccountId: id }, profile });
  assert.equal(await signIn("222", { email: "Owner@Example.test", verified: true }), false);
  assert.equal(await signIn("222", { email: "  OWNER@example.test ", verified: true }), false);
  await assert.rejects(runCallback(auth, { providerAccountId: "222", email: "Owner@Example.test" }));
  assert.equal(world.state.accounts.filter((a) => a.userId === "victim").length, 1);
  assert.equal(world.state.sessions.length, 0);
});

test("a legacy row stored in mixed case is matched case-insensitively on both sides of the link", async () => {
  const world = linkingWorld({ users: [{ id: "legacy", email: "Legacy@Example.test" }] });
  const auth = await loadAuth(world);
  assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "333" }, { email: "legacy@example.test", verified: true }), true);
  const result = await runCallback(auth, { providerAccountId: "333", email: "legacy@example.test" });
  assert.equal(result.user.id, "legacy");
  assert.equal(world.state.users.length, 1);
});

test("two rows that differ only by case are never linked by email", async () => {
  const world = linkingWorld({ users: [{ id: "u1", email: "dup@example.test" }, { id: "u2", email: "DUP@example.test" }] });
  const auth = await loadAuth(world);
  assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "444" }, { email: "dup@example.test", verified: true }), false);
});

test("a signed-in session cannot link a second Discord identity to its user", async () => {
  const world = linkingWorld({
    users: [{ id: "victim", email: "owner@example.test" }],
    accounts: [{ id: "a1", provider: "discord", providerAccountId: "111", userId: "victim" }],
    sessions: [{ sessionToken: "stolen", userId: "victim", expires: hourAhead() }],
  });
  const auth = await loadAuth(world);
  assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "999" }, { email: "attacker@example.test", verified: true }), true);
  await assert.rejects(runCallback(auth, { sessionToken: "stolen", providerAccountId: "999", email: "attacker@example.test" }));
  assert.deepEqual(world.state.accounts.map((a) => a.providerAccountId), ["111"]);
  assert.equal(world.state.sessions.length, 1);

  await assert.rejects(auth.authOptions.adapter.linkAccount({ provider: "discord", providerAccountId: "999", userId: "victim" }));
  const fresh = await runCallback(auth, { providerAccountId: "999", email: "attacker@example.test" });
  assert.notEqual(fresh.user.id, "victim");
});

test("the account's own Discord identity still signs in while a session exists", async () => {
  const world = linkingWorld({
    users: [{ id: "victim", email: "owner@example.test" }],
    accounts: [{ id: "a1", provider: "discord", providerAccountId: "111", userId: "victim" }],
    sessions: [{ sessionToken: "mine", userId: "victim", expires: hourAhead() }],
  });
  const auth = await loadAuth(world);
  const result = await runCallback(auth, { sessionToken: "mine", providerAccountId: "111", email: "owner@example.test" });
  assert.equal(result.user.id, "victim");
});

test("email linking refuses a row that already has live sessions, plugin credentials or is closed", async () => {
  const cases = [
    { sessions: [{ sessionToken: "s", userId: "legacy", expires: hourAhead() }] },
    { credentials: [{ id: "c", userId: "legacy" }] },
    { closed: true },
  ];
  for (const { sessions = [], credentials = [], closed } of cases) {
    const world = linkingWorld({
      users: [{ id: "legacy", email: "legacy@example.test", deletedAt: closed ? new Date() : null }],
      sessions,
      credentials,
    });
    const auth = await loadAuth(world);
    assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "555" }, { email: "legacy@example.test", verified: true }), false);
    await assert.rejects(runCallback(auth, { providerAccountId: "555", email: "legacy@example.test" }));
  }
  const expired = linkingWorld({
    users: [{ id: "legacy", email: "legacy@example.test" }],
    sessions: [{ sessionToken: "old", userId: "legacy", expires: new Date(Date.now() - 1000) }],
  });
  const auth = await loadAuth(expired);
  assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "555" }, { email: "legacy@example.test", verified: true }), true);
  assert.equal(await auth.discordLinkAllowed({ provider: "discord", providerAccountId: "555" }, { email: "legacy@example.test", verified: false }), false);
});

test("a legacy row whose stored Discord avatar names another Discord id is never adopted by email", async () => {
  const avatar = (id) => `https://cdn.discordapp.com/avatars/${id}/a1b2c3.png`;
  const world = linkingWorld({
    users: [
      { id: "mine", email: "mine@example.test", image: avatar("111111") },
      { id: "taken", email: "taken@example.test", image: avatar("999999") },
      { id: "plain", email: "plain@example.test", image: "https://cdn.discordapp.com/embed/avatars/3.png" },
    ],
  });
  const auth = await loadAuth(world);
  const discord = (id) => ({ provider: "discord", providerAccountId: id });
  assert.equal(await auth.discordLinkAllowed(discord("111111"), { email: "mine@example.test", verified: true }), true);
  assert.equal(await auth.discordLinkAllowed(discord("111111"), { email: "taken@example.test", verified: true }), false);
  assert.equal(await auth.authOptions.callbacks.signIn({ account: discord("111111"), profile: { email: "taken@example.test", verified: true } }), false);
  assert.equal(await auth.discordLinkAllowed(discord("111111"), { email: "plain@example.test", verified: true }), true);

  await assert.rejects(runCallback(auth, { providerAccountId: "111111", email: "taken@example.test" }));
  assert.equal(world.state.accounts.length, 0);
  await assert.rejects(auth.authOptions.adapter.linkAccount({ provider: "discord", providerAccountId: "111111", userId: "taken" }));
  const result = await runCallback(auth, { providerAccountId: "111111", email: "mine@example.test" });
  assert.equal(result.user.id, "mine");
  assert.deepEqual(world.state.accounts.map((a) => a.userId), ["mine"]);
  assert.equal(auth.boundDiscordId(avatar("123456789012345678")), "123456789012345678");
  assert.equal(auth.boundDiscordId("https://cdn.discordapp.com.evil.test/avatars/1234567/x.png"), null);
});

test("each Discord sign-in keeps the account's current unique username, which NextAuth only passes on through the mapped profile", async () => {
  const writes = [];
  const prisma = {
    account: { updateMany: async () => ({ count: 1 }) },
    user: {
      updateMany: async (args) => (writes.push(["updateMany", args]), { count: 1 }),
      update: async (args) => (writes.push(["update", args]), {}),
    },
  };
  const auth = await loadModule("src/lib/auth.js", {
    "next-auth/providers/discord": { default: (options) => ({ id: "discord", options }) },
    "@next-auth/prisma-adapter": { PrismaAdapter: () => ({}) },
    "@/lib/prisma": { prisma },
    "@/lib/discord-username": await loadModule("src/lib/discord-username.js"),
  }, { process: { env: {} }, BigInt });

  const mapProfile = auth.authOptions.providers[0].options.profile;
  assert.equal(typeof mapProfile, "function", "the provider maps Discord's profile itself");
  const raw = { id: "80351110224678912", username: "NewName", global_name: "Nelly", discriminator: "0", avatar: "abc", email: "n@example.com", verified: true };
  const mapped = mapProfile(raw);
  assert.deepEqual(JSON.parse(JSON.stringify(mapped)), {
    id: "80351110224678912",
    name: "Nelly",
    email: "n@example.com",
    image: "https://cdn.discordapp.com/avatars/80351110224678912/abc.png",
    discordUsername: "newname",
  });

  const account = { provider: "discord", access_token: "t", expires_at: 1, scope: "identify", token_type: "bearer" };
  await auth.authOptions.events.signIn({ user: { id: "user_1", name: "Old" }, account, profile: mapped });
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    ["updateMany", { where: { discordUsername: "newname", id: { not: "user_1" } }, data: { discordUsername: null } }],
    ["update", { where: { id: "user_1" }, data: { image: mapped.image, name: "Nelly", discordUsername: "newname" } }],
  ]);

  writes.length = 0;
  const legacy = mapProfile({ ...raw, username: "Old", discriminator: "1234", global_name: null });
  assert.equal(legacy.discordUsername, null);
  await auth.authOptions.events.signIn({ user: { id: "user_1" }, account, profile: legacy });
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    ["update", { where: { id: "user_1" }, data: { image: mapped.image, name: "Old", discordUsername: null } }],
  ], "a legacy name#1234 account clears any username it had");
});
