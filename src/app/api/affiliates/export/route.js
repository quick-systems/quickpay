import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PAYOUT_CSV_HEADER, REFERRAL_CSV_HEADER, payoutCsvRow, referralCsvRow, toCsv } from "@/lib/affiliates";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const session = await getSession();
  if (!session?.user?.id) return new Response("Not signed in", { status: 401 });
  const sellerId = session.user.id;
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
            select: {
              createdAt: true,
              source: true,
              currency: true,
              amountMinor: true,
              refundedMinor: true,
              reversed: true,
              commissionPercent: true,
              paidMinor: true,
              paidAt: true,
              affiliate: { select: { name: true, code: true } },
              sale: { select: { itemName: true } },
            },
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
