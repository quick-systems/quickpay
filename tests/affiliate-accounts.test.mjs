import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule, ownerWorkspace } from "./helpers.mjs";

const json = (body, init = {}) => Response.json(body, init);
const api = { ok: (data, init) => json({ error: false, ...data }, init), fail: (message, status = 400) => json({ error: true, message }, { status }) };

function world() {
  const users = [
    // Adding affiliates needs a plan with affiliates (Pro or Network).
    { id: "seller_a", email: "seller@example.test", deletedAt: null, deletionRequestedAt: null, accountType: "PRO" },
    { id: "someone", email: "Some.One@example.test", deletedAt: null, deletionRequestedAt: null },
  ];
  const affiliates = [];
  const lookups = [];
  const prisma = {
    user: {
      findUnique: async ({ where }) => users.find((user) => user.id === where.id) ?? null,
      findFirst: async ({ where }) => {
        lookups.push(where);
        return null;
      },
    },
    affiliate: {
      count: async ({ where }) => affiliates.filter((row) => row.sellerId === where.sellerId).length,
      findFirst: async ({ where }) =>
        affiliates.find((row) => row.sellerId === where.sellerId && (where.code === undefined || row.code === where.code) && (where.id === undefined || row.id === where.id)) ?? null,
      create: async ({ data }) => {
        const row = { id: `aff_${affiliates.length + 1}`, active: true, createdAt: new Date(), ...data };
        affiliates.push(row);
        return row;
      },
      update: async ({ where, data }) => Object.assign(affiliates.find((row) => row.id === where.id), data),
      updateMany: async ({ where, data }) => {
        const hits = affiliates.filter((row) => row.userId === where.userId && row.email === where.email && row.sellerId !== where.sellerId.not);
        for (const row of hits) Object.assign(row, data);
        return { count: hits.length };
      },
    },
  };
  return { users, affiliates, lookups, prisma };
}

async function routes(prisma) {
  const accounts = await loadModule("src/lib/affiliate-accounts.js", { "@/lib/prisma": { prisma } });
  const deps = { "@/lib/workspace": ownerWorkspace("seller_a"), "@/lib/prisma": { prisma }, "@/lib/api": api, "@/lib/affiliate-accounts": accounts };
  const create = await loadModule("src/app/api/affiliates/route.js", deps);
  const edit = await loadModule("src/app/api/affiliates/[id]/route.js", deps);
  return {
    accounts,
    post: async (body) => (await create.POST(new Request("http://localhost/api/affiliates", { method: "POST", body: JSON.stringify(body) }))).json(),
    patch: async (id, body) =>
      (await edit.PATCH(new Request(`http://localhost/api/affiliates/${id}`, { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) })).json(),
  };
}

test("adding or editing an affiliate never tells the seller whether an email has an account", async () => {
  const { affiliates, lookups, prisma, users } = world();
  const { accounts, post, patch } = await routes(prisma);

  const added = await post({ name: "Some One", code: "SOMEONE", commissionPercent: 5, email: "some.one@example.test" });
  const other = await post({ name: "Nobody", code: "NOBODY", commissionPercent: 5, email: "nobody@example.test" });
  assert.equal(added.affiliate.linked, false);
  assert.equal(other.affiliate.linked, false);
  const swept = [];
  for (const email of ["a@example.test", "SOME.ONE@example.test", "b@example.test"]) swept.push((await patch(other.affiliate.id, { email })).affiliate.linked);
  assert.deepEqual(swept, [false, false, false]);
  assert.equal(lookups.length, 0, "no account is looked up by email");
  assert.ok(affiliates.every((row) => row.userId === null), "nobody's account is attached to the program");

  // The owner of the address is linked when they open their own page.
  assert.equal(await accounts.claimAffiliateInvites({ id: "someone", email: users[1].email }), 1);
  assert.equal(affiliates.find((row) => row.code === "SOMEONE").userId, "someone");
  assert.equal((await patch(affiliates.find((row) => row.code === "SOMEONE").id, { email: "new@example.test" })).affiliate.linked, false, "a changed address unlinks the old account");
});
