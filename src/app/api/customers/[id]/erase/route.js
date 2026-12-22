import { ok, fail } from "@/lib/api";
import { apiWorkspace, recordTeamEvent } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ERASE_REASONS, eraseBlockers, eraseCustomer, findCustomer } from "@/lib/customers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ERASE_CONFIRMATION = "erase";

/**
 * Erases a customer's personal data from this seller's records (a data subject erasure request). The owner or a
 * member with customers.manage, after typing the confirmation word. Refused while the customer has a role, a
 * subscription or a dispute that still needs their identifiers; amounts and payment ids stay for accounting.
 */
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return workspace.response;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (String(body?.confirm ?? "").trim().toLowerCase() !== ERASE_CONFIRMATION) return fail("Type erase to confirm");
  const limit = await rateLimit(`customer-erase:${workspace.userId}`, { limit: 20, windowMs: 60 * 60_000, failClosed: true });
  if (!limit.ok) return fail("Too many requests", 429);

  const { id } = await params;
  const customer = await findCustomer(prisma, workspace.sellerId, id);
  if (!customer) return fail("Unknown customer", 404);
  const reasons = await eraseBlockers(prisma, workspace.sellerId, customer);
  if (reasons.length > 0) {
    return Response.json({ error: true, message: ERASE_REASONS[reasons[0]], reasons: reasons.map((reason) => ERASE_REASONS[reason]) }, { status: 409 });
  }

  const erased = await eraseCustomer(prisma, workspace.sellerId, customer);
  await recordTeamEvent(prisma, {
    sellerId: workspace.sellerId,
    actorId: workspace.userId,
    action: "customer.erased",
    detail: { sales: erased.sales, subscriptions: erased.subscriptions, notes: erased.notes },
  });
  return ok({ erased });
}
