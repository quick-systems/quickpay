import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { SALE_EXPORT_SELECT, salesCsv } from "@/lib/sales-csv";

export const dynamic = "force-dynamic";

export async function GET() {
  const workspace = await apiWorkspace("sales.export");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });

  const sales = await prisma.sale.findMany({
    where: { sellerId: workspace.sellerId },
    orderBy: { createdAt: "desc" },
    select: SALE_EXPORT_SELECT,
  });

  return new Response(salesCsv(sales), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="quickpay-sales.csv"',
      "Cache-Control": "no-store",
    },
  });
}
