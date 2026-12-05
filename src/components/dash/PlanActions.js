"use client";

import { useEffect, useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";

export default function PlanActions({ isPro, price, proFee }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pro") === "1") {
      toast("Welcome to Pro", `Your subscription is active. New sales use the ${proFee}% Pro fee.`, { type: "success" });
      url.searchParams.delete("pro");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [toast, proFee]);

  const go = async (endpoint, failMsg) => {
    if (busy) return;
    setBusy(true);
    try {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      const res = await legalFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ return_to: returnTo }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      toast(failMsg, data.message || "Try again in a moment.", { type: "error" });
    } catch {
      toast(failMsg, "Check your connection and try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <Button
      variant={isPro ? "secondary" : "primary"}
      busy={busy}
      className="mt-6"
      onClick={() =>
        isPro
          ? go("/api/subscription/portal", "Could not open billing")
          : go("/api/subscription/checkout", "Could not start checkout")
      }
    >
      {busy ? "Opening Stripe..." : isPro ? "Manage plan" : `Upgrade to Pro for $${price}/mo`}
    </Button>
  );
}
