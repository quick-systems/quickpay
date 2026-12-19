import { createHash, randomBytes } from "node:crypto";

import { msg } from "@/lib/i18n";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";

// Team access. The seller's own account is the owner of its workspace and can do everything. Members
// act inside the seller's workspace with the permissions of their role, checked on the server for every
// page and API call that supports a workspace. Everything else (billing, the plan, Stripe and payouts,
// Discord servers, tips settings, account deletion, the team itself) stays with the owner: those pages
// and routes only ever read the signed-in user's own account.

export const TEAM_ROLES = Object.freeze(["admin", "developer", "support", "viewer"]);

export const PERMISSIONS = Object.freeze([
  "sales.view",
  "sales.export",
  "sales.refund",
  "sales.redeliver",
  "affiliates.view",
  "affiliates.manage",
  "websites.manage",
  "webhooks.view",
  "webhooks.retry",
  "exports.manage",
]);

const ROLE_PERMISSIONS = Object.freeze({
  admin: new Set(PERMISSIONS),
  developer: new Set(["sales.view", "websites.manage", "webhooks.view", "webhooks.retry"]),
  support: new Set(["sales.view", "sales.redeliver", "affiliates.view", "webhooks.view", "webhooks.retry"]),
  viewer: new Set(["sales.view", "sales.export", "affiliates.view"]),
});

export const ROLE_LABELS = Object.freeze({
  owner: msg("Owner"),
  admin: msg("Admin"),
  developer: msg("Developer"),
  support: msg("role::Support"),
  viewer: msg("Viewer"),
});

export const ROLE_SUMMARIES = Object.freeze({
  admin: msg("Sales, refunds, exports, affiliates, websites and webhooks. No billing, payouts or team changes."),
  developer: msg("Websites, checkout settings and webhooks, and read-only sales."),
  support: msg("Sales, redelivering orders and retrying webhooks. No refunds."),
  viewer: msg("Read-only sales and affiliates, and sales exports."),
});

export const isTeamRole = (value) => TEAM_ROLES.includes(value);

/** Whether a role may do something. The owner may do everything, including what no member can. */
export function can(role, permission) {
  if (role === "owner") return true;
  return Boolean(ROLE_PERMISSIONS[role]?.has(permission));
}

export const permissionsOf = (role) => (role === "owner" ? [...PERMISSIONS, "team.manage"] : [...(ROLE_PERMISSIONS[role] ?? [])]);

export const WORKSPACE_COOKIE = "qp_workspace";
export const INVITE_DAYS = 7;
export const INVITE_TOKEN_BYTES = 32;
export const MAX_OPEN_INVITES = 10;
export const TEAM_EVENT_DAYS = 365;
const USERNAME = /^[a-z0-9_.]{2,32}$/;

export const hashInviteToken = (token) => createHash("sha256").update(String(token ?? ""), "utf8").digest("hex");

export function newInviteToken() {
  const token = randomBytes(INVITE_TOKEN_BYTES).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export const looksLikeInviteToken = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);

/** A Discord username an invitation can be limited to, or null. Discord usernames are lowercase. */
export function inviteUsername(value) {
  if (value == null || value === "") return { value: null };
  const name = String(value).trim().replace(/^@/, "").toLowerCase();
  if (!name) return { value: null };
  return USERNAME.test(name) ? { value: name } : { error: msg("That is not a Discord username") };
}

/** Why an invitation cannot be used, or null when it can. */
export function inviteProblem(invite, user, now = new Date()) {
  if (!invite) return "unknown";
  if (invite.revokedAt) return "revoked";
  if (invite.acceptedAt) return "used";
  if (new Date(invite.expiresAt).getTime() <= now.getTime()) return "expired";
  if (invite.sellerId === user?.id) return "own";
  if (invite.discordUsername && String(user?.discordUsername ?? "").toLowerCase() !== invite.discordUsername) return "username";
  return null;
}

/**
 * Members the seller's plan covers right now, oldest first. When a plan shrinks, the newest members are
 * paused (kept, but without access) until the seller upgrades or removes someone.
 */
export function seatState(members, seller) {
  const limit = quickpayLimits(seller).teamMembers;
  const ordered = [...members].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || String(a.id).localeCompare(String(b.id)));
  return { limit, active: new Set(ordered.slice(0, limit).map((member) => member.id)), paused: new Set(ordered.slice(limit).map((member) => member.id)) };
}

const OWN = (userId) => ({ sellerId: userId, role: "owner", own: true, sellerName: null });

/**
 * The workspace the signed-in user acts in. The cookie only says which one they asked for: membership,
 * the seller's account state and the plan's seats are checked against the database every time.
 */
export async function resolveWorkspace(db, userId, requested) {
  if (!requested || requested === userId) return OWN(userId);
  const member = await db.teamMember.findUnique({
    where: { sellerId_userId: { sellerId: String(requested), userId } },
    select: { id: true, role: true, createdAt: true, seller: { select: { name: true, deletedAt: true, ...PLAN_FIELDS } } },
  });
  if (!member || member.seller.deletedAt || !isTeamRole(member.role)) return OWN(userId);
  const team = await db.teamMember.findMany({ where: { sellerId: String(requested) }, select: { id: true, createdAt: true } });
  if (!seatState(team, member.seller).active.has(member.id)) return { ...OWN(userId), paused: { sellerId: String(requested), sellerName: member.seller.name } };
  return { sellerId: String(requested), role: member.role, own: false, sellerName: member.seller.name };
}

/** The workspaces a user can switch to: their own, then every team they are on. */
export async function workspacesOf(db, userId) {
  const memberships = await db.teamMember.findMany({
    where: { userId, seller: { deletedAt: null } },
    orderBy: { createdAt: "asc" },
    select: { sellerId: true, role: true, seller: { select: { name: true } } },
  });
  return memberships.map((member) => ({ sellerId: member.sellerId, role: member.role, sellerName: member.seller.name }));
}

export async function recordTeamEvent(db, { sellerId, actorId = null, action, targetUserId = null, detail = {} }) {
  try {
    await db.teamEvent.create({ data: { sellerId, actorId, action, targetUserId, detail } });
  } catch (error) {
    console.error("could not record the team event:", error?.message || error);
  }
}

export async function pruneTeamData(db, now = new Date()) {
  const eventsBefore = new Date(now.getTime() - TEAM_EVENT_DAYS * 86_400_000);
  const invitesBefore = new Date(now.getTime() - 30 * 86_400_000);
  await db.teamEvent.deleteMany({ where: { createdAt: { lt: eventsBefore } } });
  // Invitations that can no longer be used are kept a month so the owner sees what happened to them.
  await db.teamInvite.deleteMany({
    where: { OR: [{ acceptedAt: { lt: invitesBefore } }, { revokedAt: { lt: invitesBefore } }, { expiresAt: { lt: invitesBefore } }] },
  });
}
