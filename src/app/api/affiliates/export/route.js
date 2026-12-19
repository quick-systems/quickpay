import { apiWorkspace, can } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { PAYOUT_CSV_HEADER, REFERRAL_CSV_HEADER, REFERRAL_EXPORT_SELECT, payoutCsvRow, referralCsvRow, toCsv } from "@/lib/affiliates";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const workspace = await apiWorkspace("affiliates.view");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });
  if (!can(workspace.role, "sales.export")) return new Response("Not allowed", { status: 403 });
  const sellerId = workspace.sellerId;
  const payouts = new URL(request.url).searchParams.get("type") === "payouts";

  const csv = payouts
    ? toCsv(
        PAYOUT_CSV_HEADER,
        (
          await prisma.affiliatePayout.findMany({
            where: { sellerId },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, currency: true, amountMinor: true, note: true, affiliate: { select: { name: true, code: true } } },
          })
        ).map(payoutCsvRow)
      )
    : toCsv(
        REFERRAL_CSV_HEADER,
        (
          await prisma.affiliateReferral.findMany({
            where: { sellerId },
            orderBy: { createdAt: "desc" },
            select: REFERRAL_EXPORT_SELECT,
          })
        ).map(referralCsvRow)
      );

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="quickpay-affiliate-${payouts ? "payouts" : "commissions"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
