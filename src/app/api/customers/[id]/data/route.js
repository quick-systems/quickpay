import { apiWorkspace, recordTeamEvent } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { customerDataExport, findCustomer } from "@/lib/customers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Everything quickpay holds about one customer for this seller, as JSON, for a data subject access request.
 * The owner or a member with customers.manage, on every plan (answering such a request is the seller's legal
 * duty). Each download leaves a team event for the owner.
 */
export async function GET(_request, { params }) {
  const workspace = await apiWorkspace("customers.manage");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });
  const limit = await rateLimit(`customer-data:${workspace.userId}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limit.ok) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  const { id } = await params;
  const customer = await findCustomer(prisma, workspace.sellerId, id);
  if (!customer) return new Response("Not found", { status: 404 });

  const data = await customerDataExport(prisma, workspace.sellerId, customer);
  await recordTeamEvent(prisma, {
    sellerId: workspace.sellerId,
    actorId: workspace.userId,
    action: "customer.exported",
    detail: { purchases: data.purchases.length },
  });
  return new Response(`${JSON.stringify(data, null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="quickpay-customer-${customer.id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
