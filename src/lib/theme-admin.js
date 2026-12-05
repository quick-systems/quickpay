export const THEME_ADMIN_ROLE = "themes_admin";
export const ADMIN_ROLES = [THEME_ADMIN_ROLE];
export const ADMIN_APPS = ["quickpay", "quickshop"];

const ACTION = /^[a-z][a-z0-9_]{0,63}$/;
const TARGET_TYPE = /^[a-z][a-z_]{0,31}$/;

export function themeAdminIds(env = process.env) {
  return new Set(
    String(env.ADMIN_THEME_USER_IDS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
}

async function discordAccountId(prisma, userId) {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "discord" },
    select: { providerAccountId: true },
  });
  return account?.providerAccountId ? String(account.providerAccountId) : null;
}

export async function themeAdminSource(user, { prisma, env = process.env } = {}) {
  if (!user?.id || user.deletedAt) return null;
  const allowlist = themeAdminIds(env);
  if (allowlist.has(user.id)) return "env";
  const role = await prisma.adminRole.findUnique({
    where: { userId_role: { userId: user.id, role: THEME_ADMIN_ROLE } },
    select: { userId: true },
  });
  if (role) return "role";
  if (!allowlist.size) return null;
  const discordId = await discordAccountId(prisma, user.id);
  return discordId && allowlist.has(discordId) ? "env" : null;
}

export async function isThemeAdmin(user, options = {}) {
  return Boolean(await themeAdminSource(user, options));
}

export async function requireThemeAdmin(session, { prisma, env = process.env } = {}) {
  const userId = session?.user?.id;
  if (typeof userId !== "string" || !userId) {
    return { status: 401, message: "Sign in with Discord to manage themes" };
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, discordUsername: true, deletedAt: true },
  });
  if (!user || user.deletedAt) return { status: 401, message: "Sign in with Discord to manage themes" };
  const source = await themeAdminSource(user, { prisma, env });
  if (!source) return { status: 403, message: "This account does not have the themes_admin role" };
  return { admin: { id: user.id, name: user.name ?? null, discordUsername: user.discordUsername ?? null, source } };
}

export function auditRow({ actorId = null, app, action, targetType, targetId = null, detail = {} }) {
  if (!ADMIN_APPS.includes(app)) throw new Error("Unknown admin app");
  if (!ACTION.test(String(action))) throw new Error("Invalid audit action");
  if (!TARGET_TYPE.test(String(targetType))) throw new Error("Invalid audit target type");
  return {
    actorId: actorId ? String(actorId) : null,
    app,
    action,
    targetType,
    targetId: targetId === null || targetId === undefined ? null : String(targetId).slice(0, 200),
    detail: detail && typeof detail === "object" && !Array.isArray(detail) ? detail : {},
  };
}

export function writeAudit(db, entry) {
  return db.adminAuditLog.create({ data: auditRow(entry) });
}
