"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ToastContext";

/** Upgrade to Pro (Stripe subscription) or manage an existing one. */
export default function PlanActions({ isPro }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("pro") === "1") {
      toast("Welcome to Pro", "Your subscription is active - no more per-sale fees.", { type: "success" });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [toast]);

  const go = async (endpoint, failMsg) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      toast(failMsg, data.message || "Please try again.", { type: "error" });
    } catch {
      toast(failMsg, "Please try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <button
      onClick={() =>
        isPro
          ? go("/api/subscription/portal", "Couldn't open billing")
          : go("/api/subscription/checkout", "Couldn't start checkout")
      }
      disabled={busy}
      className={
        isPro
          ? "mt-6 cursor-pointer rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:opacity-50"
          : "mt-6 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:opacity-50"
      }
    >
      {busy ? "One sec..." : isPro ? "Manage plan" : "Upgrade to Pro - $4.99/mo"}
    </button>
  );
}
