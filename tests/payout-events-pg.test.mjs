import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { acceptedLegalModule } from "./legal-helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database" : false;

function barrier(size) {
  let arrived = 0;
  let release;
  const open = new Promise((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= size) release();
    await open;
  };
}

test("two concurrent accepts against Postgres move payouts once and write exactly one audit row", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });

  const tag = randomBytes(6).toString("hex");
  const guildId = `9${Date.now()}${Math.floor(Math.random() * 1000)}`.slice(0, 19);
  const ownerId = `user_t${tag}a`;
  const targetId = `user_t${tag}b`;
  const ownerDiscord = `1${tag.replace(/\D/g, "1").padEnd(17, "1")}`.slice(0, 18);
  const targetDiscord = `2${tag.replace(/\D/g, "2").padEnd(17, "2")}`.slice(0, 18);

  try {
    await prisma.user.create({ data: { id: ownerId, email: `${ownerId}@test.invalid`, name: "Owner", stripeAccountId: `acct_t${tag}a` } });
    await prisma.user.create({ data: { id: targetId, email: `${targetId}@test.invalid`, name: "Target", stripeAccountId: `acct_t${tag}b` } });
    await prisma.account.create({ data: { userId: ownerId, type: "oauth", provider: "discord", providerAccountId: ownerDiscord } });
    await prisma.account.create({ data: { userId: targetId, type: "oauth", provider: "discord", providerAccountId: targetDiscord } });
    await prisma.guild.create({
      data: { id: guildId, name: "Race Server", botAdded: true, ownerId, pendingOwnerId: targetId, pendingOwnerAt: new Date() },
    });

    const wait = barrier(2);
    const guilds = await loadModule("src/lib/guilds.js", {
      "@/lib/prisma": { prisma },
      "@/lib/discord": { getManageableGuilds: async () => ({ guilds: [{ id: guildId, name: "Race Server", owner: false }] }) },
      "@/lib/stripe-connect": {
        getAccountStatus: async () => {
          await wait();
          return { chargesEnabled: true };
        },
      },
      "@/lib/stripe": { isStripeConfigured: () => true },
    });
    const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma } });
    const events = await loadModule("src/lib/payout-events.js", { "@/lib/prisma": { prisma }, "@/lib/notices": notices });
    const route = await loadModule("src/app/api/guilds/[id]/payouts/route.js", {
      "@/lib/handover-subscriptions": { subscriptionsStaying: async () => [], subscriptionsStayMessage: () => "" },
      "@/lib/legal": await acceptedLegalModule(),
      "@/lib/session": { getSession: async () => ({ user: { id: targetId } }) },
      "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: targetId } }) }),
      "@/lib/prisma": { prisma },
      "@/lib/api": {
        ok: (data, init) => Response.json({ error: false, ...data }, init),
        fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
      },
      "@/lib/guilds": guilds,
      "@/lib/notify": { notifyGuild: async () => {} },
      "@/lib/pay-link": { expireSellerCheckouts: async () => 0 },
      "@/lib/notices": notices,
      "@/lib/payout-events": events,
      "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    });

    const accept = () =>
      route.POST(
        new Request("https://quickpay.test/api", { method: "POST", body: JSON.stringify({ action: "accept" }) }),
        { params: Promise.resolve({ id: guildId }) }
      );
    const statuses = (await Promise.all([accept(), accept()])).map((response) => response.status).sort();
    assert.deepEqual(statuses, [200, 409]);

    const rows = await prisma.guildPayoutEvent.findMany({ where: { guildId } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].action, "accept");
    assert.equal(rows[0].fromUserId, ownerId);
    assert.equal(rows[0].toUserId, targetId);

    const guild = await prisma.guild.findUnique({ where: { id: guildId }, select: { ownerId: true, previousOwnerId: true, pendingOwnerId: true } });
    assert.deepEqual(guild, { ownerId: targetId, previousOwnerId: ownerId, pendingOwnerId: null });

    const sent = await prisma.userNotice.findMany({ where: { discordUserId: { in: [ownerDiscord, targetDiscord] } }, orderBy: { kind: "asc" } });
    assert.deepEqual(sent.map((notice) => [notice.discordUserId, notice.kind]), [
      [ownerDiscord, "payouts_moved"],
      [targetDiscord, "payouts_received"],
    ]);

    await assert.rejects(
      prisma.guildPayoutEvent.create({ data: { guildId, action: "transfer" } }),
      /guild_payout_events_action_check|constraint/i
    );
  } finally {
    await prisma.userNotice.deleteMany({ where: { discordUserId: { in: [ownerDiscord, targetDiscord] } } });
    await prisma.guildPayoutEvent.deleteMany({ where: { guildId } });
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.account.deleteMany({ where: { userId: { in: [ownerId, targetId] } } });
    await prisma.$transaction(async (tx) => {
      const [{ guarded }] = await tx.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_block_delete' AND tgrelid = '"quicksystems"."users"'::regclass) AS "guarded"`;
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" DISABLE TRIGGER "users_block_delete"');
      await tx.user.deleteMany({ where: { id: { in: [ownerId, targetId] } } });
      if (guarded) await tx.$executeRawUnsafe('ALTER TABLE "quicksystems"."users" ENABLE TRIGGER "users_block_delete"');
    });
    await prisma.$disconnect();
  }
});
