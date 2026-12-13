"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { Skeleton } from "@/components/Skeleton";
import { Badge, Button } from "@/components/ui/controls";
import { labelClass, surfaceClass, textLinkClass } from "@/components/ui/styles";
import { CheckIcon, ErrorState, SuccessMark } from "@/components/dash/ui";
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
    title: "Connect Stripe to get paid",
    badge: { tone: "warning", label: "Not connected" },
    body: "Buyers pay into your own Stripe account and Stripe pays out to your bank. quickpay never sees card details or your API keys.",
  },
  unconfigured: {
    title: "Not available",
    badge: { tone: "neutral", label: "Unavailable" },
    body: "Payments are not configured on this instance yet.",
  },
};

const CONNECT_STEPS = [
  { title: "Sign in to Stripe", text: "Use an existing Stripe account or create one." },
  { title: "Add your details", text: "Stripe asks for business and bank details to pay you." },
  { title: "Come back here", text: "quickpay checks your account and you can start selling." },
];

export default function PayoutsPanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [returned, setReturned] = useState(false);
  const [polling, setPolling] = useState(false);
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
    let settle;
    if (new URLSearchParams(window.location.search).get("stripe") === "return") {
      let tries = 0;
      settle = setTimeout(() => {
        setReturned(true);
        setPolling(true);
      }, 0);
      poll = setInterval(() => {
        tries += 1;
        load();
        if (tries >= 5) {
          clearInterval(poll);
          setPolling(false);
        }
      }, 1500);
    }

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      if (poll) clearInterval(poll);
      if (settle) clearTimeout(settle);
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
      <ErrorState
        title="Could not check your Stripe account"
        action={
          <Button
            busy={checking}
            onClick={() => {
              setChecking(true);
              load();
            }}
          >
            {checking ? "Checking" : "Try again"}
          </Button>
        }
      >
        Stripe did not answer just now. Your account and payouts are not affected.
      </ErrorState>
    );
  }

  const border =
    state === "ready" ? "border-[#b66dff]/40" : state === "incomplete" || state === "disconnected" ? "border-amber-300/25" : "border-white/10";
  const justConnected = state === "ready" && returned;
  const checkingReturn = polling && (state === "incomplete" || state === "review");

  return (
    <section
      aria-labelledby="stripe-title"
      aria-busy={state === "loading" || undefined}
      className={`rounded-2xl border ${surfaceClass} p-5 transition-colors duration-300 sm:p-8 ${border}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {justConnected && <SuccessMark className="h-12 w-12" />}
          <div className="min-w-0">
            <p className={labelClass}>STRIPE ACCOUNT</p>
            <h2 id="stripe-title" className="mt-3 text-lg font-bold text-white">
              {justConnected ? "Stripe is connected" : meta ? meta.title : "Checking your account"}
            </h2>
          </div>
        </div>
        {meta && (
          <Badge tone={meta.badge.tone} dot>
            {meta.badge.label}
          </Badge>
        )}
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

          {checkingReturn && (
            <p className="qp-dash-enter mt-4 flex items-center gap-2 text-xs font-medium text-white/55" role="status">
              <span aria-hidden="true" className="qp-pulse-dot h-2 w-2 rounded-full bg-[#b66dff]" />
              Checking the details you just sent to Stripe.
            </p>
          )}

          {state === "incomplete" && status?.requirementsCount > 0 && (
            <p className="mt-3 text-xs font-medium text-amber-200/80">
              {status.requirementsCount} item{status.requirementsCount === 1 ? "" : "s"} still required by Stripe.
            </p>
          )}

          {state === "disconnected" && (
            <ol className="mt-6 grid gap-2 sm:grid-cols-3">
              {CONNECT_STEPS.map((step, index) => (
                <li key={step.title} style={{ "--i": index }} className="qp-rise flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 font-mono text-[10px] font-bold text-white/60">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-white">{step.title}</span>
                    <span className="mt-1 block text-xs font-medium text-white/45">{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}

          {state === "ready" && (
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-white/55">
              {["Payments on", "Payouts to your bank on"].map((line) => (
                <li key={line} className="flex items-center gap-1.5">
                  <CheckIcon className="h-3 w-3 text-emerald-300" />
                  {line}
                </li>
              ))}
            </ul>
          )}

          {state !== "unconfigured" && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {(state === "incomplete" || state === "disconnected") && (
                <Button variant="primary" size={state === "disconnected" ? "lg" : "md"} busy={busy} onClick={() => open("/api/stripe/connect")}>
                  {state === "incomplete" ? "Finish Stripe setup" : "Connect Stripe"}
                </Button>
              )}
              {status?.connected && (
                <Button variant="secondary" disabled={busy} onClick={() => open("/api/stripe/dashboard")}>
                  Open Stripe dashboard
                </Button>
              )}
              {state === "disconnected" && <span className="text-xs font-medium text-white/40">Takes about five minutes on Stripe.</span>}
              <Link href="/docs#seller-account" className={`text-xs ${textLinkClass} ${state === "disconnected" ? "basis-full sm:basis-auto" : ""}`}>
                Read the seller guide
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}
