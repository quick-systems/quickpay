import { prisma } from "@/lib/prisma";
import { apiWorkspace, can } from "@/lib/workspace";
import { PLAN_FIELDS } from "@/lib/plan-features";
import { planCatalog, planOf } from "@/lib/plans";
import { trendRange } from "@/lib/dash-stats";
import { majorText, toCsv } from "@/lib/affiliates";
import { REPORT_CSV_HEADER, reportCsvRows } from "@/lib/affiliate-report";
import { loadAffiliateReport, reportStart } from "@/lib/affiliate-report-data";

export const dynamic = "force-dynamic";

/** The affiliate report as CSV, for the same period and plan window as the page. */
export async function GET(request) {
  const workspace = await apiWorkspace("affiliates.view");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });
  if (!can(workspace.role, "sales.export")) return new Response("Not allowed", { status: 403 });
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
  const params = new URL(request.url).searchParams;
  const { days } = trendRange(params.get("range"), planCatalog()[planOf(seller)].analyticsDays);
  const affiliateId = params.get("affiliate") || null;
  const { report } = await loadAffiliateReport({ sellerId: workspace.sellerId, start: reportStart(days), affiliateId });
  return new Response(toCsv(REPORT_CSV_HEADER, reportCsvRows(report, majorText)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="quickpay-affiliate-report-${days}d.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
