import { deliveryStatus } from "@/components/dash/sales/status";
import { ZERO_DECIMAL } from "@/lib/currencies";

// The sales CSV, as the Sales page downloads it and as scheduled exports store it. Every sale is in it,
// whatever the plan: chart limits never apply to exports.

const FORMULA_START = /(^|[;,\t\r\n|"'])([\s"']*)([=+\-@\t\r])/g;

function cell(value) {
  const s = (value == null ? "" : String(value)).replace(FORMULA_START, "$1$2'$3");
  return `"${s.replace(/"/g, '""')}"`;
}

export const SALE_EXPORT_SELECT = Object.freeze({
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
});

export const SALES_CSV_HEADER = Object.freeze([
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
]);

export function saleCsvRow(s) {
  return [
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
    .join(",");
}

export const salesCsv = (sales) => [SALES_CSV_HEADER.join(","), ...sales.map(saleCsvRow)].join("\n");
