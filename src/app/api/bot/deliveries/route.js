import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import {
  DELIVERY_LEASE_MS,
  MAX_DELIVERY_ATTEMPTS,
  ROLE_ABOVE_BOT,
  ROLES_WAITING,
  dueRevocations,
  notDisputedWhere,
  notHeldWhere,
  roleHasEnded,
} from "@/lib/deliveries";
import { dueNotices } from "@/lib/notices";
import { roleProblem } from "@/lib/roles";
import { revocationKind } from "@/lib/role-subscriptions";
import { kickJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";

const DELIVERIES_PER_POLL = 50;
const DELIVERIES_PER_GUILD = 10;
const DELIVERY_SCAN = 200;

const SCAN_ROUNDS = 6;
const ROLE_RECHECK_MS = 15 * 60_000;

function fairShare(rows, perGuild, picked) {
  for (const row of rows) {
    if (picked.length >= DELIVERIES_PER_POLL) break;
    const used = perGuild.get(row.guildId) ?? 0;
    if (used >= DELIVERIES_PER_GUILD) continue;
    perGuild.set(row.guildId, used + 1);
    picked.push(row);
  }
}

async function queuedDeliveries(now) {
  const perGuild = new Map();
  const picked = [];
  const seen = new Set();
  for (let round = 0; round < SCAN_ROUNDS && picked.length < DELIVERIES_PER_POLL; round += 1) {
    const full = [...perGuild].filter(([, used]) => used >= DELIVERIES_PER_GUILD).map(([guildId]) => guildId);
    const rows = await prisma.sale.findMany({
      where: {
        source: "GUILD",
        delivered: false,
        refundedAt: null,
        discordUserId: { not: null },
        deliveryAttempts: { lt: MAX_DELIVERY_ATTEMPTS },
        ...(full.length ? { guildId: { notIn: full } } : {}),
        ...(seen.size ? { id: { notIn: [...seen] } } : {}),
        AND: [notHeldWhere(), { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }, notDisputedWhere()],
      },
      // New orders first, then by how long each has been due. Every order handed out is rescheduled (by its result or
      // the lease), so one that is waiting is reached in a bounded number of polls whatever other servers' orders do.
      orderBy: [{ nextAttemptAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      take: DELIVERY_SCAN,
      select: {
        id: true,
        guildId: true,
        discordUserId: true,
        grantRoleId: true,
        deliveryMessage: true,
        deliveryCode: true,
        deliveryError: true,
        roleDurationDays: true,
        roleExpiresAt: true,
        roleRemovedAt: true,
        payLinkId: true,
        itemName: true,
        deliveredAt: true,
        roleGranted: true,
        roleSubscriptionId: true,
        roleSubscription: { select: { interval: true, currentPeriodEnd: true, cancelAtPeriodEnd: true } },
      },
    });
    for (const row of rows) seen.add(row.id);
    fairShare(rows, perGuild, picked);
    if (rows.length < DELIVERY_SCAN) break;
  }
  return picked;
}

async function holdForRole(sale, now, message) {
  await prisma.sale.updateMany({
    where: { id: sale.id, delivered: false },
    data: { nextAttemptAt: new Date(now.getTime() + ROLE_RECHECK_MS), deliveryError: message },
  });
}

async function withSafeRoles(sales, now) {
  const granting = sales.filter((sale) => sale.grantRoleId && !roleHasEnded(sale, now));
  if (!granting.length) return sales;
  const guilds = new Map(
    (await prisma.guild.findMany({
      where: { id: { in: [...new Set(granting.map((sale) => sale.guildId))] } },
      select: { id: true, roles: true, botRolePosition: true },
    })).map((guild) => [guild.id, guild])
  );

  const safe = [];
  for (const sale of sales) {
    if (!sale.grantRoleId || roleHasEnded(sale, now)) {
      safe.push(sale);
      continue;
    }
    const guild = guilds.get(sale.guildId);
    if (!Array.isArray(guild?.roles)) {
      await holdForRole(sale, now, ROLES_WAITING);
      continue;
    }
    const role = guild.roles.find((candidate) => candidate.id === sale.grantRoleId);
    const unsafe = roleProblem(role, { guildId: guild.id });
    if (unsafe) {
      console.warn(`sale ${sale.id}: role ${sale.grantRoleId} in guild ${guild.id} is not safe to hand out (${unsafe}); delivered without it`);
      if (!(sale.deliveredAt && sale.roleGranted === true)) {
        await prisma.sale.updateMany({ where: { id: sale.id, roleRemovedAt: null }, data: { roleRemovedAt: now, roleGranted: false } });
      }
      safe.push({ ...sale, roleRemovedAt: now });
      continue;
    }
    if (roleProblem(role, { guildId: guild.id, botPosition: typeof guild.botRolePosition === "number" ? guild.botRolePosition : undefined })) {
      await holdForRole(sale, now, ROLE_ABOVE_BOT);
      continue;
    }
    safe.push(sale);
  }
  return safe;
}

// A renewal while the subscriber still holds the role from an earlier invoice is confirmed without a DM.
async function renewals(sales) {
  const renewing = new Set();
  for (const sale of sales) {
    if (!sale.roleSubscriptionId || sale.deliveredAt) continue;
    const earlier = await prisma.sale.findFirst({
      where: {
        id: { not: sale.id },
        roleSubscriptionId: sale.roleSubscriptionId,
        delivered: true,
        refundedAt: null,
        roleRemovedAt: null,
      },
      select: { id: true },
    });
    if (earlier) renewing.add(sale.id);
  }
  return renewing;
}

const subscriptionOf = (sale) =>
  sale.roleSubscriptionId
    ? {
        id: sale.roleSubscriptionId,
        interval: sale.roleSubscription?.interval ?? null,
        renews_at: sale.roleSubscription?.cancelAtPeriodEnd ? null : sale.roleSubscription?.currentPeriodEnd ?? null,
      }
    : null;

export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }
  // The bot polls this every 15 seconds, which also paces webhook retries and scheduled exports.
  kickJobs();

  const now = new Date();
  const sales = await withSafeRoles(await queuedDeliveries(now), now);
  const silent = await renewals(sales);

  const checkouts = await prisma.payLink.findMany({
    where: {
      announced: false,
      status: { in: ["CANCELED", "EXPIRED"] },
      discordUserId: { not: null },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, discordUserId: true, status: true, productName: true },
  });

  const revocations = await dueRevocations(now);
  const notices = await dueNotices(now);

  // Leased last, right before the answer: if anything above fails, the bot gets nothing and nothing is held back.
  if (sales.length) {
    await prisma.sale.updateMany({
      where: { id: { in: sales.map((sale) => sale.id) }, delivered: false },
      data: { nextAttemptAt: new Date(now.getTime() + DELIVERY_LEASE_MS) },
    });
  }

  return Response.json({
    error: false,
    checkouts: checkouts.map((c) => ({
      id: c.id,
      discord_user_id: c.discordUserId,
      status: c.status,
      product: c.productName,
    })),
    deliveries: sales.map((s) => {
      const ended = roleHasEnded(s, now);
      return {
        sale_id: s.id,
        guild_id: s.guildId,
        discord_user_id: s.discordUserId,
        grant_role_id: ended ? null : s.grantRoleId,
        delivery_message: s.deliveryMessage,
        delivery_code: s.deliveryCode,
        role_duration_days: ended ? null : s.roleDurationDays,
        role_granted: !ended && s.grantRoleId && s.deliveredAt ? s.roleGranted === true : null,
        pay_link_id: s.payLinkId,
        product: s.itemName,
        subscription: subscriptionOf(s),
        silent: silent.has(s.id),
      };
    }),
    revocations: revocations.map((s) => ({
      sale_id: s.id,
      guild_id: s.guildId,
      discord_user_id: s.discordUserId,
      role_id: s.grantRoleId,
      product: s.itemName,
      refunded: Boolean(s.refundedAt),
      dispute_lost: s.disputeOutcome === "lost",
      delivered: Boolean(s.delivered),
      role_granted: Boolean(s.deliveredAt) && s.roleGranted === true,
      subscription: s.roleSubscription ? revocationKind(s.roleSubscription.status) : null,
    })),
    notices: notices.map((n) => ({
      id: n.id,
      discord_user_id: n.discordUserId,
      kind: n.kind,
      title: n.title,
      body: n.body,
    })),
  });
}
