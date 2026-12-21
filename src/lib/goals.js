import { prisma } from "@/lib/prisma";
import { goalProgress, goalSalesWhere } from "@/lib/goal-progress";
import { OVERLAY_TOKEN } from "@/lib/tip-feed";
import { tipSettingsOf } from "@/lib/tip-input";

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
  createdAt: true,
};

export async function goalTotals(goal, db = prisma) {
  const where = goalSalesWhere(goal);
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

export async function progressOf(goal, db = prisma) {
  return goalProgress(goal, await goalTotals(goal, db));
}

// Only what the bar shows leaves quickpay: no goal id (the overlay feed must not hand out the id that the token-free
// progress route answers to) and no count of payments.
export function publicGoal(goal, progress) {
  const { supporters: _count, ...shown } = progress;
  return { title: goal.title, ...shown };
}

async function liveOwner(userId, db) {
  const owner = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  return Boolean(owner && !owner.deletedAt);
}

export async function goalByOverlayToken(token, db = prisma) {
  if (!OVERLAY_TOKEN.test(String(token ?? ""))) return null;
  const goal = await db.goal.findUnique({ where: { overlayToken: token }, select: GOAL_SELECT });
  if (!goal || !(await liveOwner(goal.ownerId, db))) return null;
  return goal;
}

export async function goalById(id, db = prisma) {
  if (typeof id !== "string" || !/^goal_[a-f0-9]{16}$/.test(id)) return null;
  const goal = await db.goal.findUnique({ where: { id }, select: GOAL_SELECT });
  if (!goal || !(await liveOwner(goal.ownerId, db))) return null;
  return goal;
}

// Everything a seller can link to a goal: buttons on their websites and products in servers they own.
export async function sellableProducts(userId, db = prisma) {
  const [buttons, guildProducts] = await Promise.all([
    db.checkoutButton.findMany({
      where: { website: { ownerId: userId } },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, price: true, currency: true, tipSettings: true, website: { select: { id: true, name: true, domain: true } } },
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
