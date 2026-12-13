"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge, Button } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";

export default function SaleActions({ saleId, itemName, amountLabel, canRetry, canRefund }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [retrying, setRetrying] = useState(false);
  const [refundRequested, setRefundRequested] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      const response = await fetch(`/api/sales/${saleId}/redeliver`, { method: "POST" });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        toast("Could not retry delivery", data.message || "Try again in a moment.", { type: "error" });
      } else {
        toast("Delivery queued", "The bot will try to deliver this order again shortly.", { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not retry delivery", "Check your connection and try again.", { type: "error" });
    }
    setRetrying(false);
  };

  const refund = () =>
    confirm({
      title: "Refund this sale?",
      description: (
        <>
          <b>{amountLabel}</b> for <b>{itemName}</b> goes back to the buyer through Stripe. This cannot be undone, and Stripe keeps its
          processing fee.{" "}
          <a href="/docs#seller-refunds" target="_blank" rel="noopener noreferrer" className="font-bold text-white/80 underline decoration-white/25 underline-offset-2 hover:text-white">
            About refunds
          </a>
        </>
      ),
      confirmText: "Refund",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const response = await fetch(`/api/sales/${saleId}/refund`, { method: "POST" });
          data = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error("Check your connection and try again.");
        }
        if (data.error) throw new Error(data.message || "The refund did not go through.");
        setRefundRequested(true);
        toast("Refund requested", "The sale is marked refunded once Stripe confirms it.", { type: "success" });
        router.refresh();
      },
    });

  if (!canRetry && !canRefund && !refundRequested) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRetry && !refundRequested && (
        <Button variant="secondary" size="sm" busy={retrying} onClick={retry} aria-label={`Retry delivery of ${itemName}`}>
          {retrying ? "Retrying..." : "Retry"}
        </Button>
      )}
      {refundRequested ? (
        <Badge tone="neutral">Refund pending</Badge>
      ) : (
        canRefund && (
          <Button variant="dangerGhost" size="sm" onClick={refund} aria-label={`Refund ${itemName}`}>
            Refund
          </Button>
        )
      )}
    </div>
  );
}
