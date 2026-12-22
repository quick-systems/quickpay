import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const HOUR = 60 * 60 * 1000;

async function lib(resolveTxt = async () => []) {
  return loadModule("src/lib/domain-verification.js", {
    "node:dns/promises": { resolveTxt },
    "node:crypto": await import("node:crypto"),
  }, { URL, Buffer });
}

test("the record names the domain's host and the website's token, and only a matching TXT value verifies it", async () => {
  const asked = [];
  let answer = [];
  const box = await lib(async (name) => {
    asked.push(name);
    if (answer instanceof Error) throw answer;
    return answer;
  });
  assert.deepEqual({ ...box.verificationRecord("https://shop.example.com", "tok") }, { type: "TXT", name: "_quickpay-verify.shop.example.com", value: "quickpay-verify=tok" });
  assert.equal(box.verificationRecord("https://pages-abc.invalid", "tok"), null, "a product-pages-only shop has nothing to prove");
  assert.equal(box.verificationRecord("http://localhost:3000", "tok"), null);

  answer = [["v=spf1 -all"], ["quickpay-verify=", "tok"]];
  assert.deepEqual({ ...(await box.checkDomainRecord("https://shop.example.com", "tok")) }, { ok: true }, "a value split in chunks still matches");
  answer = [["quickpay-verify=other"]];
  assert.deepEqual({ ...(await box.checkDomainRecord("https://shop.example.com", "tok")) }, { ok: false, reason: "mismatch" });
  answer = Object.assign(new Error("nope"), { code: "ENOTFOUND" });
  assert.equal((await box.checkDomainRecord("https://shop.example.com", "tok")).reason, "not_found");
  answer = Object.assign(new Error("timeout"), { code: "ETIMEOUT" });
  assert.equal((await box.checkDomainRecord("https://shop.example.com", "tok")).reason, "lookup_failed");
  assert.equal((await box.checkDomainRecord("https://shop.example.com", "")).reason, "not_verifiable");
  assert.deepEqual(asked, Array(4).fill("_quickpay-verify.shop.example.com"));
});

test("only product pages and local addresses start verified; a claim is taken over only when unverified past 48 hours", async () => {
  const box = await lib();
  assert.equal(box.verifiedFromStart("https://shop.example.com"), false);
  assert.equal(box.verifiedFromStart("https://pages-abc.invalid", true), true);
  for (const local of ["http://localhost:3000", "http://app.localhost", "http://127.0.0.1:8080"]) assert.equal(box.verifiedFromStart(local), true, local);
  assert.equal(box.verifiedFromStart("https://localhost.example.com"), false);

  const now = Date.now();
  const claim = (overrides) => ({ linkOnly: false, domainVerifiedAt: null, domainClaimedAt: new Date(now - 49 * HOUR), createdAt: new Date(now - 100 * HOUR), ...overrides });
  assert.equal(box.claimableDomain(claim({}), now), true);
  assert.equal(box.claimableDomain(claim({ domainClaimedAt: new Date(now - 47 * HOUR) }), now), false, "within the grace period");
  assert.equal(box.claimableDomain(claim({ domainVerifiedAt: new Date(0) }), now), false, "verified");
  assert.equal(box.claimableDomain(claim({ linkOnly: true }), now), false);
  assert.equal(box.claimableDomain(claim({ domainClaimedAt: null, createdAt: new Date(now - HOUR) }), now), false, "falls back to createdAt");
});

