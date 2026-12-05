import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

async function discordWith(responses) {
  let now = Date.UTC(2026, 10, 1);
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const fetched = [];
  const account = { id: "acc", access_token: "tok", refresh_token: null, expires_at: Math.floor(now / 1000) + 7 * 86400, scope: "identify email guilds" };
  const discord = await loadModule("src/lib/discord.js", {
    "node:crypto": await import("node:crypto"),
    "@/lib/prisma": { prisma: { account: { findFirst: async () => account, update: async () => account } } },
  }, {
    Date: Clock,
    BigInt,
    URLSearchParams,
    process: { env: {} },
    fetch: async (url, init) => {
      fetched.push(init);
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return new Response(JSON.stringify(next.body), { status: next.status });
    },
  });
  return { discord, fetched, advance: (ms) => { now += ms; } };
}

const managerList = [{ id: "g1", name: "Shop", owner: false, permissions: String(1n << 5n) }];

test("a cached manager list is never served past its age bound after Discord refuses the token", async () => {
  const { discord, fetched, advance } = await discordWith([
    { status: 200, body: managerList },
    { status: 401, body: { message: "401: Unauthorized" } },
    { status: 401, body: { message: "401: Unauthorized" } },
  ]);
  assert.deepEqual([...(await discord.getManageableGuilds("user_1")).guilds.map((g) => g.id)], ["g1"]);
  advance(30_000);
  assert.deepEqual([...(await discord.getManageableGuilds("user_1")).guilds.map((g) => g.id)], ["g1"]);
  assert.equal(fetched.length, 1);
  advance(discord.GUILD_LIST_MAX_AGE_MS);
  const revoked = await discord.getManageableGuilds("user_1");
  assert.equal(revoked.guilds.length, 0);
  assert.equal(revoked.reauthorise, true);
  const again = await discord.getManageableGuilds("user_1");
  assert.equal(again.guilds.length, 0);
  assert.equal(fetched.length, 3);
  assert.ok(fetched.every((init) => init.cache === "no-store" && !init.next));
});

test("a failed refresh drops the cached list and a fresh check always asks Discord", async () => {
  const { discord, fetched, advance } = await discordWith([
    { status: 200, body: managerList },
    { status: 200, body: [] },
    new Error("network down"),
    { status: 200, body: managerList },
  ]);
  assert.equal((await discord.getManageableGuilds("user_1")).guilds.length, 1);
  assert.equal((await discord.getManageableGuilds("user_1", { fresh: true })).guilds.length, 0);
  advance(discord.GUILD_LIST_MAX_AGE_MS + 1);
  assert.equal((await discord.getManageableGuilds("user_1")).guilds.length, 0);
  assert.equal((await discord.getManageableGuilds("user_1")).guilds.length, 1);
  assert.equal(fetched.length, 4);
});
