"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import { useToast } from "@/components/ToastContext";

/** Working account actions: manage/connect Stripe and sign out. */
export default function AccountActions({ hasStripe }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const openStripe = async (endpoint) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      toast("Couldn't open Stripe", data.message || "Please try again.", { type: "error" });
    } catch {
      toast("Couldn't open Stripe", "Please try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => openStripe(hasStripe ? "/api/stripe/dashboard" : "/api/stripe/connect")}
          disabled={busy}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:opacity-50"
        >
          {hasStripe ? "Manage on Stripe" : "Connect Stripe"}
        </button>
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="cursor-pointer rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
