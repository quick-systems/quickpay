"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge, Button } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

export default function SaleActions({ saleId, itemName, amountLabel, canRetry, canRefund }) {
  const t = useT();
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
        toast(t("Could not retry delivery"), t.api(data.message, "Try again in a moment."), { type: "error" });
      } else {
        toast(t("Delivery queued"), t("The bot will try to deliver this order again shortly."), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not retry delivery"), t("Check your connection and try again."), { type: "error" });
    }
    setRetrying(false);
  };

  const refund = () =>
    confirm({
      title: t("Refund this sale?"),
      description: (
        <>
          {t("{amount} for {item} goes back to the buyer through Stripe. This cannot be undone, and Stripe keeps its processing fee.", {
            amount: <b>{amountLabel}</b>,
            item: <b>{itemName}</b>,
          })}{" "}
          <a href="/docs#seller-refunds" target="_blank" rel="noopener noreferrer" className="font-semibold text-qp-text underline decoration-white/25 underline-offset-2 hover:text-white">
            {t("About refunds")}
          </a>
        </>
      ),
      confirmText: t("Refund"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const response = await fetch(`/api/sales/${saleId}/refund`, { method: "POST" });
          data = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Check your connection and try again."));
        }
        if (data.error) throw new Error(t.api(data.message, "The refund did not go through."));
        setRefundRequested(true);
        toast(t("Refund requested"), t("The sale is marked refunded once Stripe confirms it."), { type: "success" });
        router.refresh();
      },
    });

  if (!canRetry && !canRefund && !refundRequested) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canRetry && !refundRequested && (
        <Button variant="secondary" size="sm" busy={retrying} onClick={retry} aria-label={t("Retry delivery of {item}", { item: itemName })}>
          {retrying ? t("Retrying...") : t("Retry")}
        </Button>
      )}
      {refundRequested ? (
        <Badge tone="neutral">{t("Refund pending")}</Badge>
      ) : (
        canRefund && (
          <Button variant="dangerGhost" size="sm" onClick={refund} aria-label={t("Refund {item}", { item: itemName })}>
            {t("Refund")}
          </Button>
        )
      )}
    </div>
  );
}
