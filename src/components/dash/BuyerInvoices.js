"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ToastContext";
import { Switch } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

export default function BuyerInvoices() {
  const t = useT();
  const { toast } = useToast();
  const [on, setOn] = useState(false);
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/stripe/buyer-invoices", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (!live || !data || data.error) return;
        setConnected(data.connected === true);
        setOn(data.buyerInvoices === true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const change = async (next) => {
    if (saving) return;
    setSaving(true);
    setOn(next);
    try {
      const response = await fetch("/api/stripe/buyer-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.error || typeof data.buyerInvoices !== "boolean") {
        throw new Error(t.api(data?.message, "Try again in a moment."));
      }
      setOn(data.buyerInvoices);
      toast(
        data.buyerInvoices ? t("Invoices on") : t("Invoices off"),
        data.buyerInvoices ? t("New checkouts make a Stripe invoice for the buyer.") : t("New checkouts no longer make invoices."),
        { type: "success" }
      );
    } catch (error) {
      setOn(!next);
      toast(t("Could not save"), error?.message || t("Try again in a moment."), { type: "error" });
    }
    setSaving(false);
  };

  if (!connected) return null;

  return (
    <Panel
      id="buyer-invoices"
      title={<span id="buyer-invoices-label">{t("Make an invoice for every payment")}</span>}
      description={
        <span id="buyer-invoices-help">
          {t("Stripe makes a paid PDF invoice from your own account. Checkout then asks for a billing address and lets buyers add a business name and VAT ID. Refunds get a credit note. Stripe charges a fee per invoice, and this also covers your quickshop sales.")}
        </span>
      }
      actions={<Switch on={on} disabled={saving} onChange={change} aria-labelledby="buyer-invoices-label" aria-describedby="buyer-invoices-help" />}
      className="qp-dash-enter"
    />
  );
}
