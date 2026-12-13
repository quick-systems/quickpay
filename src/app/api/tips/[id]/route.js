import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";

// Hiding a tip keeps the payment and the amount but takes its message off overlays and announcements.
export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (typeof body?.hidden !== "boolean") return fail("Say whether the message is hidden");

  const { id } = await params;
  const updated = await prisma.tip.updateMany({ where: { id, sellerId: session.user.id }, data: { hidden: body.hidden } });
  if (!updated.count) return fail("Unknown tip", 404);
  return ok({ tip: { id, hidden: body.hidden } });
}
