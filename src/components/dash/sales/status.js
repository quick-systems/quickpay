import { disputeLost, disputeOpen, isWaitingForCode, MAX_DELIVERY_ATTEMPTS } from "@/lib/deliveries";
import { CODE_PENDING, LIMIT_EXCEEDED, OUT_OF_CODES } from "@/lib/product-codes";

export const SALE_STATUS = {
  paid: { label: "Paid", tone: "success" },
  delivered: { label: "Delivered", tone: "success" },
  delivering: { label: "Delivering", tone: "accent" },
  retrying: { label: "Retrying", tone: "warning" },
  failed: { label: "Delivery failed", tone: "danger" },
  waiting_for_codes: { label: "Waiting for codes", tone: "warning" },
  over_limit: { label: "Over buyer limit", tone: "warning" },
  no_buyer: { label: "No Discord buyer", tone: "neutral" },
  refunded: { label: "Refunded", tone: "neutral" },
  disputed: { label: "Disputed", tone: "danger" },
  dispute_lost: { label: "Dispute lost", tone: "danger" },
};

export const ATTENTION_STATUSES = new Set(["retrying", "failed", "waiting_for_codes", "over_limit"]);

export function attentionWhere(sellerId) {
  return {
    sellerId,
    source: "GUILD",
    refundedAt: null,
    delivered: false,
    discordUserId: { not: null },
    deliveryError: { not: null, notIn: [CODE_PENDING] },
  };
}

export function deliveryStatus(sale) {
  if (sale.source !== "GUILD") return null;
  if (sale.delivered) return "delivered";
  if (sale.refundedAt) return "not_delivered";
  if (!sale.discordUserId) return "no_buyer";
  if (isWaitingForCode(sale)) return sale.deliveryError === OUT_OF_CODES ? "waiting_for_codes" : "delivering";
  if (!sale.deliveryCode && sale.deliveryError === LIMIT_EXCEEDED) return "over_limit";
  if (sale.deliveryAttempts >= MAX_DELIVERY_ATTEMPTS) return "failed";
  return sale.deliveryError ? "retrying" : "delivering";
}

export function saleStatus(sale) {
  if (sale.refundedAt) return "refunded";
  if (disputeLost(sale)) return "dispute_lost";
  if (disputeOpen(sale)) return "disputed";
  if (sale.source !== "GUILD") return "paid";
  return deliveryStatus(sale);
}
