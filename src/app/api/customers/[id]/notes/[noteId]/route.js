import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { customerKeys, findCustomer } from "@/lib/customers";

export const dynamic = "force-dynamic";

/** Deletes a note about a customer. Allowed on every plan. */
export async function DELETE(_request, { params }) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return workspace.response;
  const { id, noteId } = await params;
  const customer = await findCustomer(prisma, workspace.sellerId, id);
  if (!customer) return fail("Unknown customer", 404);
  const removed = await prisma.customerNote.deleteMany({
    where: { id: String(noteId), sellerId: workspace.sellerId, customerKey: { in: customerKeys(customer) } },
  });
  if (!removed.count) return fail("Unknown note", 404);
  return ok({ removed: true });
}
