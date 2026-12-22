import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";
import { buttonOptionsOf, parseButtonOptions } from "@/lib/button-schedule";
import { withActiveSlots } from "@/lib/product-slots";
import { stockLeft } from "@/lib/product-stock";
import { closeButtonCheckouts } from "@/lib/button-checkouts";

const OPTIONS = { active: true, stockLimit: true, stockTaken: true, maxQuantity: true, publishAt: true, unpublishAt: true };

// A website product's selling options: switched on or off, stock, quantity per order and its sale window.
// Switching a product on takes an active-product slot. Quantity and schedule need advanced product options to set;
// values already set keep working, and can be cleared, on any plan.
export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const button = await prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: workspace.sellerId } },
    select: {
      id: true,
      tipSettings: true,
      interval: true,
      ...OPTIONS,
      website: { select: { id: true, owner: { select: { stripeAccountId: true, ...PLAN_FIELDS } } } },
    },
  });
  if (!button) return fail("Unknown button", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const advanced = featureCheck(button.website.owner, "advancedProducts");
  const parsed = parseButtonOptions(body, { current: button, advanced: advanced.allowed });
  if (parsed.feature) return planErrorResponse(new PlanLimitError(advanced.message, { code: "plan_feature", upgrade: advanced.upgrade }));
  if (parsed.error) return fail(parsed.error);
  // A subscription bills one unit per period until it is canceled, so a stock count or a quantity has no meaning for it.
  const recurring = button.interval === "month" || button.interval === "year";
  if (recurring && ((parsed.data.stockLimit ?? null) !== null || (parsed.data.maxQuantity ?? null) > 1)) {
    return fail("Subscriptions cannot have stock or a quantity");
  }

  const activating = parsed.data.active === true && button.active === false;
  const saved = await withActiveSlots(prisma, workspace.sellerId, activating ? 1 : 0, (tx) =>
    tx.checkoutButton.update({ where: { id }, data: parsed.data, select: { id: true, ...OPTIONS } })
  );
  if (saved.refused) return saved.refused;

  // Switched off: checkouts still open for it are closed, so nobody pays for a product that is off. Paid sales stay.
  const closedCheckouts =
    parsed.data.active === false && button.active !== false
      ? await closeButtonCheckouts(button.website.owner.stripeAccountId, button.website.id, id)
      : 0;

  return ok({ button: { id, ...buttonOptionsOf(saved.value), stockLeft: stockLeft(saved.value) }, closedCheckouts });
}
