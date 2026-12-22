import { apiWorkspace, recordTeamEvent } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";

// The seller reviews a referral: clearing a flag gives the referral its commission back (for example when a buyer
// who shares an address with the affiliate really was a separate customer), and flagging one takes it away. Works on
// every plan, because it only corrects the ledger, and every change is kept in the team activity log.
export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (typeof body?.flagged !== "boolean") return fail("flagged must be true or false");

  const current = await prisma.affiliateReferral.findFirst({
    where: { id, sellerId: workspace.sellerId },
    select: { id: true, flag: true, affiliateId: true, saleId: true },
  });
  if (!current) return fail("Unknown referral", 404);

  const flag = body.flagged ? current.flag ?? "manual" : null;
  if (flag === current.flag) return ok({ referral: { id, flag } });

  // Only the request that sees the flag as it was read changes it, so two reviewers never both log a change.
  const changed = await prisma.affiliateReferral.updateMany({ where: { id, sellerId: workspace.sellerId, flag: current.flag }, data: { flag } });
  if (changed.count) {
    await recordTeamEvent(prisma, {
      sellerId: workspace.sellerId,
      actorId: workspace.userId,
      action: flag ? "affiliate.referral_flag" : "affiliate.referral_unflag",
      detail: { referralId: id, affiliateId: current.affiliateId, saleId: current.saleId, from: current.flag, to: flag },
    });
  }
  return ok({ referral: { id, flag } });
}
