import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";

export const newOverlayToken = () => randomBytes(24).toString("base64url");

export async function tipSettingsFor(userId, db = prisma) {
  const existing = await db.tipSettings.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await db.tipSettings.create({ data: { userId, alertToken: newOverlayToken() } });
  } catch (error) {
    if (error?.code !== "P2002") throw error;
    return db.tipSettings.findUnique({ where: { userId } });
  }
}
