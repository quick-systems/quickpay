import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { keptSales } from "@/lib/sales";
import RefundButton from "@/components/dash/RefundButton";

function formatDate(date) {
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export default async function SalesPage() {
  const user = await requireUser();

  const [sales, totals, refunds] = await Promise.all([
    prisma.sale.findMany({
      where: { sellerId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        source: true,
        itemName: true,
        amount: true,
        currency: true,
        customerEmail: true,
        refundedAt: true,
        createdAt: true,
        website: { select: { domain: true } },
        guild: { select: { name: true } },
      },
    }),
    // The headline figures are what the seller kept. A refunded payment left
    // their balance again, so counting it here would overstate both numbers.
    prisma.sale.aggregate({
      where: keptSales(user.id),
      _sum: { amount: true },
      _count: true,
    }),
    // Reported next to them rather than dropped silently, so the totals still
    // reconcile against the list below.
    prisma.sale.aggregate({
      where: { sellerId: user.id, refundedAt: { not: null } },
      _sum: { amount: true },
      _count: true,
    }),
  ]);

  const refundedCount = refunds._count ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">SALES</p>
          <h1 className="mt-3 text-3xl font-black text-white">What you have sold</h1>
        </div>
        {sales.length > 0 && (
          <a
            href="/api/sales/export"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
          >
            Export CSV
          </a>
        )}
      </div>

      <div
        className={`grid grid-cols-1 gap-4 ${refundedCount > 0 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
      >
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">PAYMENTS KEPT</p>
          <p className="mt-4 text-3xl font-black text-white">{totals._count}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">TOTAL EARNED</p>
          <p className="mt-4 text-3xl font-black text-white">
            {Number(totals._sum.amount ?? 0).toFixed(2)}
          </p>
        </div>
        {refundedCount > 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
            <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">REFUNDED</p>
            <p className="mt-4 text-3xl font-black text-white/40">
              -{Number(refunds._sum.amount ?? 0).toFixed(2)}
            </p>
            <p className="mt-2 text-xs font-medium text-white/25">
              {refundedCount} payment{refundedCount === 1 ? "" : "s"} handed back
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-2">
        {sales.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center">
            <p className="text-sm font-medium text-white/40">No sales yet.</p>
            <p className="mx-auto mt-2 max-w-sm text-sm font-medium text-white/25">
              Payments show up here the moment Stripe confirms them.
            </p>
          </div>
        ) : (
          sales.map((sale) => (
            <div
              key={sale.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d0a12] p-5 ${
                sale.refundedAt ? "opacity-60" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-bold text-white">
                  {sale.itemName}
                  {sale.refundedAt && (
                    <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-bold text-white/40">
                      REFUNDED
                    </span>
                  )}
                </p>
                <p className="mt-1 truncate font-mono text-xs text-white/30">
                  {formatDate(sale.createdAt)}
                  {" • "}
                  {sale.source === "WEBSITE" ? sale.website?.domain ?? "website" : sale.guild?.name ?? "server"}
                  {sale.customerEmail ? ` • ${sale.customerEmail}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span
                  className={`font-bold ${sale.refundedAt ? "text-white/40 line-through" : "text-white"}`}
                >
                  {Number(sale.amount).toFixed(2)} {sale.currency}
                </span>
                {!sale.refundedAt && <RefundButton saleId={sale.id} />}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
