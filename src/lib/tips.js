import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";

export const newOverlayToken = () => randomBytes(24).toString("base64url");

// Settings made before the supporters widget existed get its link the first time they are read. Two readers at
// once both try, and only the first write lands, so the link never changes under a running overlay.
async function withSupportersToken(settings, db) {
  if (!settings || settings.supportersToken) return settings;
  await db.tipSettings.updateMany({ where: { userId: settings.userId, supportersToken: null }, data: { supportersToken: newOverlayToken() } });
  return db.tipSettings.findUnique({ where: { userId: settings.userId } });
}

export async function tipSettingsFor(userId, db = prisma) {
  const existing = await db.tipSettings.findUnique({ where: { userId } });
  if (existing) return withSupportersToken(existing, db);
  try {
    return await db.tipSettings.create({ data: { userId, alertToken: newOverlayToken(), supportersToken: newOverlayToken() } });
  } catch (error) {
    if (error?.code !== "P2002") throw error;
    return withSupportersToken(await db.tipSettings.findUnique({ where: { userId } }), db);
  }
}
