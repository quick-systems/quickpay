"use client";

import { useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { useToast } from "@/components/ToastContext";

export default function PayoutsPanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // `silent` re-checks (focus, polling) update the status in place without
  // flipping the whole panel back to the loading skeleton, so it never flickers.
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await fetch("/api/stripe/status");
      setStatus(await response.json());
    } catch {
      setStatus({ configured: false, connected: false });
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Re-check when the seller returns from the Stripe tab, and poll briefly after
  // onboarding since Stripe can be a beat behind. No manual refresh needed.
  useEffect(() => {
    const onFocus = () => load(true);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    let poll;
    if (new URLSearchParams(window.location.search).get("stripe") === "return") {
      let tries = 0;
      poll = setInterval(() => {
        tries += 1;
        load(true);
        if (tries >= 5) clearInterval(poll);
      }, 1500);
    }

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      if (poll) clearInterval(poll);
    };
  }, [load]);

  const open = async (endpoint) => {
    if (busy) return;
    setBusy(true);

    try {
      const response = await fetch(endpoint, { method: "POST" });
      const data = await response.json();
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

  const connected = status?.connected;
  const ready = status?.ready;
  const pendingReview = status?.pendingReview;

  return (
    <div
      className={`rounded-2xl border bg-[#0d0a12] p-8 ${ready ? "border-[#b66dff]/40" : "border-white/10"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">STRIPE ACCOUNT</p>
          <h2 className="mt-3 text-xl font-bold text-white">
            {loading
              ? "Checking..."
              : ready
              ? "Connected"
              : pendingReview
              ? "In review"
              : connected
              ? "Setup unfinished"
              : "Not connected"}
          </h2>
        </div>

        {!loading && status?.configured !== false && (
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold ${
              ready || pendingReview ? "border-[#b66dff]/40 text-[#b66dff]" : "border-white/10 text-white/40"
            }`}
          >
            {ready ? "Ready to sell" : pendingReview ? "Reviewing" : "Action needed"}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-6">
          <Skeleton className="h-4 w-3/4 rounded" />
          <Skeleton className="mt-3 h-4 w-1/2 rounded" />
          <Skeleton className="mt-6 h-11 w-40 rounded-xl" />
        </div>
      ) : status?.configured === false ? (
        <p className="mt-6 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white/50">
          Payments are not configured on this instance yet.
        </p>
      ) : (
        <>
          <p className="mt-6 text-sm font-medium text-white/50">
            {ready
              ? "Payments go straight to your own Stripe account and Stripe pays out to your bank on its normal schedule."
              : pendingReview
              ? "Your details are in and Stripe is reviewing them. This usually clears within a day, and there is nothing more for you to do. Test-mode accounts sometimes stay here until switched to live."
              : connected
              ? "Stripe still needs a few details before it can accept payments or pay you out."
              : "Connect a Stripe account to start selling. quickpay never sees your card details or API keys."}
          </p>

          {connected && !ready && !pendingReview && status?.requirementsCount > 0 && (
            <p className="mt-3 text-xs font-medium text-white/30">
              {status.requirementsCount} item{status.requirementsCount === 1 ? "" : "s"} still required by Stripe.
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            {/* The onboarding button only appears when there is actually
                something to do. Once ready (or while Stripe reviews), sending
                the seller back through onboarding just loops them out and back. */}
            {!ready && !pendingReview && (
              <button
                onClick={() => open("/api/stripe/connect")}
                disabled={busy}
                className="cursor-pointer rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {connected ? "Finish Stripe setup" : "Connect Stripe"}
              </button>
            )}

            {connected && (
              <button
                onClick={() => open("/api/stripe/dashboard")}
                disabled={busy}
                className="cursor-pointer rounded-xl border border-white/10 bg-white/5 px-6 py-3 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Stripe dashboard
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
