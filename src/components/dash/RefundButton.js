"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Refunds a sale from the sales list. Two-step inline confirm so a misclick
 * never issues a refund; on success it refreshes the server-rendered list, which
 * then shows the sale as REFUNDED.
 */
export default function RefundButton({ saleId }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const refund = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/sales/${saleId}/refund`, { method: "POST" });
      const data = await res.json();
      if (data.error) {
        setErr(data.message || "Refund failed");
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setErr("Refund failed");
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        className="shrink-0 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/50 duration-200 hover:border-red-500/40 hover:text-red-400"
      >
        Refund
      </button>
    );
  }

  return (
    <span className="flex shrink-0 items-center gap-2">
      {err && <span className="text-xs font-medium text-red-400">{err}</span>}
      <button
        onClick={refund}
        disabled={busy}
        className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 duration-200 hover:border-red-500/60 hover:text-red-300 disabled:opacity-50"
      >
        {busy ? "Refunding..." : "Confirm refund"}
      </button>
      <button
        onClick={() => { setConfirming(false); setErr(null); }}
        disabled={busy}
        className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/50 duration-200 hover:text-white disabled:opacity-50"
      >
        Cancel
      </button>
    </span>
  );
}
