import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

// Server 1 has its payouts on the owner's account; "manager" holds Manage Server in Discord but is not the owner.
// Server 2 has no payouts owner yet, so its Discord owner counts as the owner.
const GUILDS = {
  g1: { ownerId: "owner", botAdded: true, discordOwner: "owner" },
  g2: { ownerId: null, botAdded: true, discordOwner: "discord_owner" },
};
const MANAGERS = { owner: ["g1"], manager: ["g1", "g2"], discord_owner: ["g2"], stranger: [] };

async function world(userId) {
  const codes = [
    { id: "c1", productId: "p1", code: "UNSOLD-AAAA-1111", saleId: null, reservedUntil: null, createdAt: new Date() },
    { id: "c2", productId: "p1", code: "SOLD-BBBB-2222", saleId: "s1", soldAt: new Date(), createdAt: new Date() },
    { id: "c3", productId: "p2", code: "UNSOLD-CCCC-3333", saleId: null, reservedUntil: null, createdAt: new Date() },
  ];
  const products = { p1: { id: "p1", guildId: "g1" }, p2: { id: "p2", guildId: "g2" } };
  const matches = (row, where) =>
    row.productId === (where.productId ?? row.productId) &&
    (where.saleId === null ? row.saleId === null : where.saleId?.not === null ? row.saleId !== null : true) &&
    (where.id === undefined || row.id === where.id);
  const prisma = {
    guildProduct: { findUnique: async ({ where }) => products[where.id] ?? null },
    guild: {
      findUnique: async ({ where }) => {
        const guild = GUILDS[where.id];
        return guild ? { id: where.id, botAdded: guild.botAdded, ownerId: guild.ownerId, pendingOwnerId: null, pendingOwnerAt: null } : null;
      },
    },
    productCode: {
      findMany: async ({ where, select }) => codes.filter((row) => matches(row, where)).map((row) => Object.fromEntries(Object.keys(select).map((key) => [key, row[key] ?? null]))),
      findUnique: async ({ where }) => {
        const row = codes.find((candidate) => candidate.id === where.id);
        return row ? { id: row.id, saleId: row.saleId, product: { guildId: products[row.productId].guildId } } : null;
      },
      deleteMany: async ({ where }) => {
        const index = codes.findIndex((row) => row.id === where.id && row.saleId === null);
        if (index < 0) return { count: 0 };
        codes.splice(index, 1);
        return { count: 1 };
      },
    },
  };
  const discord = {
    getManageableGuilds: async (id) => ({
      guilds: (MANAGERS[id] ?? []).map((guildId) => ({ id: guildId, name: guildId, owner: GUILDS[guildId].discordOwner === id })),
    }),
  };
  const guilds = await loadModule("src/lib/guilds.js", {
    "@/lib/prisma": { prisma },
    "@/lib/discord": discord,
    "@/lib/stripe-connect": { getAccountStatus: async () => null },
    "@/lib/stripe": { isStripeConfigured: () => false },
  });
  const common = {
    "@/lib/session": { getSession: async () => ({ user: { id: userId } }) },
    "@/lib/prisma": { prisma },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/guilds": guilds,
  };
  const list = await loadModule("src/app/api/products/[id]/codes/route.js", {
    ...common,
    "@/lib/product-codes": {
      codeStock: async (ids) => new Map(ids.map((id) => [id, { available: codes.filter((row) => row.productId === id && !row.saleId).length, reserved: 0 }])),
      parseCodes: () => ({ codes: [], tooLong: 0 }),
      fulfilWaitingSales: async () => 0,
      MAX_CODES_PER_UPLOAD: 1000,
      MAX_CODE_LENGTH: 500,
    },
  });
  const remove = await loadModule("src/app/api/product-codes/[id]/route.js", common);
  return {
    codes,
    get: async (productId) => {
      const response = await list.GET(new Request("https://quickpay.test"), { params: Promise.resolve({ id: productId }) });
      return { status: response.status, body: await response.json() };
    },
    del: async (codeId) => (await remove.DELETE(new Request("https://quickpay.test", { method: "DELETE" }), { params: Promise.resolve({ id: codeId }) })).status,
  };
}

test("the owner sees the unsold codes; another manager of the server sees only how many there are", async () => {
  const owner = await world("owner");
  const own = await owner.get("p1");
  assert.equal(own.status, 200);
  assert.equal(own.body.canSeeCodes, true);
  assert.deepEqual(own.body.unsold.map((code) => code.code), ["UNSOLD-AAAA-1111"]);

  const manager = await world("manager");
  const seen = await manager.get("p1");
  assert.equal(seen.status, 200);
  assert.equal(seen.body.canSeeCodes, false);
  assert.deepEqual(seen.body.unsold, []);
  assert.equal(seen.body.stock.available, 1, "the count is still there");
  const text = JSON.stringify(seen.body);
  assert.ok(!text.includes("UNSOLD-AAAA-1111"), "no unsold code in the response");
  assert.ok(!text.includes("SOLD-BBBB-2222"), "sold codes stay masked");
});

test("a server with no payouts owner yet shows its codes to its Discord owner only", async () => {
  assert.equal((await (await world("discord_owner")).get("p2")).body.canSeeCodes, true);
  const manager = await (await world("manager")).get("p2");
  assert.equal(manager.body.canSeeCodes, false);
  assert.ok(!JSON.stringify(manager.body).includes("UNSOLD-CCCC-3333"));
});

test("only someone who can see the unsold codes can delete one, and nobody outside the server reaches them", async () => {
  const manager = await world("manager");
  assert.equal(await manager.del("c1"), 404);
  assert.equal(manager.codes.length, 3);

  const stranger = await world("stranger");
  assert.equal((await stranger.get("p1")).status, 404);
  assert.equal(await stranger.del("c1"), 404);

  const owner = await world("owner");
  assert.equal(await owner.del("c1"), 200);
  assert.equal(await owner.del("c2"), 409, "a sold code stays with its order");
});
