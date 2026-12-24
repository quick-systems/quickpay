import { prisma } from "@/lib/prisma";
import { goalProgress, goalSalesWhere } from "@/lib/goal-progress";
import { OVERLAY_TOKEN } from "@/lib/tip-feed";
import { tipSettingsOf } from "@/lib/tip-input";
import { PLAN_FIELDS, planAllows } from "@/lib/plans";
import { readGoalLook } from "@/lib/overlay-settings";

export const GOAL_SELECT = {
  id: true,
  ownerId: true,
  title: true,
  targetAmount: true,
  currency: true,
  deadline: true,
  startsAt: true,
  buttonIds: true,
  guildProductIds: true,
  overlayToken: true,
  period: true,
  timezone: true,
  look: true,
  locale: true,
  createdAt: true,
};

export async function goalTotals(goal, db = prisma, now = Date.now()) {
  const where = goalSalesWhere(goal, now);
  if (!where) return { amount: 0, refunded: 0, count: 0 };
  const sums = await db.sale.aggregate({
    where,
    _sum: { amount: true, refundedAmount: true },
    _count: { _all: true },
  });
  return {
    amount: Number(sums?._sum?.amount ?? 0),
    refunded: Number(sums?._sum?.refundedAmount ?? 0),
    count: Number(sums?._count?._all ?? 0),
  };
}

export async function progressOf(goal, db = prisma, now = Date.now()) {
  return goalProgress(goal, await goalTotals(goal, db, now), now);
}

// Only what the bar shows leaves quickpay: no goal id (the overlay feed must not hand out the id that the token-free
// progress route answers to) and no count of payments. The custom label and colors are the Pro look: after a
// downgrade they stay stored but the bar shows the default look (ownerPro is set by the lookups below).
export function publicGoal(goal, progress) {
  const { supporters: _count, ...shown } = progress;
  const look = readGoalLook(goal.look, goal.ownerPro !== false);
  return { title: goal.title, ...shown, label: look?.label ?? null, colors: look ? { accent: look.accent, background: look.background, text: look.text } : null };
}

async function liveOwner(userId, db) {
  const owner = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true, ...PLAN_FIELDS } });
  return owner && !owner.deletedAt ? owner : null;
}

async function withOwner(goal, db) {
  if (!goal) return null;
  const owner = await liveOwner(goal.ownerId, db);
  return owner ? { ...goal, ownerPro: planAllows(owner, "branding") } : null;
}

export async function goalByOverlayToken(token, db = prisma) {
  if (!OVERLAY_TOKEN.test(String(token ?? ""))) return null;
  return withOwner(await db.goal.findUnique({ where: { overlayToken: token }, select: GOAL_SELECT }), db);
}

export async function goalById(id, db = prisma) {
  if (typeof id !== "string" || !/^goal_[a-f0-9]{16}$/.test(id)) return null;
  return withOwner(await db.goal.findUnique({ where: { id }, select: GOAL_SELECT }), db);
}

// Everything a seller can link to a goal: buttons on their websites and products in servers they own.
export async function sellableProducts(userId, db = prisma) {
  const [buttons, guildProducts] = await Promise.all([
    db.checkoutButton.findMany({
      where: { website: { ownerId: userId } },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, price: true, currency: true, tipSettings: true, locale: true, website: { select: { id: true, name: true, domain: true, locale: true } } },
    }),
    db.guildProduct.findMany({
      where: { guild: { ownerId: userId } },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, price: true, currency: true, active: true, tipSettings: true, guild: { select: { id: true, name: true } } },
    }),
  ]);
  return {
    buttons: buttons.map((button) => ({
      id: button.id,
      name: button.name,
      price: Number(button.price),
      currency: button.currency,
      tip: tipSettingsOf(button.tipSettings, button.currency),
      locale: button.locale ?? null,
      siteLocale: button.website.locale,
      place: button.website.name || button.website.domain,
      placeId: button.website.id,
    })),
    guildProducts: guildProducts.map((product) => ({
      id: product.id,
      name: product.name,
      price: Number(product.price),
      currency: product.currency,
      active: product.active,
      tip: tipSettingsOf(product.tipSettings, product.currency),
      place: product.guild.name || "Discord server",
      placeId: product.guild.id,
    })),
  };
}
