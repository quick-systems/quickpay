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
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const STATES = {
  ready: {
    title: msg("Connected"),
    badge: { tone: "success", label: msg("Ready to sell") },
    body: msg("Payments go straight to your own Stripe account and Stripe pays out to your bank on its normal schedule."),
  },
  review: {
    title: msg("In review"),
    badge: { tone: "accent", label: msg("Stripe is reviewing") },
    body: msg("Your details are in and Stripe is reviewing them. This usually clears within a day and there is nothing more for you to do. Test mode accounts sometimes stay here until switched to live."),
  },
  incomplete: {
    title: msg("Setup unfinished"),
    badge: { tone: "warning", label: msg("Action needed") },
    body: msg("Stripe still needs a few details before it can accept payments or pay you out."),
  },
  disconnected: {
    title: msg("Connect Stripe to get paid"),
    badge: { tone: "warning", label: msg("Not connected") },
    body: msg("Buyers pay into your own Stripe account and Stripe pays out to your bank. quickpay never sees card details or your API keys."),
  },
  unconfigured: {
    title: msg("Not available"),
    badge: { tone: "neutral", label: msg("Unavailable") },
    body: msg("Payments are not configured on this instance yet."),
  },
};

const CONNECT_STEPS = [
  { title: msg("Sign in to Stripe"), text: msg("Use an existing Stripe account or create one.") },
  { title: msg("Add your details"), text: msg("Stripe asks for business and bank details to pay you.") },
  { title: msg("Come back here"), text: msg("quickpay checks your account and you can start selling.") },
];

const READY_LINES = [msg("Payments on"), msg("Payouts to your bank on")];

export default function PayoutsPanel() {
  const t = useT();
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
      toast(t("Could not open Stripe"), t.api(data.message, "Try again in a moment."), { type: "error" });
    } catch {
      toast(t("Could not open Stripe"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  };

  const state = payoutState(status);
  const meta = STATES[state];

  if (failed && !status) {
    return (
      <ErrorState
        title={t("Could not check your Stripe account")}
        t={t}
        action={
          <Button
            busy={checking}
            onClick={() => {
              setChecking(true);
              load();
            }}
          >
            {checking ? t("Checking") : t("Try again")}
          </Button>
        }
      >
        {t("Stripe did not answer just now. Your account and payouts are not affected.")}
      </ErrorState>
    );
  }

  const border =
    state === "ready" ? "border-qp-accent/40" : state === "incomplete" || state === "disconnected" ? "border-amber-300/25" : "border-qp-line";
  const justConnected = state === "ready" && returned;
  const checkingReturn = polling && (state === "incomplete" || state === "review");

  return (
    <section
      aria-labelledby="stripe-title"
      aria-busy={state === "loading" || undefined}
      className={`rounded-qp-panel border ${surfaceClass} p-5 transition-colors duration-300 sm:p-8 ${border}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {justConnected && <SuccessMark className="h-12 w-12" />}
          <div className="min-w-0">
            <p className={labelClass}>{t("STRIPE ACCOUNT")}</p>
            <h2 id="stripe-title" className="mt-3 text-lg font-semibold text-white">
              {justConnected ? t("Stripe is connected") : meta ? t(meta.title) : t("Checking your account")}
            </h2>
          </div>
        </div>
        {meta && (
          <Badge tone={meta.badge.tone} dot>
            {t(meta.badge.label)}
          </Badge>
        )}
      </div>

      {state === "loading" ? (
        <div className="mt-5" aria-hidden="true">
          <Skeleton className="h-4 w-3/4 rounded" />
          <Skeleton className="mt-3 h-4 w-1/2 rounded" />
          <Skeleton className="mt-6 h-11 w-40 rounded-qp-control" />
        </div>
      ) : (
        <>
          <p className="mt-3 max-w-2xl text-sm font-medium text-white/55">{t(meta.body)}</p>

          {checkingReturn && (
            <p className="qp-dash-enter mt-4 flex items-center gap-2 text-xs font-medium text-white/55" role="status">
              <span aria-hidden="true" className="qp-pulse-dot h-2 w-2 rounded-full bg-qp-accent" />
              {t("Checking the details you just sent to Stripe.")}
            </p>
          )}

          {state === "incomplete" && status?.requirementsCount > 0 && (
            <p className="mt-3 text-xs font-medium text-amber-200/80">
              {t.n(status.requirementsCount, "{count} item still required by Stripe.", "{count} items still required by Stripe.")}
            </p>
          )}

          {state === "disconnected" && (
            <ol className="mt-6 grid gap-2 sm:grid-cols-3">
              {CONNECT_STEPS.map((step, index) => (
                <li key={step.title} style={{ "--i": index }} className="qp-rise flex gap-3 rounded-qp-control border border-qp-line bg-white/[0.03] p-4">
                  <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 font-mono text-[10px] font-semibold text-white/60">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{t(step.title)}</span>
                    <span className="mt-1 block text-xs font-medium text-white/45">{t(step.text)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}

          {state === "ready" && (
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-white/55">
              {READY_LINES.map((line) => (
                <li key={line} className="flex items-center gap-1.5">
                  <CheckIcon className="h-3 w-3 text-emerald-300" />
                  {t(line)}
                </li>
              ))}
            </ul>
          )}

          {state !== "unconfigured" && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {(state === "incomplete" || state === "disconnected") && (
                <Button variant="primary" size={state === "disconnected" ? "lg" : "md"} busy={busy} onClick={() => open("/api/stripe/connect")}>
                  {state === "incomplete" ? t("Finish Stripe setup") : t("Connect Stripe")}
                </Button>
              )}
              {status?.connected && (
                <Button variant="secondary" disabled={busy} onClick={() => open("/api/stripe/dashboard")}>
                  {t("Open Stripe dashboard")}
                </Button>
              )}
              {state === "disconnected" && <span className="text-xs font-medium text-white/40">{t("Takes about five minutes on Stripe.")}</span>}
              <Link href="/docs#seller-account" className={`text-xs ${textLinkClass} ${state === "disconnected" ? "basis-full sm:basis-auto" : ""}`}>
                {t("Read the seller guide")}
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}
