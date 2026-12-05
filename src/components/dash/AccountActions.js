"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";

export default function AccountActions({ hasStripe }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const openStripe = async (endpoint) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await legalFetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      toast("Could not open Stripe", data.message || "Try again in a moment.", { type: "error" });
    } catch {
      toast("Could not open Stripe", "Check your connection and try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant={hasStripe ? "secondary" : "primary"}
        busy={busy}
        onClick={() => openStripe(hasStripe ? "/api/stripe/dashboard" : "/api/stripe/connect")}
      >
        {hasStripe ? "Manage on Stripe" : "Connect Stripe"}
      </Button>
      <Button variant="ghost" onClick={() => signOut({ callbackUrl: "/" })}>
        Sign out
      </Button>
    </div>
  );
}
