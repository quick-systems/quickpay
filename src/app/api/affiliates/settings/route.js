import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { cookieDaysInput, holdDaysInput } from "@/lib/affiliates";

export async function PATCH(request) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  // Either setting can be sent alone. Both work on every plan: they only change how the ledger reads.
  const data = {};
  if (body?.cookieDays !== undefined) {
    const days = cookieDaysInput(body.cookieDays);
    if (days.error) return fail(days.error);
    data.affiliateCookieDays = days.value;
  }
  if (body?.holdDays !== undefined) {
    const hold = holdDaysInput(body.holdDays);
    if (hold.error) return fail(hold.error);
    data.affiliateHoldDays = hold.value;
  }
  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const updated = await prisma.user.updateMany({
    where: { id: workspace.sellerId, deletedAt: null, deletionRequestedAt: null },
    data,
  });
  if (!updated.count) return fail("This account is being deleted", 409);
  return ok({
    ...(data.affiliateCookieDays !== undefined ? { cookieDays: data.affiliateCookieDays } : {}),
    ...(data.affiliateHoldDays !== undefined ? { holdDays: data.affiliateHoldDays } : {}),
  });
}
