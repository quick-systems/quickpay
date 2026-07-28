import crypto from "crypto";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Regenerates the website's webhook signing secret. */
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: session.user.id },
    select: { id: true },
  });
  if (!website) return fail("Unknown website", 404);

  const secret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  await prisma.website.update({ where: { id }, data: { webhookSecret: secret } });

  return ok({ secret });
}
