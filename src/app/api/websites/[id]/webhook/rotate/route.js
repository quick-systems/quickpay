import crypto from "crypto";

import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const userId = workspace.sellerId;
  const secret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  const outcome = await prisma.$transaction(async (tx) => {
    const live = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, deletionRequestedAt: null },
      data: { updatedAt: new Date() },
    });
    if (live.count === 0) return "closed";
    const updated = await tx.website.updateMany({ where: { id, ownerId: userId }, data: { webhookSecret: secret } });
    return updated.count === 0 ? "unknown" : "rotated";
  });
  if (outcome === "closed") return fail("This account is being deleted", 409);
  if (outcome === "unknown") return fail("Unknown website", 404);

  return ok({ secret });
}
