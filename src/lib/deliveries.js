import { prisma } from "@/lib/prisma";
import { CODE_PENDING, LIMIT_EXCEEDED, OUT_OF_CODES } from "@/lib/product-codes";

export const MAX_DELIVERY_ATTEMPTS = 40;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_BASE_MS = 60_000;
const RETRY_MAX_MS = 15 * 60_000;

const HELD = [OUT_OF_CODES, CODE_PENDING, LIMIT_EXCEEDED];

export const ROLES_WAITING = "Waiting for the server's roles to sync before the role is handed out.";
export const ROLE_ABOVE_BOT = "The bot's role sits below this product's role. Move the quickpay role above it, then it is retried.";
const ROLE_HOLDS = [ROLES_WAITING, ROLE_ABOVE_BOT];

export const isWaitingForCode = (sale) =>
  !sale.deliveryCode && (sale.deliveryError === OUT_OF_CODES || sale.deliveryError === CODE_PENDING);

export const isHeld = (sale) => !sale.deliveryCode && HELD.includes(sale.deliveryError);

export const notHeldWhere = () => ({
  OR: [{ deliveryCode: { not: null } }, { deliveryError: null }, { deliveryError: { notIn: HELD } }],
});

export const DISPUTE_RELEASED = ["won", "other"];

export const disputeOpen = (sale) => Boolean(sale.disputeId) && !sale.disputeClosedAt;

export const disputeLost = (sale) => sale.disputeOutcome === "lost";

export const notDisputedWhere = () => ({
  OR: [{ disputeId: null }, { disputeClosedAt: { not: null }, disputeOutcome: { in: DISPUTE_RELEASED } }],
});

export const nextAttemptAt = (attempts, now = new Date()) =>
  new Date(now.getTime() + Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempts), RETRY_MAX_MS));

// Deliveries handed to the bot are not handed out again for this long unless it reports back sooner, so an order it
// skips or never answers for cannot keep its place at the front of the queue.
export const DELIVERY_LEASE_MS = 2 * 60_000;

export const roleHasEnded = (sale, now = new Date()) =>
  Boolean(sale.roleRemovedAt || (sale.roleExpiresAt && sale.roleExpiresAt <= now));

export const roleStackKey = (sale) => `role-stack:${sale.guildId}:${sale.discordUserId}:${sale.grantRoleId}`;

export const saleLockKey = (saleId) => `sale:${saleId}`;

export async function lockSale(db, saleId) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${saleLockKey(saleId)}))`;
}

export async function lockRoleStack(db, sale) {
  if (!sale?.guildId || !sale.discordUserId || !sale.grantRoleId) return;
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${roleStackKey(sale)}))`;
}

export async function roleExpiryFor(sale, now = new Date(), db = prisma) {
  if (!sale.grantRoleId || !sale.roleDurationDays) return null;

  const latest = await db.sale.findFirst({
    where: {
      id: { not: sale.id },
      guildId: sale.guildId,
      discordUserId: sale.discordUserId,
      grantRoleId: sale.grantRoleId,
      roleSubscriptionId: null,
      refundedAt: null,
      roleRemovedAt: null,
      roleExpiresAt: { gt: now },
      OR: [{ disputeOutcome: null }, { disputeOutcome: { not: "lost" } }],
    },
    orderBy: { roleExpiresAt: "desc" },
    select: { roleExpiresAt: true },
  });

  const start = latest?.roleExpiresAt && latest.roleExpiresAt > now ? latest.roleExpiresAt : now;
  return new Date(start.getTime() + sale.roleDurationDays * DAY_MS);
}

export function activeRoleSaleWhere(sale, now = new Date()) {
  return {
    id: { not: sale.id },
    guildId: sale.guildId,
    discordUserId: sale.discordUserId,
    grantRoleId: sale.grantRoleId,
    delivered: true,
    refundedAt: null,
    roleRemovedAt: null,
    OR: [{ roleExpiresAt: null }, { roleExpiresAt: { gt: now } }],
  };
}

export function quickpayRoleWhere(sale) {
  return {
    id: { not: sale.id },
    guildId: sale.guildId,
    discordUserId: sale.discordUserId,
    grantRoleId: sale.grantRoleId,
    delivered: true,
    roleGranted: true,
    roleRemovedAt: null,
  };
}

export async function roleGrantedFor(sale, alreadyHeld) {
  if (!sale.grantRoleId) return sale.roleGranted;
  if (sale.deliveredAt && sale.roleGranted === true) return true;
  if (!alreadyHeld) return true;
  const quickpayHeld = await prisma.sale.findFirst({ where: quickpayRoleWhere(sale), select: { id: true } });
  return Boolean(quickpayHeld);
}

