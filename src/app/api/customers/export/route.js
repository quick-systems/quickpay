import { apiWorkspace, can } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { readCustomerFilters } from "@/lib/customer-filters";
import { customerRows, customersCsv } from "@/lib/customers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// The most customers one download holds. A seller with more narrows the list with the filters first.
const MAX_ROWS = 50_000;

/** The customer list as CSV, with the page's filters. Pro and Network (exports), and a role that may export sales. */
export async function GET(request) {
  const workspace = await apiWorkspace("customers.view");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });
  if (!can(workspace, "sales.export")) return new Response("Not allowed", { status: 403 });

  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
  const plan = featureCheck(seller, "exports");
  if (!plan.allowed) return new Response(plan.message, { status: 403 });
  const limit = await rateLimit(`customers-export:${workspace.userId}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.ok) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readCustomerFilters(params);
  const { rows } = await customerRows(prisma, workspace.sellerId, filters, { limit: MAX_ROWS, offset: 0 });
  return new Response(customersCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="quickpay-customers.csv"',
      "Cache-Control": "no-store",
    },
  });
}
