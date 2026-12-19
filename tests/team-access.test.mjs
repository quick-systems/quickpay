import assert from "node:assert/strict";
import crypto, { randomBytes } from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const team = await loadModule("src/lib/team.js", { "node:crypto": crypto });
const plain = (value) => JSON.parse(JSON.stringify(value));
const json = (body, init = {}) => Response.json(body, init);
const api = { ok: (data, init) => json({ error: false, ...data }, init), fail: (message, status = 400) => json({ error: true, message }, { status }) };

test("each role allows only its own actions, and team management stays with the owner", () => {
  const allowed = (role) => plain(team.PERMISSIONS.filter((permission) => team.can(role, permission)));
  assert.deepEqual(allowed("viewer"), ["sales.view", "sales.export", "affiliates.view"]);
  assert.deepEqual(allowed("support"), ["sales.view", "sales.redeliver", "affiliates.view", "webhooks.view", "webhooks.retry"]);
  assert.deepEqual(allowed("developer"), ["sales.view", "websites.manage", "webhooks.view", "webhooks.retry"]);
  assert.deepEqual(allowed("admin"), plain(team.PERMISSIONS));
  for (const role of team.TEAM_ROLES) assert.equal(team.permissionsOf(role).includes("team.manage"), false, role);
  assert.ok(team.permissionsOf("owner").includes("team.manage"));
  assert.equal(team.can("viewer", "sales.refund"), false);
  assert.equal(team.can("support", "sales.refund"), false);
  assert.equal(team.can("made-up", "sales.view"), false);
  assert.equal(team.can("viewer", "team.manage"), false);
});

test("an invitation can be used once, before it expires, by the account it names", async () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const invite = { sellerId: "seller", discordUsername: null, expiresAt: new Date("2026-12-26T12:00:00Z"), acceptedAt: null, revokedAt: null };
  const user = { id: "member", discordUsername: "Mia" };
  assert.equal(team.inviteProblem(invite, user, now), null);
  assert.equal(team.inviteProblem(null, user, now), "unknown");
  // Sign-in keeps the username an invitation is compared with: lowercase, and none for legacy name#1234 accounts.
  const { uniqueDiscordUsername } = await loadModule("src/lib/discord-username.js");
  assert.equal(uniqueDiscordUsername({ username: "Mia", discriminator: "0" }), "mia");
  assert.equal(uniqueDiscordUsername({ username: "mia" }), "mia");
  assert.equal(uniqueDiscordUsername({ username: "mia", discriminator: "1234" }), null);
  assert.equal(uniqueDiscordUsername({}), null);
  assert.equal(team.inviteProblem({ ...invite, revokedAt: now }, user, now), "revoked");
  assert.equal(team.inviteProblem({ ...invite, acceptedAt: now }, user, now), "used");
  assert.equal(team.inviteProblem({ ...invite, expiresAt: now }, user, now), "expired");
  assert.equal(team.inviteProblem(invite, { id: "seller" }, now), "own");
  assert.equal(team.inviteProblem({ ...invite, discordUsername: "mia" }, user, now), null, "usernames compare without case");
  assert.equal(team.inviteProblem({ ...invite, discordUsername: "someone" }, user, now), "username");
  // Tokens are random, long, and only their hash is stored.
  const { token, tokenHash } = team.newInviteToken();
  assert.ok(team.looksLikeInviteToken(token));
  assert.equal(tokenHash, team.hashInviteToken(token));
  assert.notEqual(tokenHash, token);
  assert.equal(team.looksLikeInviteToken("short"), false);
  assert.equal(team.inviteUsername("@Some.User").value, "some.user");
  assert.ok(team.inviteUsername("no spaces allowed").error);
});

test("seats follow the plan: the oldest members keep access, newer ones pause", () => {
  const members = ["m1", "m2", "m3", "m4"].map((id, index) => ({ id, createdAt: new Date(Date.UTC(2026, 0, index + 1)) }));
  const pro = team.seatState(members, { accountType: "PRO" });
  assert.deepEqual([...pro.active], ["m1", "m2", "m3"]);
  assert.deepEqual([...pro.paused], ["m4"]);
  assert.equal(team.seatState(members, { accountType: "BASIC" }).active.size, 0);
  assert.equal(team.seatState(members, { accountType: "NETWORK" }).paused.size, 0);
  // A grant counts like a paid plan.
  assert.equal(team.seatState(members, { accountType: "BASIC", grantedPlan: "PRO", grantedPlanUntil: null }).active.size, 3);
});