const REVOCATION_SCAN_LIMIT = 500;
const RENEWING_SCAN_LIMIT = 1000;
export const RENEWING_MAX_AGE_MS = DAY_MS;
export const RENEWING_RECHECK_MS = 15 * 60_000;

const roleKey = (sale) => JSON.stringify([sale.guildId, sale.discordUserId, sale.grantRoleId]);

function renewingWhere(now) {
  return {
    source: "GUILD",
    grantRoleId: { not: null },
    discordUserId: { not: null },
    delivered: false,
    refundedAt: null,
    deliveryAttempts: { lt: MAX_DELIVERY_ATTEMPTS },
    createdAt: { gte: new Date(now.getTime() - RENEWING_MAX_AGE_MS) },
    AND: [
      notHeldWhere(),
      notDisputedWhere(),
      { OR: [{ deliveryError: null }, { deliveryError: { notIn: ROLE_HOLDS } }] },
    ],
  };
}

async function renewingRoles(now) {
  const rows = await prisma.sale.findMany({
    where: renewingWhere(now),
    orderBy: { id: "asc" },
    take: RENEWING_SCAN_LIMIT,
    select: { guildId: true, discordUserId: true, grantRoleId: true },
  });
  const skipped = new Map();
  for (const row of rows) skipped.set(roleKey(row), { guildId: row.guildId, discordUserId: row.discordUserId, grantRoleId: row.grantRoleId });
  return skipped;
}

export async function dueRevocations(now = new Date(), take = 50) {
  const revoke = [];
  const skipped = await renewingRoles(now);
  let after = null;
  let scanned = 0;

  while (revoke.length < take && scanned < REVOCATION_SCAN_LIMIT) {
    const batch = Math.min(take, REVOCATION_SCAN_LIMIT - scanned);
    const due = await prisma.sale.findMany({
      where: {
        source: "GUILD",
        grantRoleId: { not: null },
        discordUserId: { not: null },
        roleRemovedAt: null,
        roleExpiresAt: { lte: now },
        ...(skipped.size ? { NOT: [...skipped.values()] } : {}),
        AND: [
          { OR: [{ delivered: true }, { refundedAt: { not: null } }, { disputeOutcome: "lost" }] },
          ...(after
            ? [{ OR: [{ roleExpiresAt: { gt: after.roleExpiresAt } }, { roleExpiresAt: after.roleExpiresAt, id: { gt: after.id } }] }]
            : []),
        ],
      },
      orderBy: [{ roleExpiresAt: "asc" }, { id: "asc" }],
      take: batch,
      select: {
        id: true,
        guildId: true,
        discordUserId: true,
        grantRoleId: true,
        itemName: true,
        refundedAt: true,
        roleGranted: true,
        roleExpiresAt: true,
        delivered: true,
        deliveredAt: true,
        disputeOutcome: true,
        roleSubscription: { select: { status: true } },
      },
    });
    if (!due.length) break;
    scanned += due.length;
    after = due.at(-1);

    for (const sale of due) {
      if (revoke.length >= take) break;
      if (skipped.has(roleKey(sale))) continue;
      const verdict = await revocable(sale, now);
      if (verdict === RENEWING) {
        const stack = { guildId: sale.guildId, discordUserId: sale.discordUserId, grantRoleId: sale.grantRoleId };
        skipped.set(roleKey(sale), stack);
        await prisma.sale.updateMany({
          where: { ...stack, source: "GUILD", roleRemovedAt: null, roleExpiresAt: { lte: now } },
          data: { roleExpiresAt: new Date(now.getTime() + RENEWING_RECHECK_MS) },
        });
      } else if (verdict) {
        revoke.push(sale);
      }
    }

    if (due.length < batch) break;
  }
  return revoke;
}

const RENEWING = "renewing";

async function revocable(sale, now) {
  if (sale.roleGranted === false) {
    await prisma.sale.updateMany({ where: { id: sale.id, roleRemovedAt: null }, data: { roleRemovedAt: now } });
    return false;
  }

  const stillCovered = await prisma.sale.findFirst({
    where: { ...activeRoleSaleWhere(sale, now), roleGranted: true },
    select: { id: true },
  });

  if (stillCovered) {
    await prisma.sale.updateMany({ where: { id: sale.id, roleRemovedAt: null }, data: { roleRemovedAt: now } });
    return false;
  }

  const renewing = await prisma.sale.findFirst({
    where: {
      ...renewingWhere(now),
      id: { not: sale.id },
      guildId: sale.guildId,
      discordUserId: sale.discordUserId,
      grantRoleId: sale.grantRoleId,
    },
    select: { id: true },
  });
  return renewing ? RENEWING : true;
}