// The website routes over an in-memory table, with two accounts.
async function routes({ websites = [], resolveTxt = async () => [] } = {}) {
  const rows = websites.map((row) => ({ linkOnly: false, domainToken: null, domainVerifiedAt: null, domainClaimedAt: null, createdAt: new Date(), ...row }));
  let user = "user_a";
  let sequence = 0;
  const pick = (row, select) => (row ? (select ? Object.fromEntries(Object.keys(select).map((key) => [key, row[key] ?? null])) : { ...row }) : null);
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
  const website = {
    findUnique: async ({ where, select }) => pick(rows.find((row) => matches(row, where)), select),
    findFirst: async ({ where, select }) => pick(rows.find((row) => matches(row, where)), select),
    create: async ({ data, select }) => {
      if (rows.some((row) => row.domain === data.domain)) throw Object.assign(new Error("unique"), { code: "P2002" });
      const row = { id: `web_${++sequence}`, createdAt: new Date(), linkOnly: false, ...data };
      rows.push(row);
      return pick(row, select);
    },
    update: async ({ where, data, select }) => {
      const row = rows.find((candidate) => candidate.id === where.id);
      Object.assign(row, data);
      return pick(row, select);
    },
    updateMany: async ({ where, data }) => {
      const hits = rows.filter((row) => matches(row, where));
      for (const row of hits) Object.assign(row, data);
      return { count: hits.length };
    },
  };
  // Network, so the plan's website limit never decides these domain tests (tests/plan-limits.test.mjs covers it).
  const prisma = {
    website: { ...website, count: async ({ where }) => rows.filter((row) => row.ownerId === where.ownerId).length },
    user: { updateMany: async () => ({ count: 1 }), findUnique: async ({ where }) => ({ id: where.id, accountType: "NETWORK" }) },
    $transaction: async (fn) => fn(prisma),
  };
  const domain = await lib(resolveTxt);
  const api = { ok: (data, init) => Response.json({ error: false, ...data }, init), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) };
  const workspace = {
    apiOwner: async () => ({ userId: user, sellerId: user }),
    apiWorkspace: async () => ({ sellerId: user }),
  };
  const create = await loadModule("src/app/api/websites/route.js", {
    "@/lib/workspace": workspace,
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/origin": await loadModule("src/lib/origin.js", {}, { URL }),
    "@/lib/website-name": { websiteName: (value) => ({ value: value ?? null }) },
    "@/lib/product-pages": { linkOnlyDomain: (random) => `https://pages-${random}.invalid` },
    "@/lib/legal": { legalGate: async () => null, SELLER_DOCUMENTS: [] },
    "@/lib/session": { getSession: async () => ({ user: { id: user } }) },
    "@/lib/stored-secret": { sealSecret: (kind, id, value) => value },
    "@/lib/domain-verification": domain,
    crypto: { default: await import("node:crypto") },
  }, { URL, Buffer });
  const edit = await loadModule("src/app/api/websites/[id]/route.js", {
    "@/lib/workspace": workspace,
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/origin": await loadModule("src/lib/origin.js", {}, { URL }),
    "@/lib/deliver-webhook": { webhookTarget: () => null },
    "@/lib/website-name": { websiteName: (value) => ({ value }) },
    "@/lib/stripe": { getStripe: () => null, isStripeConfigured: () => false },
    "@/lib/website-checkouts": { expireWebsiteCheckouts: async () => ({}) },
    "@/lib/domain-verification": domain,
  }, { URL });
  const verify = await loadModule("src/app/api/websites/[id]/domain/route.js", {
    "@/lib/workspace": workspace,
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/domain-verification": domain,
  });
  const json = async (response) => ({ status: response.status, ...(await response.json()) });
  return {
    rows,
    as: (id) => (user = id),
    add: async (domainName) => json(await create.POST(new Request("https://quickpay.test/api/websites", { method: "POST", body: JSON.stringify({ domain: domainName }) }))),
    move: async (id, domainName) => json(await edit.PATCH(new Request("https://quickpay.test", { method: "PATCH", body: JSON.stringify({ domain: domainName }) }), { params: Promise.resolve({ id }) })),
    check: async (id) => json(await verify.POST(new Request("https://quickpay.test", { method: "POST" }), { params: Promise.resolve({ id }) })),
    record: async (id) => json(await verify.GET(new Request("https://quickpay.test"), { params: Promise.resolve({ id }) })),
  };
}

