import crypto from "crypto";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const userId = session.user.id;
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