function fakeDb({ members = [], sellers = {} } = {}) {
  return {
    teamMember: {
      findUnique: async ({ where }) => {
        const { sellerId, userId } = where.sellerId_userId;
        const row = members.find((member) => member.sellerId === sellerId && member.userId === userId);
        return row ? { ...row, seller: sellers[sellerId] } : null;
      },
      findMany: async ({ where }) => members.filter((member) => member.sellerId === where.sellerId),
    },
  };
}

test("a workspace cookie alone opens nothing: membership, the seller and the seats are checked every time", async () => {
  const sellers = {
    seller_pro: { name: "Pro Shop", deletedAt: null, accountType: "PRO" },
    seller_gone: { name: "Gone", deletedAt: new Date(), accountType: "PRO" },
    seller_free: { name: "Free Shop", deletedAt: null, accountType: "BASIC" },
  };
  const members = [
    { id: "tm1", sellerId: "seller_pro", userId: "mia", role: "support", createdAt: new Date("2026-01-01") },
    { id: "tm2", sellerId: "seller_gone", userId: "mia", role: "admin", createdAt: new Date("2026-01-01") },
    { id: "tm3", sellerId: "seller_free", userId: "mia", role: "admin", createdAt: new Date("2026-01-01") },
  ];
  const db = fakeDb({ members, sellers });
  assert.deepEqual(plain(await team.resolveWorkspace(db, "mia", null)), { sellerId: "mia", role: "owner", own: true, sellerName: null });
  assert.deepEqual(plain(await team.resolveWorkspace(db, "mia", "seller_pro")), { sellerId: "seller_pro", role: "support", own: false, sellerName: "Pro Shop" });
  // Someone else's account id in the cookie (IDOR attempt): back to their own account.
  assert.equal((await team.resolveWorkspace(db, "eve", "seller_pro")).own, true);
  assert.equal((await team.resolveWorkspace(db, "mia", "seller_unknown")).own, true);
  assert.equal((await team.resolveWorkspace(db, "mia", "seller_gone")).own, true, "a deleted seller's team is closed");
  const paused = await team.resolveWorkspace(db, "mia", "seller_free");
  assert.equal(paused.own, true, "a plan without seats pauses the member");
  assert.equal(paused.paused.sellerId, "seller_free");
});

async function workspaceModule({ userId, cookie, db }) {
  const redirects = [];
  const lib = await loadModule("src/lib/workspace.js", {
    "next/headers": { cookies: async () => ({ get: (name) => (name === team.WORKSPACE_COOKIE && cookie ? { value: cookie } : undefined) }) },
    "next/navigation": {
      redirect: (to) => {
        redirects.push(to);
        throw new Error(`redirect ${to}`);
      },
    },
    "@/lib/api": api,
    "@/lib/prisma": { prisma: db },
    "@/lib/session": { getSession: async () => (userId ? { user: { id: userId } } : null), requireUser: async () => ({ id: userId }) },
    "@/lib/team": team,
  });
  return { lib, redirects };
}

test("API routes get the workspace and refuse what the role does not allow", async () => {
  const db = fakeDb({
    members: [{ id: "tm1", sellerId: "seller_pro", userId: "mia", role: "viewer", createdAt: new Date("2026-01-01") }],
    sellers: { seller_pro: { name: "Pro Shop", deletedAt: null, accountType: "PRO" } },
  });
  const viewer = (await workspaceModule({ userId: "mia", cookie: "seller_pro", db })).lib;
  const seen = await viewer.apiWorkspace("sales.view");
  assert.equal(seen.sellerId, "seller_pro");
  assert.equal(seen.userId, "mia");
  const refund = await viewer.apiWorkspace("sales.refund");
  assert.equal(refund.response.status, 403);
  assert.equal((await refund.response.json()).message, "Your role on this team does not allow that");
  const owner = await viewer.apiOwner();
  assert.equal(owner.response.status, 403, "team management and owner-only routes refuse members");

  const signedOut = (await workspaceModule({ userId: null, cookie: "seller_pro", db })).lib;
  assert.equal((await signedOut.apiWorkspace("sales.view")).response.status, 401);

  // A cookie naming a team the user is not on acts in their own account, never the other seller's.
  const outsider = (await workspaceModule({ userId: "eve", cookie: "seller_pro", db })).lib;
  const own = await outsider.apiWorkspace("sales.refund");
  assert.equal(own.sellerId, "eve");
  assert.equal(own.own, true);
  assert.equal((await outsider.apiOwner()).sellerId, "eve");

  const pages = await workspaceModule({ userId: "mia", cookie: "seller_pro", db });
  await assert.rejects(pages.lib.requireOwnWorkspace(), /redirect \/dash\?notice=owner/);
});

