import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import {
  checkGuildManager,
  financialGuild,
  freshChargesEnabled,
  payoutPermissions,
  transferIsLive,
} from "@/lib/guilds";
import { notifyGuild } from "@/lib/notify";
import { expireSellerCheckouts } from "@/lib/pay-link";
import { discordIdsFor, plainServerName } from "@/lib/notices";
import { rateLimit } from "@/lib/rate-limit";
import { canSeePayoutEvents, payoutEventsFor, recordPayoutChange } from "@/lib/payout-events";
import { legalGate, SELLER_DOCUMENTS } from "@/lib/legal";

const NOT_ALLOWED = "Only the account that receives this server's payments can do that.";
const NEEDS_STRIPE = "Connect Stripe and finish setup on the Payouts page first.";
const CHANGED = "Payments for this server changed just now. Reload and try again.";
const NO_HANDOVER = "There is no handover waiting for you.";
const PAYEE_CLOSED = "That quickpay account is being deleted, so it cannot receive payouts.";
const CLOSED = "closed";

const serverLabel = (guild) => plainServerName(guild?.name) || "your Discord server";

const TOO_FAST = "You are changing payout handovers too quickly. Wait a while and try again.";
const THROTTLED = new Set(["offer", "cancel"]);

async function throttled(limits) {
  for (const [key, limit] of limits) {
    const result = await rateLimit(key, { limit, windowMs: 60 * 60_000, failClosed: true });
    if (!result.ok) return true;
  }
  return false;
}

const NOTICE = {
  received: (server) => ({
    kind: "payouts_received",
    title: "Payouts are yours",
    body: `New sales in ${server} are now paid to your Stripe account. You are the only account that can refund them or hand payouts on.`,
  }),
  claimedFrom: (server) => ({
    kind: "payouts_moved",
    title: "Payouts moved",
    body: `The Discord server owner of ${server} moved its payouts to another quickpay account. New sales there are no longer paid to you. Orders already paid to you stay with you.`,
  }),
  acceptedFrom: (server) => ({
    kind: "payouts_moved",
    title: "Payouts moved",
    body: `Your payout handover for ${server} was accepted. New sales there are no longer paid to you. Orders already paid to you stay with you.`,
  }),
  offered: (server) => ({
    kind: "payouts_offered",
    title: "Payout handover waiting",
    body: `You were offered the payouts for ${server}. Open the server in the quickpay dashboard to accept or decline. The offer expires in 7 days.`,
  }),
  cancelled: (server) => ({
    kind: "payouts_offer_cancelled",
    title: "Handover cancelled",
    body: `The payout handover for ${server} was cancelled. Nothing changed.`,
  }),
  declined: (server) => ({
    kind: "payouts_offer_declined",
    title: "Handover declined",
    body: `Your payout handover for ${server} was declined. Payouts keep going to you.`,
  }),
  expired: (server) => ({
    kind: "payouts_offer_expired",
    title: "Handover expired",
    body: `Your payout handover for ${server} expired before it was accepted. Payouts keep going to you.`,
  }),
};

async function callerStripeReady(userId) {
  const caller = await prisma.user.findUnique({ where: { id: userId }, select: { stripeAccountId: true } });
  return freshChargesEnabled(caller?.stripeAccountId ?? null);
}

async function guildName(id, known) {
  if (known?.name) return serverLabel(known);
  const record = await prisma.guild.findUnique({ where: { id }, select: { name: true } });
  return serverLabel(record);
}

async function noticesFor(entries) {
  const ids = await discordIdsFor(entries.map(([userId]) => userId));
  return entries
    .filter(([userId]) => userId && ids.has(userId))
    .map(([userId, notice]) => ({ discordUserId: ids.get(userId), ...notice }));
}

async function change(guildId, { where, data, event, notices = [], payee = null }) {
  return prisma.$transaction(async (tx) => {
    if (payee) {
      const live = await tx.user.updateMany({
        where: { id: payee, deletedAt: null, deletionRequestedAt: null },
        data: { updatedAt: new Date() },
      });
      if (live.count === 0) return CLOSED;
    }
    const updated = await tx.guild.updateMany({ where: { id: guildId, ...where }, data });
    if (updated.count === 0) return false;
    await recordPayoutChange(tx, { guildId, ...event }, notices);
    return true;
  });
}

