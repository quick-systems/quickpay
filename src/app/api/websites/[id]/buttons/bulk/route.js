import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { PLAN_FIELDS, PlanLimitError, featureCheck, planErrorResponse } from "@/lib/plan-features";
import { parseButtonOptions } from "@/lib/button-schedule";
import { withActiveSlots } from "@/lib/product-slots";
import { closeButtonCheckouts } from "@/lib/button-checkouts";

const BULK_MAX = 100;
const ACTIONS = new Set(["activate", "deactivate", "delete", "schedule"]);

function readIds(value) {
  if (!Array.isArray(value) || value.length === 0) return { error: "Pick at least one product" };
  if (value.length > BULK_MAX) return { error: `Pick at most ${BULK_MAX} products at once` };
  if (!value.every((id) => typeof id === "string" && id.length > 0 && id.length <= 64)) return { error: "Pick at least one product" };
  return { value: [...new Set(value)] };
}

// One change to several website products of a website at once: switch them on or off, delete them, or set their
// sale window. Switching on takes one active-product slot per product that was off, all or none. Deleting needs
// confirm: true, and setting a schedule needs advanced product options (clearing one works on any plan).
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, owner: { select: { stripeAccountId: true, ...PLAN_FIELDS } } },
  });
  if (!website) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const action = body?.action;
  if (!ACTIONS.has(action)) return fail("Unknown action");
  const ids = readIds(body?.ids);
  if (ids.error) return fail(ids.error);

  const buttons = await prisma.checkoutButton.findMany({
    where: { id: { in: ids.value }, websiteId: website.id },
    select: { id: true, active: true, tipSettings: true, maxQuantity: true, publishAt: true, unpublishAt: true },
  });
  if (buttons.length !== ids.value.length) return fail("Unknown button", 404);
  const account = website.owner.stripeAccountId;
  const closeAll = async (list) => {
    let closed = 0;
    for (const button of list) closed += await closeButtonCheckouts(account, website.id, button.id);
    return closed;
  };

  if (action === "activate") {
    const off = buttons.filter((button) => button.active === false).map((button) => button.id);
    const saved = await withActiveSlots(prisma, workspace.sellerId, off.length, (tx) =>
      off.length ? tx.checkoutButton.updateMany({ where: { id: { in: off }, websiteId: website.id }, data: { active: true } }) : { count: 0 }
    );
    if (saved.refused) return saved.refused;
    return ok({ updated: saved.value.count });
  }

  if (action === "deactivate") {
    const on = buttons.filter((button) => button.active !== false);
    const saved = await prisma.checkoutButton.updateMany({ where: { id: { in: on.map((button) => button.id) }, websiteId: website.id }, data: { active: false } });
    return ok({ updated: saved.count, closedCheckouts: await closeAll(on) });
  }

  if (action === "delete") {
    if (body?.confirm !== true) return fail("Confirm the deletion first");
    const removed = await prisma.checkoutButton.deleteMany({ where: { id: { in: ids.value }, websiteId: website.id } });
    return ok({ deleted: removed.count, closedCheckouts: await closeAll(buttons) });
  }

  // schedule
  const input = {};
  if (body?.publishAt !== undefined) input.publishAt = body.publishAt;
  if (body?.unpublishAt !== undefined) input.unpublishAt = body.unpublishAt;
  if (Object.keys(input).length === 0) return fail("Nothing to update");
  const advanced = featureCheck(website.owner, "advancedProducts");
  let data = null;
  for (const button of buttons) {
    const parsed = parseButtonOptions(input, { current: button, advanced: advanced.allowed });
    if (parsed.feature) return planErrorResponse(new PlanLimitError(advanced.message, { code: "plan_feature", upgrade: advanced.upgrade }));
    if (parsed.error) return fail(parsed.error);
    data = parsed.data;
  }
  const saved = await prisma.checkoutButton.updateMany({ where: { id: { in: ids.value }, websiteId: website.id }, data });
  return ok({ updated: saved.count });
}