test("the refund route refunds only the workspace seller's sales, and only for roles with refunds", async () => {
  const refunds = [];
  const route = (workspace) =>
    loadModule("src/app/api/sales/[id]/refund/route.js", {
      "@/lib/prisma": {
        prisma: {
          sale: { findFirst: async ({ where }) => (where.sellerId === "seller_pro" && where.id === "sale_1" ? { id: "sale_1", amount: 10, paymentIntentId: "pi_1", refundedAt: null } : null) },
          user: { findUnique: async ({ where }) => (where.id === "seller_pro" ? { stripeAccountId: "acct_pro" } : null) },
        },
      },
      "@/lib/workspace": {
        apiWorkspace: async (permission) => (team.can(workspace.role, permission) ? workspace : { response: api.fail("Your role on this team does not allow that", 403) }),
        recordTeamEvent: async (_db, event) => refunds.push(["event", event.action, event.actorId]),
      },
      "@/lib/api": api,
      "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => true },
      "@/lib/refunds": {
        refundPayment: async (_stripe, params) => refunds.push(["refund", params.stripeAccount, params.paymentIntentId]),
        refundAlreadyDone: () => false,
        refundFailureMessage: () => "x",
        logRefundFailure: () => {},
      },
      "@/lib/billing-documents": { creditRefunds: async () => {} },
    });
  const params = { params: Promise.resolve({ id: "sale_1" }) };
  const viewer = await route({ userId: "mia", sellerId: "seller_pro", role: "viewer", own: false });
  assert.equal((await viewer.POST(new Request("https://x/api"), params)).status, 403);
  assert.deepEqual(refunds, []);
  const admin = await route({ userId: "mia", sellerId: "seller_pro", role: "admin", own: false });
  assert.equal((await admin.POST(new Request("https://x/api"), params)).status, 200);
  assert.deepEqual(refunds, [["refund", "acct_pro", "pi_1"], ["event", "sale.refund", "mia"]]);
  // In their own account the same member cannot reach the seller's sale.
  const ownAccount = await route({ userId: "mia", sellerId: "mia", role: "owner", own: true });
  assert.equal((await ownAccount.POST(new Request("https://x/api"), params)).status, 404);
});

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

test("two people racing with one invitation link: exactly one joins", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)));
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 6 }) });
  const tag = randomBytes(5).toString("hex");
  const ids = { seller: `user_s${tag}`, a: `user_a${tag}`, b: `user_b${tag}` };
  const cookies = [];
  try {
    await prisma.user.create({ data: { id: ids.seller, email: `${ids.seller}@test.invalid`, name: "Seller", accountType: "PRO" } });
    await prisma.user.create({ data: { id: ids.a, email: `${ids.a}@test.invalid`, name: "A", discordUsername: `a${tag}` } });
    await prisma.user.create({ data: { id: ids.b, email: `${ids.b}@test.invalid`, name: "B", discordUsername: `b${tag}` } });
    const { token, tokenHash } = team.newInviteToken();
    await prisma.teamInvite.create({ data: { sellerId: ids.seller, role: "viewer", tokenHash, createdById: ids.seller, expiresAt: new Date(Date.now() + 86_400_000) } });

    const joinAs = async (userId) => {
      const route = await loadModule("src/app/api/team/join/route.js", {
        "next/headers": { cookies: async () => ({ set: (...args) => cookies.push([userId, ...args]) }) },
        "@/lib/prisma": { prisma },
        "@/lib/api": api,
        "@/lib/session": { getSession: async () => ({ user: { id: userId } }) },
        "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), tooManyRequests: () => api.fail("Too many requests", 429) },
        "@/lib/team": team,
      }, { process: { env: {} } });
      const response = await route.POST(new Request("https://x/api/team/join", { method: "POST", body: JSON.stringify({ token }) }));
      return { status: response.status, body: await response.json() };
    };
    const results = await Promise.all([joinAs(ids.a), joinAs(ids.b)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    assert.equal(await prisma.teamMember.count({ where: { sellerId: ids.seller } }), 1);
    const invite = await prisma.teamInvite.findUnique({ where: { tokenHash } });
    assert.ok(invite.acceptedAt);
    assert.equal(invite.discordUsername, null);
    assert.equal(cookies.length, 1, "only the person who joined is switched into the team");
    // A used link stays used.
    const late = await joinAs(ids.b);
    assert.equal(late.status, 409);

    // Deleting the seller's account removes the whole team with it.
    await prisma.user.update({ where: { id: ids.seller }, data: { deletedAt: new Date() } });
    assert.equal(await prisma.teamMember.count({ where: { sellerId: ids.seller } }), 0);
    assert.equal(await prisma.teamInvite.count({ where: { sellerId: ids.seller } }), 0);
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } }).catch(() => {});
    await prisma.$disconnect();
  }
});
