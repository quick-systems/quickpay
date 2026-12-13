import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { deliveryStatus } from "@/components/dash/sales/status";
import { ZERO_DECIMAL } from "@/lib/currencies";

export const dynamic = "force-dynamic";

const FORMULA_START = /(^|[;,\t\r\n|"'])([\s"']*)([=+\-@\t\r])/g;

function cell(value) {
  const s = (value == null ? "" : String(value)).replace(FORMULA_START, "$1$2'$3");
  return `"${s.replace(/"/g, '""')}"`;
}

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
      discordUserId: true,
      delivered: true,
      deliveryCode: true,
      deliveryError: true,
      deliveryAttempts: true,
      grantRoleId: true,
      roleExpiresAt: true,
      roleRemovedAt: true,
      disputeId: true,
      disputeOutcome: true,
      discountCode: true,
      discountAmount: true,
      website: { select: { domain: true } },
      guild: { select: { name: true } },
    },
  });

  const header = [
    "date",
    "source",
    "item",
    "amount",
    "currency",
    "customer_email",
    "channel",
    "refunded",
    "delivery_status",
    "role_expires_at",
    "role_removed_at",
    "dispute",
    "discount_code",
    "discount_amount",
  ];
  const rows = sales.map((s) =>
    [
      s.createdAt.toISOString(),
      s.source,
      s.itemName,
      Number(s.amount).toFixed(ZERO_DECIMAL.has(s.currency) ? 0 : 2),
      s.currency,
      s.customerEmail ?? "",
      s.source === "WEBSITE" ? s.website?.domain ?? "" : s.guild?.name ?? "",
      s.refundedAt ? "yes" : "no",
      deliveryStatus(s) ?? "",
      s.grantRoleId && s.roleExpiresAt ? s.roleExpiresAt.toISOString() : "",
      s.grantRoleId && s.roleRemovedAt ? s.roleRemovedAt.toISOString() : "",
      s.disputeOutcome ?? (s.disputeId ? "open" : ""),
      s.discountCode ?? "",
      s.discountAmount == null ? "" : Number(s.discountAmount).toFixed(ZERO_DECIMAL.has(s.currency) ? 0 : 2),
    ]
      .map(cell)
      .join(",")
  );

  const csv = [header.join(","), ...rows].join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="quickpay-sales.csv"',
      "Cache-Control": "no-store",
    },
  });
}
