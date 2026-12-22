import { randomUUID } from "node:crypto";

import { adminSession, isAdminConfigured, signAdminToken } from "@/lib/admin-auth";
import { isSandboxId } from "@/lib/embed-sandbox";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";

export const EMBED_TEST_TTL_MS = 30 * 60_000;
export const EMBED_TEST_LIMIT = Object.freeze({ limit: 10, windowMs: 10 * 60_000 });
export const EMBED_PAGE_LIMIT = Object.freeze({ limit: 120, windowMs: 10 * 60_000 });

// The admin panel is gated by the admin password; the test tool also needs the admin's own quickpay account.
export async function adminUser() {
  if (!isAdminConfigured()) return { status: 404 };
  const admin = await adminSession();
  if (!admin) return { status: 404 };
  const session = await getSession();
  const id = session?.user?.id;
  if (!id) return { status: 401 };
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, deletedAt: true } });
  if (!user || user.deletedAt) return { status: 401 };
  return { user, session: admin.tag };
}

export async function ownWebsites(userId) {
  const rows = await prisma.website.findMany({
    where: { ownerId: userId, owner: { deletedAt: null } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      domain: true,
      buttons: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, price: true, currency: true } },
    },
  });
  return rows.map((site) => ({
    id: site.id,
    domain: site.domain,
    buttons: site.buttons.map((button) => ({ id: button.id, name: button.name, price: Number(button.price), currency: button.currency })),
  }));
}

export async function ownButton(userId, websiteId, buttonId) {
  if (!userId || !isSandboxId(websiteId) || !isSandboxId(buttonId)) return null;
  return prisma.checkoutButton.findFirst({
    where: { id: buttonId, websiteId, website: { ownerId: userId, owner: { deletedAt: null } } },
    select: { id: true, name: true, websiteId: true },
  });
}

export async function startEmbedTest(userId, body) {
  const limit = await rateLimit(`embed-test:${userId}`, { ...EMBED_TEST_LIMIT, failClosed: true });
  if (!limit.ok) return { status: 429, retryAfter: limit.retryAfter };

  const button = await ownButton(userId, body?.websiteId, body?.buttonId);
  if (!button) return { status: 404, message: "Pick one of your own websites and buttons" };

  await prisma.adminAuditLog.create({
    data: {
      id: `aud_${randomUUID().replace(/-/g, "")}`,
      actorId: userId,
      app: "quickpay",
      action: "embed_test",
      targetType: "website",
      targetId: button.websiteId,
      detail: { buttonId: button.id, dryRun: true },
    },
  });

  return {
    token: signAdminToken({ uid: userId, w: button.websiteId, b: button.id }, EMBED_TEST_TTL_MS),
    expiresInMs: EMBED_TEST_TTL_MS,
  };
}
