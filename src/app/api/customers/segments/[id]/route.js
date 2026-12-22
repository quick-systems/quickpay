import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Deletes a saved segment. Allowed on every plan, so a seller who downgraded can still tidy up. */
export async function DELETE(_request, { params }) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const removed = await prisma.customerSegment.deleteMany({ where: { id: String(id), sellerId: workspace.sellerId } });
  if (!removed.count) return fail("Unknown segment", 404);
  return ok({ removed: true });
}
