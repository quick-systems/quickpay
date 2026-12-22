import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";
import { analyticsDaysFor } from "@/lib/plans";
import { dailyPerformance, productPerformance } from "@/lib/product-performance";
import { stockByButton } from "@/lib/product-stock";

// Product performance for the website's product list. Without ?button the numbers for every product (every plan);
// with ?button=<id> that product's sales per day, which is advanced analytics.
export async function GET(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, ownerId: true, owner: { select: PLAN_FIELDS }, buttons: { select: { id: true } } },
  });
  if (!website) return fail("Unknown website", 404);

  const days = analyticsDaysFor(website.owner);
  const buttonId = new URL(request.url).searchParams.get("button");
  if (buttonId) {
    if (!website.buttons.some((button) => button.id === buttonId)) return fail("Unknown button", 404);
    const advanced = featureCheck(website.owner, "advancedAnalytics");
    if (!advanced.allowed) return planErrorResponse(new PlanLimitError(advanced.message, { code: "plan_feature", upgrade: advanced.upgrade }));
    return ok({ days, button: buttonId, daily: await dailyPerformance(prisma, { sellerId: website.ownerId, buttonId, days }) });
  }

  const ids = website.buttons.map((button) => button.id);
  const [products, stock] = await Promise.all([
    productPerformance(prisma, { sellerId: website.ownerId, websiteId: website.id, buttonIds: ids, days }),
    stockByButton(prisma, ids),
  ]);
  return ok({ days, products, stock });
}
