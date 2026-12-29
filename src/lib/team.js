import { createHash, randomBytes } from "node:crypto";

import { msg } from "@/lib/i18n";
import { PLAN_FIELDS, featureCheck, quickpayLimits } from "@/lib/plan-features";

// Team access. The seller's own account is the owner of its workspace and can do everything. Members
// act inside the seller's workspace with the permissions of their role, checked on the server for every
// page and API call that supports a workspace. Everything else (billing, the plan, Stripe and payouts,
// Discord servers, tips settings, account deletion, the team itself) stays with the owner: those pages
// and routes only ever read the signed-in user's own account.
//
// On Network the owner can give a member their own set of permissions instead of the role's (advanced roles).
// The set can only hold PERMISSIONS: what stays with the owner (OWNER_ONLY) can never be granted. When the plan
// drops below Network the stored set is kept but ignored, and the role's defaults apply again.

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
  "customers.view",
  "customers.manage",
]);

/** What only the account owner can ever do. Never part of a role or a member's own permission set. */
export const OWNER_ONLY = Object.freeze(["team.manage", "billing.manage", "payouts.manage", "account.delete", "stripe.manage"]);

const ROLE_PERMISSIONS = Object.freeze({
  admin: new Set(PERMISSIONS),
  developer: new Set(["sales.view", "websites.manage", "webhooks.view", "webhooks.retry"]),
  support: new Set(["sales.view", "sales.redeliver", "affiliates.view", "webhooks.view", "webhooks.retry", "customers.view"]),
  viewer: new Set(["sales.view", "sales.export", "affiliates.view", "customers.view"]),
});

export const ROLE_LABELS = Object.freeze({
  owner: msg("Owner"),
  admin: msg("Admin"),
  developer: msg("Developer"),
  support: msg("role::Support"),
  viewer: msg("Viewer"),
});

export const ROLE_SUMMARIES = Object.freeze({
  admin: msg("Sales, refunds, customers, exports, affiliates, websites and webhooks. No billing, payouts or team changes."),
  developer: msg("Websites, checkout settings and webhooks, and read-only sales."),
  support: msg("Sales, customers, redelivering orders and retrying webhooks. No refunds."),
  viewer: msg("Read-only sales, customers and affiliates, and sales exports."),
});

export const PERMISSION_LABELS = Object.freeze({
  "sales.view": msg("See sales"),
  "sales.export": msg("Export sales"),
  "sales.refund": msg("Refund sales"),
  "sales.redeliver": msg("Redeliver orders"),
  "affiliates.view": msg("See affiliates"),
  "affiliates.manage": msg("Manage affiliates"),
  "websites.manage": msg("Manage websites"),
  "webhooks.view": msg("See webhook deliveries"),
  "webhooks.retry": msg("Retry webhook deliveries"),
  "exports.manage": msg("Manage scheduled exports"),
  "customers.view": msg("See customers"),
  "customers.manage": msg("Manage customers, notes and data requests"),
});

export const isTeamRole = (value) => TEAM_ROLES.includes(value);

const GRANTABLE = new Set(PERMISSIONS);

/**
 * A member's own permission set as the owner sends it: { value } with the permissions in PERMISSIONS order,
 * or { error } when it names anything that is not a member permission (owner-only ones included).
 */
export function customPermissionsInput(value) {
  if (value == null) return { value: [] };
  if (!Array.isArray(value) || value.length > PERMISSIONS.length * 2) return { error: msg("Choose permissions from the list") };
  const asked = new Set();
  for (const item of value) {
    if (typeof item !== "string") return { error: msg("Choose permissions from the list") };
    if (OWNER_ONLY.includes(item)) return { error: msg("Only the account owner can have that permission") };
    if (!GRANTABLE.has(item)) return { error: msg("Choose permissions from the list") };
    asked.add(item);
  }
  return { value: PERMISSIONS.filter((permission) => asked.has(permission)) };
}

/** Whether the seller's plan lets the owner give members their own permissions. */
export const customPermissionsAllowed = (seller) => featureCheck(seller, "advancedRoles").allowed;

/**
 * What a member may do in a seller's workspace: their own permission set when the seller's plan includes
 * advanced roles and one is stored, otherwise the role's defaults. Anything outside PERMISSIONS is dropped,
 * so a stored set can never reach an owner-only permission.
 */
export function effectivePermissions(member, seller) {
  const stored = Array.isArray(member?.permissions) ? member.permissions.filter((permission) => GRANTABLE.has(permission)) : [];
  if (stored.length > 0 && customPermissionsAllowed(seller)) return { permissions: PERMISSIONS.filter((permission) => stored.includes(permission)), custom: true };
  return { permissions: [...(ROLE_PERMISSIONS[member?.role] ?? [])], custom: false };
}

/**
 * Whether someone may do something. Takes a workspace from resolveWorkspace (its effective permissions decide)
 * or a bare role name (the role's defaults). The owner may do everything, including what no member can.
 */
export function can(subject, permission) {
  if (subject === "owner" || (subject && typeof subject === "object" && subject.role === "owner" && subject.own !== false)) return true;
  if (typeof subject === "string") return Boolean(ROLE_PERMISSIONS[subject]?.has(permission));
  if (!subject || !GRANTABLE.has(permission)) return false;
  if (Array.isArray(subject.permissions)) return subject.permissions.includes(permission);
  return Boolean(ROLE_PERMISSIONS[subject.role]?.has(permission));
}

/** The permissions of a workspace (its effective set) or of a role name (the role's defaults). */
export function permissionsOf(subject) {
  const role = typeof subject === "string" ? subject : subject?.role;
  if (role === "owner" && (typeof subject === "string" || subject.own !== false)) return [...PERMISSIONS, "team.manage"];
  if (subject && typeof subject === "object" && Array.isArray(subject.permissions)) return subject.permissions.filter((permission) => GRANTABLE.has(permission));
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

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

const OWN = (userId) => ({ sellerId: userId, role: "owner", own: true, sellerName: null, permissions: permissionsOf("owner"), custom: false });

/**
 * The workspace the signed-in user acts in. The cookie only says which one they asked for: membership,
 * the seller's account state and the plan's seats are checked against the database every time.
 */
export async function resolveWorkspace(db, userId, requested) {
  if (!requested || requested === userId) return OWN(userId);
  const member = await db.teamMember.findUnique({
    where: { sellerId_userId: { sellerId: String(requested), userId } },
    select: { id: true, role: true, permissions: true, createdAt: true, seller: { select: { name: true, deletedAt: true, ...PLAN_FIELDS } } },
  });
  if (!member || member.seller.deletedAt || !isTeamRole(member.role)) return OWN(userId);
  const team = await db.teamMember.findMany({ where: { sellerId: String(requested) }, select: { id: true, createdAt: true } });
  if (!seatState(team, member.seller).active.has(member.id)) return { ...OWN(userId), paused: { sellerId: String(requested), sellerName: member.seller.name } };
  const { permissions, custom } = effectivePermissions(member, member.seller);
  return { sellerId: String(requested), role: member.role, own: false, sellerName: member.seller.name, permissions, custom };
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
  // Deleting an account leaves its places on other teams; they would keep taking the seller's seats.
  await db.teamMember.deleteMany({ where: { user: { deletedAt: { not: null } } } });
  // Invitations that can no longer be used are kept a month so the owner sees what happened to them.
  await db.teamInvite.deleteMany({
    where: { OR: [{ acceptedAt: { lt: invitesBefore } }, { revokedAt: { lt: invitesBefore } }, { expiresAt: { lt: invitesBefore } }] },
  });
}
