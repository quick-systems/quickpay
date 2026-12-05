"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { Skeleton } from "@/components/Skeleton";
import { Badge, Button } from "@/components/ui/controls";
import { useToast } from "@/components/ToastContext";
import { payoutState } from "@/lib/dash-stats";

const STATES = {
  ready: {
    title: "Connected",
    badge: { tone: "success", label: "Ready to sell" },
    body: "Payments go straight to your own Stripe account and Stripe pays out to your bank on its normal schedule.",
  },
  review: {
    title: "In review",
    badge: { tone: "accent", label: "Stripe is reviewing" },
    body: "Your details are in and Stripe is reviewing them. This usually clears within a day and there is nothing more for you to do. Test mode accounts sometimes stay here until switched to live.",
  },
  incomplete: {
    title: "Setup unfinished",
    badge: { tone: "warning", label: "Action needed" },
    body: "Stripe still needs a few details before it can accept payments or pay you out.",
  },
  disconnected: {
    title: "Not connected",
    badge: { tone: "warning", label: "Action needed" },
    body: "Connect a Stripe account to start selling. quickpay never sees your card details or API keys.",
  },
  unconfigured: {
    title: "Not available",
    badge: { tone: "neutral", label: "Unavailable" },
    body: "Payments are not configured on this instance yet.",
  },
};

export default function PayoutsPanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const hasStatus = useRef(false);

  const load = useCallback(
    () =>
      fetch("/api/stripe/status", { cache: "no-store" })
        .then(async (response) => {
          const data = await response.json().catch(() => null);
          if (!response.ok || !data || data.error) throw new Error("status");
          return data;
        })
        .then((data) => {
          hasStatus.current = true;
          setStatus(data);
          setFailed(false);
        })
        .catch(() => {
          if (!hasStatus.current) setFailed(true);
        })
        .finally(() => setChecking(false)),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    let poll;
    if (new URLSearchParams(window.location.search).get("stripe") === "return") {
      let tries = 0;
      poll = setInterval(() => {
        tries += 1;
        load();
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
      const response = await legalFetch(endpoint, { method: "POST" });
      const data = await response.json();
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

  const state = payoutState(status);
  const meta = STATES[state];

  if (failed && !status) {
    return (
      <section aria-labelledby="stripe-title" className="rounded-2xl border border-red-500/25 bg-[#0d0a12] p-6 sm:p-8">
        <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">STRIPE ACCOUNT</p>
        <h2 id="stripe-title" className="mt-3 text-xl font-bold text-white">
          Could not check your Stripe account
        </h2>
        <p className="mt-2 text-sm font-medium text-white/55" role="alert">
          Stripe did not answer just now. Your account and payouts are not affected.
        </p>
        <Button
          variant="secondary"
          className="mt-6"
          busy={checking}
          onClick={() => {
            setChecking(true);
            load();
          }}
        >
          {checking ? "Checking..." : "Try again"}
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="stripe-title"
      aria-busy={state === "loading" || undefined}
      className={`rounded-2xl border bg-[#0d0a12] p-6 transition-colors duration-300 sm:p-8 ${
        state === "ready" ? "border-[#b66dff]/40" : state === "incomplete" || state === "disconnected" ? "border-amber-300/25" : "border-white/10"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">STRIPE ACCOUNT</p>
          <h2 id="stripe-title" className="mt-3 text-xl font-bold text-white">
            {meta ? meta.title : "Checking your account"}
          </h2>
        </div>
        {meta && <Badge tone={meta.badge.tone}>{meta.badge.label}</Badge>}
      </div>

      {state === "loading" ? (
        <div className="mt-5" aria-hidden="true">
          <Skeleton className="h-4 w-3/4 rounded" />
          <Skeleton className="mt-3 h-4 w-1/2 rounded" />
          <Skeleton className="mt-6 h-11 w-40 rounded-xl" />
        </div>
      ) : (
        <>
          <p className="mt-3 max-w-2xl text-sm font-medium text-white/55">{meta.body}</p>

          {state === "incomplete" && status?.requirementsCount > 0 && (
            <p className="mt-3 text-xs font-medium text-amber-200/80">
              {status.requirementsCount} item{status.requirementsCount === 1 ? "" : "s"} still required by Stripe.
            </p>
          )}

          {state !== "unconfigured" && (
            <div className="mt-6 flex flex-wrap gap-3">
              {(state === "incomplete" || state === "disconnected") && (
                <Button variant="primary" busy={busy} onClick={() => open("/api/stripe/connect")}>
                  {state === "incomplete" ? "Finish Stripe setup" : "Connect Stripe"}
                </Button>
              )}
              {status?.connected && (
                <Button variant="secondary" disabled={busy} onClick={() => open("/api/stripe/dashboard")}>
                  Open Stripe dashboard
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
