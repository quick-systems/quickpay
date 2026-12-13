"use client";

import { useEffect, useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { formatPercent, formatPlanAmount, grantCovers, planFromKey } from "@/lib/plans";
import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";
import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";

const feeText = (percent) => (percent === 0 ? "no platform fee" : `the ${formatPercent(percent)} fee`);

function PlanOption({ card, currency, action, included = false }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-bold text-white">{card.name}</p>
        {currency && (
          <p className="text-sm font-bold tabular-nums text-[#c99bff]">
            {formatPlanAmount(card.prices[currency], currency)}
            <span className="font-medium text-white/40"> a month</span>
          </p>
        )}
      </div>
      <p className="mt-2 text-sm font-medium text-white/70">{card.feeLabel}</p>
      <p className="mt-1 text-xs font-medium text-white/45">
        {card.quickshop}
        {card.prioritySupport ? ". Priority support" : ""}.
      </p>
      {included && <p className="mt-3 text-xs font-bold text-[#c99bff]">Included in your grant</p>}
      <div className="mt-auto pt-4">{action}</div>
    </div>
  );
}

export default function PlanActions({ plan, subscribed = plan, grant = null, currency, cards, feeOverride = false }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(null);
  const [chosen, setChosen] = usePlanCurrency();
  const [browsing, setBrowsing] = useState(false);
  const paid = subscribed !== "BASIC";

  useEffect(() => {
    const url = new URL(window.location.href);
    const checkout = planFromKey(url.searchParams.get("checkout"));
    const switched = planFromKey(url.searchParams.get("switched"));
    const target = cards.find((card) => card.id === (switched || checkout));
    if (!target) return;
    const fee = feeOverride ? "your custom rate" : feeText(target.feePercent);
    if (switched) {
      toast(`Switched to ${target.name}`, `New sales use ${fee} once Stripe confirms the change.`, { type: "success" });
    } else {
      toast(`Welcome to ${target.name}`, `Your plan starts as soon as Stripe confirms the payment. New sales then use ${fee}.`, { type: "success" });
    }
    url.searchParams.delete("checkout");
    url.searchParams.delete("switched");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [toast, cards, feeOverride]);

  const go = async (key, endpoint, body, failMsg) => {
    if (busy) return;
    setBusy(key);
    try {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      const res = await legalFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, return_to: returnTo }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      toast(failMsg, data.message || "Try again in a moment.", { type: "error" });
    } catch {
      toast(failMsg, "Check your connection and try again.", { type: "error" });
    }
    setBusy(null);
  };

  const openPortal = () => go("portal", "/api/subscription/portal", {}, "Could not open billing");

  if (!paid) {
    const options = cards.filter((card) => card.id !== "BASIC");
    const covered = options.every((card) => grantCovers(grant, card.id));
    if (covered && !browsing) {
      return (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-56 text-sm font-medium text-white/55">
            Your grant already includes every paid plan, so there is nothing to buy. A subscription would keep the plan after the grant ends.
          </p>
          <Button size="sm" onClick={() => setBrowsing(true)}>
            Subscribe anyway
          </Button>
        </div>
      );
    }
    return (
      <div className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-white">{covered ? "Subscribe" : "Upgrade"}</p>
          <PlanCurrencySwitch value={chosen} onChange={setChosen} label="Pay in" />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map((card) => {
            const included = grantCovers(grant, card.id);
            return (
              <PlanOption
                key={card.id}
                card={card}
                currency={chosen}
                included={included}
                action={
                  <Button
                    variant={included ? "secondary" : "primary"}
                    busy={busy === card.key}
                    disabled={Boolean(busy) && busy !== card.key}
                    className="w-full"
                    onClick={() =>
                      go(card.key, "/api/subscription/checkout", { plan: card.key, currency: chosen }, "Could not start checkout")
                    }
                  >
                    {busy === card.key ? "Opening Stripe..." : included ? `Subscribe to ${card.name}` : `Choose ${card.name}`}
                  </Button>
                }
              />
            );
          })}
        </div>
        <p className="mt-3 text-xs font-medium text-white/40">
          {grant ? "Your grant stays as it is. " : ""}Billed monthly in {chosen} until you cancel. The checkout asks for your name and
          billing address; a company name and tax ID are optional.
        </p>
      </div>
    );
  }

  const other = cards.find((card) => card.id !== "BASIC" && card.id !== subscribed);
  const otherIncluded = Boolean(other) && grantCovers(grant, other.id);

  return (
    <div className="mt-6 flex flex-col gap-4">
      {other && (
        <PlanOption
          card={other}
          currency={currency}
          included={otherIncluded}
          action={
            <Button
              variant={other.id === "NETWORK" && !otherIncluded ? "primary" : "secondary"}
              busy={busy === other.key}
              disabled={Boolean(busy) && busy !== other.key}
              onClick={() => go(other.key, "/api/subscription/change", { plan: other.key }, "Could not change plan")}
            >
              {busy === other.key ? "Opening Stripe..." : `Switch to ${other.name}`}
            </Button>
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button busy={busy === "portal"} disabled={Boolean(busy) && busy !== "portal"} onClick={openPortal}>
          {busy === "portal" ? "Opening Stripe..." : "Manage plan"}
        </Button>
        <p className="min-w-0 flex-1 basis-56 text-xs font-medium text-white/40">
          {currency ? `Billed monthly in ${currency}. ` : ""}Stripe shows the prorated amount before you switch. Cancel or change the
          payment method with Manage plan.
        </p>
      </div>
    </div>
  );
}
