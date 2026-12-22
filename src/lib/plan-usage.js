import { PLAN_FIELDS, quickpayLimits, resourceCheck } from "@/lib/plan-features";
import { planCatalog, planOf, planStatus } from "@/lib/plans";

// Counts behind the plan's resource limits, and the lock that keeps two requests from both taking the last
// free slot. Limits only ever refuse the next resource: nothing that exists is paused, hidden or deleted
// when a plan ends or shrinks, so a seller above a new limit keeps selling everything they already have.

/**
 * Locks the seller's user row for the rest of the transaction and returns its plan fields, or null when the
 * account is gone or being deleted. Every create that a limit covers runs after this inside the same
 * transaction, so concurrent creates for one seller count one after the other.
 */
export async function lockSeller(tx, sellerId) {
  const live = await tx.user.updateMany({
    where: { id: sellerId, deletedAt: null, deletionRequestedAt: null },
    data: { updatedAt: new Date() },
  });
  if (live.count === 0) return null;
  return tx.user.findUnique({ where: { id: sellerId }, select: { id: true, ...PLAN_FIELDS } });
}

export const countDiscordServers = (db, sellerId) => db.guild.count({ where: { ownerId: sellerId } });

export const countWebsites = (db, sellerId) => db.website.count({ where: { ownerId: sellerId } });

/**
 * Active products across the seller's workspace: website products (checkout buttons) that are switched on,
 * Discord products and Discord role subscriptions that are switched on, in servers whose payouts go to the
 * seller. Inactive products never count, so switching one off always frees a slot.
 */
export async function countActiveProducts(db, sellerId) {
  const [buttons, guildProducts, roleSubscriptions] = await Promise.all([
    db.checkoutButton.count({ where: { active: true, website: { ownerId: sellerId } } }),
    db.guildProduct.count({ where: { active: true, guild: { ownerId: sellerId } } }),
    db.roleSubscriptionProduct.count({ where: { active: true, guild: { ownerId: sellerId } } }),
  ]);
  return buttons + guildProducts + roleSubscriptions;
}

export const countTeamMembers = (db, sellerId) => db.teamMember.count({ where: { sellerId } });

const COUNTERS = Object.freeze({
  discordServers: countDiscordServers,
  websites: countWebsites,
  activeProducts: countActiveProducts,
  teamMembers: countTeamMembers,
});

/**
 * Inside a transaction: locks the seller, counts the resource and says whether one more fits.
 * Returns { ok: true, seller } or { ok: false, closed } / { ok: false, check } for the route to answer with.
 */
export async function reserveSlot(tx, sellerId, key, { adding = 1 } = {}) {
  const seller = await lockSeller(tx, sellerId);
  if (!seller) return { ok: false, closed: true };
  const used = await COUNTERS[key](tx, sellerId);
  const check = resourceCheck(seller, key, used + Math.max(0, adding - 1));
  return check.allowed ? { ok: true, seller, check } : { ok: false, check };
}

/** The JSON a route answers with when reserveSlot refused. */
export function slotRefused(result) {
  if (result.closed) return Response.json({ error: true, message: "This account is being deleted" }, { status: 409 });
  const { check } = result;
  return Response.json(
    { error: true, message: check.message, code: check.fairUse ? "fair_use_limit" : "plan_limit", upgrade: check.upgrade, limit: check.limit, used: check.used },
    { status: 403 },
  );
}

/** Everything the usage page shows: plan, counts, limits and features. */
export async function planUsage(db, seller) {
  const sellerId = seller.id;
  const [discordServers, websites, activeProducts, teamMembers, apiKeys] = await Promise.all([
    countDiscordServers(db, sellerId),
    countWebsites(db, sellerId),
    countActiveProducts(db, sellerId),
    countTeamMembers(db, sellerId),
    db.apiKey ? db.apiKey.count({ where: { sellerId, revokedAt: null } }).catch(() => 0) : 0,
  ]);
  const status = planStatus(seller);
  const plan = planCatalog()[planOf(seller)];
  const limits = quickpayLimits(seller);
  const row = (key, used) => {
    const check = resourceCheck(seller, key, used);
    return { key, used, limit: plan.limits[key] ?? null, enforced: check.limit, fairUse: check.fairUse, over: used > check.limit, full: !check.allowed, upgrade: check.upgrade };
  };
  return {
    plan: { id: plan.id, key: plan.key, name: plan.name, feePercent: plan.feePercent, analyticsDays: plan.analyticsDays },
    status,
    resources: [
      row("discordServers", discordServers),
      row("websites", websites),
      row("activeProducts", activeProducts),
      row("teamMembers", teamMembers),
    ],
    extras: {
      apiKeys: { used: apiKeys, limit: limits.apiKeys },
      webhookEndpoints: limits.webhookEndpoints,
      exportSchedules: limits.exportSchedules,
      webhookHistoryDays: limits.webhookHistoryDays,
    },
    features: plan.features,
  };
}