async function announce(guildId, from, to) {
  console.info(`guild ${guildId} payouts moved from ${from ?? "nobody"} to ${to}`);
  if (!from) return;
  try {
    await expireSellerCheckouts({ guildId, sellerId: from });
  } catch (error) {
    console.error("could not close the previous owner's checkouts:", error?.message || error);
  }
  try {
    await notifyGuild(guildId, "payoutsChanged", {
      title: "Payouts moved",
      description: "New sales in this server are now paid to a different quickpay account.",
      color: "info",
    });
  } catch {}
}

async function expireStale(id, record) {
  if (!record?.ownerId || !record.pendingOwnerId || !record.pendingOwnerAt || transferIsLive(record)) return false;
  const server = await guildName(id, record);
  return change(id, {
    where: { ownerId: record.ownerId, pendingOwnerId: record.pendingOwnerId, pendingOwnerAt: record.pendingOwnerAt },
    data: { pendingOwnerId: null, pendingOwnerAt: null },
    event: { action: "expire", actorId: null, fromUserId: record.ownerId, toUserId: record.pendingOwnerId },
    notices: await noticesFor([[record.ownerId, NOTICE.expired(server)]]),
  });
}

const DISCORD_BUSY = "Discord did not confirm your server access just now. Wait a few seconds and try again.";

async function freshManager(id, userId) {
  const { guild, unavailable } = await checkGuildManager(id, userId, { fresh: true });
  if (guild) return { guild };
  return { response: unavailable ? fail(DISCORD_BUSY, 503) : fail("Unknown server", 404) };
}

async function claim(id, userId, body) {
  const { guild, response } = await freshManager(id, userId);
  if (!guild) return response;
  const permissions = payoutPermissions(guild, userId);
  if (permissions.isFinancialOwner) return ok({ ownerId: userId });
  if (!permissions.canClaim) return fail("Only the Discord server owner can choose who receives payments.", 403);
  if (guild.ownerId && body?.confirm !== true) {
    return fail("Another account receives this server's payments. Confirm to move them to you.", 409);
  }
  const gate = await legalGate(userId, SELLER_DOCUMENTS);
  if (gate) return gate;
  if (!(await callerStripeReady(userId))) return fail(NEEDS_STRIPE, 409);

  const from = guild.ownerId ?? null;
  const server = await guildName(id, guild);
  const changed = await change(id, {
    where: { ownerId: from },
    data: {
      ownerId: userId,
      pendingOwnerId: null,
      pendingOwnerAt: null,
      ...(from ? { previousOwnerId: from, ownerChangedAt: new Date() } : {}),
    },
    event: { action: "claim", actorId: userId, fromUserId: from, toUserId: userId },
    notices: await noticesFor([
      [from, NOTICE.claimedFrom(server)],
      [userId, NOTICE.received(server)],
    ]),
    payee: userId,
  });
  if (changed === CLOSED) return fail(PAYEE_CLOSED, 409);
  if (!changed) return fail(CHANGED, 409);

  await announce(id, from, userId);
  return ok({ ownerId: userId });
}

async function offer(id, userId, body) {
  const guild = await financialGuild(id, userId);
  if (!guild) return fail(NOT_ALLOWED, 403);

  const discordUserId = typeof body?.discordUserId === "string" ? body.discordUserId.trim() : "";
  if (!/^\d{15,25}$/.test(discordUserId)) return fail("Enter the Discord user ID of the person to hand payouts to.");

  const account = await prisma.account.findFirst({
    where: { provider: "discord", providerAccountId: discordUserId },
    select: { userId: true },
  });
  if (!account) return fail("That person has not signed in to quickpay yet. Ask them to sign in first.", 404);
  if (account.userId === userId) return fail("Payouts already go to you.");
  if (await throttled([[`payouts:offer:guild:${id}`, 10]])) return fail(TOO_FAST, 429);

  await expireStale(id, guild);
  const server = await guildName(id, guild);
  const changed = await change(id, {
    where: { ownerId: userId },
    data: { pendingOwnerId: account.userId, pendingOwnerAt: new Date() },
    event: { action: "offer", actorId: userId, fromUserId: userId, toUserId: account.userId },
    notices: [{ discordUserId, ...NOTICE.offered(server) }],
    payee: account.userId,
  });
  if (changed === CLOSED) return fail(PAYEE_CLOSED, 409);
  if (!changed) return fail(CHANGED, 409);
  return ok({ pending: true });
}

