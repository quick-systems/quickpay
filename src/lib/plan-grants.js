import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { PLAN_FIELDS, planFromKey, planStatus } from "@/lib/plans";

export const GRANT_NOTE_MAX = 200;
const MAX_YEARS = 10;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const SELLER_SELECT = { id: true, name: true, email: true, discordUsername: true, stripeSubscriptionId: true, ...PLAN_FIELDS, grantedPlanNote: true };

/** Checks what an admin typed: Pro or Network, an optional last day (UTC) and a short note. */
export function parseGrant(body, now = new Date()) {
  const plan = planFromKey(body?.plan);
  if (plan !== "PRO" && plan !== "NETWORK") return { error: "Choose Pro or Network" };

  let until = null;
  const day = body?.until == null ? "" : String(body.until).trim();
  if (day) {
    const match = DAY.exec(day);
    if (!match) return { error: "Pick the last day of the grant, or leave it empty for no end date" };
    const [year, month, date] = match.slice(1).map(Number);
    until = new Date(Date.UTC(year, month - 1, date, 23, 59, 59, 999));
    if (until.getUTCMonth() !== month - 1 || until.getUTCDate() !== date) return { error: "That day does not exist" };
    if (until.getTime() <= now.getTime()) return { error: "The last day has to be today or later" };
    if (year > now.getUTCFullYear() + MAX_YEARS) return { error: `Pick a day within ${MAX_YEARS} years, or leave it empty for no end date` };
  }

  const note = String(body?.note ?? "").replace(/\s+/g, " ").trim();
  if (!note) return { error: "Add a short note on why" };
  if (note.length > GRANT_NOTE_MAX) return { error: `Keep the note under ${GRANT_NOTE_MAX} characters` };

  return { grant: { plan, until, note } };
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

const stored = (user) => (user?.grantedPlan ? { plan: user.grantedPlan, until: iso(user.grantedPlanUntil), note: user.grantedPlanNote ?? null } : null);

/** A seller as the admin panel shows them: subscription, grant and the plan that applies now. */
export function sellerView(user, now = new Date()) {
  const status = planStatus(user, now);
  const grant = stored(user);
  return {
    id: user.id,
    name: user.name ?? null,
    email: user.email ?? null,
    discordUsername: user.discordUsername ?? null,
    subscribed: status.subscribed,
    hasSubscription: Boolean(user.stripeSubscriptionId),
    plan: status.plan,
    granted: status.granted,
    grant: grant ? { ...grant, active: Boolean(status.grant) } : null,
  };
}

export async function listPlanGrants(now = new Date()) {
  const rows = await prisma.user.findMany({
    where: { grantedPlan: { not: null }, deletedAt: null },
    select: SELLER_SELECT,
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return rows.map((row) => sellerView(row, now));
}

export async function findSellers(query, now = new Date()) {
  const text = String(query ?? "").trim().slice(0, 100);
  if (text.length < 2) return [];
  const like = { contains: text, mode: "insensitive" };
  const rows = await prisma.user.findMany({
    where: { deletedAt: null, OR: [{ id: text }, { email: like }, { name: like }, { discordUsername: like }] },
    select: SELLER_SELECT,
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return rows.map((row) => sellerView(row, now));
}

/**
 * Gives, changes or, with grant null, revokes a seller's granted plan, and records it in the admin
 * audit log in the same transaction. accountType is left to the Stripe webhook.
 */
export async function savePlanGrant({ actorId, userId, grant, via = "admin" }) {
  if (!userId || typeof userId !== "string") return { status: 400, message: "Pick a seller" };
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null }, select: SELLER_SELECT });
    if (!user) return { status: 404, message: "No such seller" };
    const before = stored(user);
    if (!grant && !before) return { status: 409, message: "This seller has no granted plan" };

    const data = grant
      ? { grantedPlan: grant.plan, grantedPlanUntil: grant.until, grantedPlanNote: grant.note }
      : { grantedPlan: null, grantedPlanUntil: null, grantedPlanNote: null };
    const written = await tx.user.updateMany({ where: { id: userId, deletedAt: null }, data });
    if (written.count !== 1) throw new Error(`plan grant for ${userId} matched ${written.count} rows`);

    await tx.adminAuditLog.create({
      data: {
        id: `aud_${randomUUID().replace(/-/g, "")}`,
        actorId: actorId ?? null,
        app: "quickpay",
        action: !grant ? "plan_grant_revoked" : before ? "plan_grant_changed" : "plan_granted",
        targetType: "user",
        targetId: userId,
        detail: { before, after: stored(data), via },
      },
    });
    return { seller: sellerView({ ...user, ...data }) };
  });
}