test("a new website starts unverified with its own token, and only its TXT record verifies it", async () => {
  const dns = new Map();
  const w = await routes({ resolveTxt: async (name) => dns.get(name) ?? [] });
  const added = await w.add("https://shop.example.com");
  assert.equal(added.status, 201);
  const row = w.rows[0];
  assert.equal(row.domainVerifiedAt, null);
  assert.ok(row.domainToken && row.domainClaimedAt);

  const shown = await w.record(row.id);
  assert.equal(shown.verified, false);
  assert.equal(shown.record.name, "_quickpay-verify.shop.example.com");

  dns.set(shown.record.name, [["quickpay-verify=someone-elses-token"]]);
  const wrong = await w.check(row.id);
  assert.equal(wrong.verified, false);
  assert.equal(wrong.reason, "mismatch");

  dns.set(shown.record.name, [[shown.record.value]]);
  const right = await w.check(row.id);
  assert.equal(right.verified, true);
  assert.ok(row.domainVerifiedAt);

  // A later failed check (DNS moved) never takes verification away.
  dns.clear();
  assert.equal((await w.check(row.id)).verified, true);

  w.as("user_b");
  assert.equal((await w.check(row.id)).status, 404, "another account cannot check or read it");
  assert.equal((await w.record(row.id)).status, 404);
});

test("changing the domain needs a new proof with a new token", async () => {
  const w = await routes({ websites: [{ id: "web_a", ownerId: "user_a", domain: "https://shop.example.com", domainToken: "old", domainVerifiedAt: new Date(0) }] });
  assert.equal((await w.move("web_a", "https://other.example.com")).status, 200);
  const row = w.rows[0];
  assert.equal(row.domain, "https://other.example.com");
  assert.equal(row.domainVerifiedAt, null);
  assert.notEqual(row.domainToken, "old");
  assert.equal((await w.move("web_a", "http://localhost:3000")).status, 200);
  assert.ok(row.domainVerifiedAt, "a local address needs no record");
});

test("one domain per account: verified or recent claims stay, an unverified claim past 48 hours is taken over", async () => {
  const old = new Date(Date.now() - 72 * HOUR);
  const w = await routes({
    websites: [
      { id: "web_verified", ownerId: "user_a", domain: "https://verified.example.com", domainVerifiedAt: new Date(0), domainClaimedAt: old, createdAt: old },
      { id: "web_recent", ownerId: "user_a", domain: "https://recent.example.com", domainClaimedAt: new Date(), createdAt: old },
      { id: "web_stale", ownerId: "user_a", domain: "https://stale.example.com", domainClaimedAt: old, createdAt: old },
      { id: "web_b", ownerId: "user_b", domain: "https://b.example.com", domainVerifiedAt: new Date(0) },
    ],
  });
  w.as("user_b");
  assert.equal((await w.add("https://verified.example.com")).status, 409);
  assert.equal((await w.add("https://recent.example.com")).status, 409);
  assert.equal((await w.move("web_b", "https://verified.example.com")).status, 409, "nor by changing an address");

  const taken = await w.add("https://stale.example.com");
  assert.equal(taken.status, 201);
  const stale = w.rows.find((row) => row.id === "web_stale");
  assert.match(stale.domain, /^https:\/\/released-[0-9a-f]{16}\.invalid$/);
  assert.equal(w.rows.find((row) => row.domain === "https://stale.example.com").ownerId, "user_b");
  assert.equal(w.rows.find((row) => row.domain === "https://stale.example.com").domainVerifiedAt, null, "the new claim proves it too");

  w.as("user_a");
  assert.equal((await w.add("https://verified.example.com")).status, 409, "the owner adding it twice");
});

test("only product pages and verified websites count as verified", async () => {
  const box = await lib();
  assert.equal(box.domainVerified({ linkOnly: false, domainVerifiedAt: null }), false);
  assert.equal(box.domainVerified({ linkOnly: false, domainVerifiedAt: new Date() }), true);
  assert.equal(box.domainVerified({ linkOnly: true, domainVerifiedAt: null }), true);
});