async function cancel(id, userId) {
  const guild = await financialGuild(id, userId);
  if (!guild) return fail(NOT_ALLOWED, 403);
  if (await expireStale(id, guild)) return ok({ pending: false });
  if (!guild.pendingOwnerId) return ok({ pending: false });

  const server = await guildName(id, guild);
  const changed = await change(id, {
    where: { ownerId: userId, pendingOwnerId: guild.pendingOwnerId, pendingOwnerAt: guild.pendingOwnerAt },
    data: { pendingOwnerId: null, pendingOwnerAt: null },
    event: { action: "cancel", actorId: userId, fromUserId: userId, toUserId: guild.pendingOwnerId },
    notices: await noticesFor([[guild.pendingOwnerId, NOTICE.cancelled(server)]]),
  });
  if (!changed) return fail(CHANGED, 409);
  return ok({ pending: false });
}

async function accept(id, userId) {
  const { guild, response } = await freshManager(id, userId);
  if (!guild) return response;
  const permissions = payoutPermissions(guild, userId);
  if (permissions.isFinancialOwner) return ok({ ownerId: userId });
  if (guild.pendingOwnerId === userId) await expireStale(id, guild);
  if (!permissions.canAccept || !guild.ownerId) return fail(NO_HANDOVER, 403);
  const gate = await legalGate(userId, SELLER_DOCUMENTS);
  if (gate) return gate;
  if (!(await callerStripeReady(userId))) return fail(NEEDS_STRIPE, 409);

  const server = await guildName(id, guild);
  const changed = await change(id, {
    where: { ownerId: guild.ownerId, pendingOwnerId: userId, pendingOwnerAt: guild.pendingOwnerAt },
    data: {
      ownerId: userId,
      pendingOwnerId: null,
      pendingOwnerAt: null,
      previousOwnerId: guild.ownerId,
      ownerChangedAt: new Date(),
    },
    event: { action: "accept", actorId: userId, fromUserId: guild.ownerId, toUserId: userId },
    notices: await noticesFor([
      [guild.ownerId, NOTICE.acceptedFrom(server)],
      [userId, NOTICE.received(server)],
    ]),
    payee: userId,
  });
  if (changed === CLOSED) return fail(PAYEE_CLOSED, 409);
  if (!changed) return fail(CHANGED, 409);

  await announce(id, guild.ownerId, userId);
  return ok({ ownerId: userId });
}

async function decline(id, userId) {
  const record = await prisma.guild.findUnique({
    where: { id },
    select: { name: true, ownerId: true, pendingOwnerId: true, pendingOwnerAt: true },
  });
  if (!record || record.pendingOwnerId !== userId) return fail(NO_HANDOVER, 403);
  if (!transferIsLive(record)) {
    await expireStale(id, record);
    return fail(NO_HANDOVER, 403);
  }

  const server = serverLabel(record);
  const changed = await change(id, {
    where: { ownerId: record.ownerId, pendingOwnerId: userId, pendingOwnerAt: record.pendingOwnerAt },
    data: { pendingOwnerId: null, pendingOwnerAt: null },
    event: { action: "decline", actorId: userId, fromUserId: record.ownerId, toUserId: userId },
    notices: await noticesFor([[record.ownerId, NOTICE.declined(server)]]),
  });
  if (!changed) return fail(CHANGED, 409);
  return ok({ pending: false });
}

const ACTIONS = new Map([
  ["claim", claim],
  ["offer", offer],
  ["cancel", cancel],
  ["accept", accept],
  ["decline", decline],
]);

export async function GET(_request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  const userId = session.user.id;

  const { id } = await params;
  const guildId = String(id);
  let allowed = Boolean(await financialGuild(guildId, userId));
  if (!allowed) {
    const { guild, response } = await freshManager(guildId, userId);
    if (!guild) return response;
    allowed = canSeePayoutEvents(payoutPermissions(guild, userId));
  }
  if (!allowed) return fail("Only the account that receives payments and the Discord server owner can see this.", 403);

  return ok({ events: await payoutEventsFor(guildId, userId) });
}

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const name = typeof body?.action === "string" ? body.action : "claim";
  const action = ACTIONS.get(name);
  if (!action) return fail("Unknown action");
  if (THROTTLED.has(name) && (await throttled([[`payouts:${name}:user:${session.user.id}`, 20]]))) return fail(TOO_FAST, 429);
  return action(String(id), session.user.id, body);
}
