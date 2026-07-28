import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function cell(value) {
  const s = value == null ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Downloads the signed-in seller's sales as CSV. */
export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return new Response("Not signed in", { status: 401 });

  const sales = await prisma.sale.findMany({
    where: { sellerId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      source: true,
      itemName: true,
      amount: true,
      currency: true,
      customerEmail: true,
      refundedAt: true,
      website: { select: { domain: true } },
      guild: { select: { name: true } },
    },
  });

  const header = ["date", "source", "item", "amount", "currency", "customer_email", "channel", "refunded"];
  const rows = sales.map((s) =>
    [
      s.createdAt.toISOString(),
      s.source,
      s.itemName,
      Number(s.amount).toFixed(2),
      s.currency,
      s.customerEmail ?? "",
      s.source === "WEBSITE" ? s.website?.domain ?? "" : s.guild?.name ?? "",
      s.refundedAt ? "yes" : "no",
    ]
      .map(cell)
      .join(",")
  );

  const csv = [header.join(","), ...rows].join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="quickpay-sales.csv"',
    },
  });
}
