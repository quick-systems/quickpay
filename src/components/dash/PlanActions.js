"use client";

import { useEffect, useState } from "react";
import { formatPlanAmount, grantCovers, planFromKey, planOffer } from "@/lib/plans";
import { currentPath, useStripeRedirect } from "@/lib/stripe-redirect";
import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";
import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";
import { useT } from "@/components/i18n/I18nProvider";

const feeText = (percent, t) => (percent === 0 ? t("no platform fee") : t("the {percent} fee", { percent: t.percent(percent) }));

/** The account page's Stripe buttons: busy clears after a failure and after coming back from Stripe. */
export function usePlanStripe() {
  const t = useT();
  const { toast } = useToast();
  return useStripeRedirect((result, key) => {
    const text = result.timedOut
      ? t("Stripe did not answer in time. Try again in a moment.")
      : result.message
        ? t.api(result.message, "Try again in a moment.")
        : t("Check your connection and try again.");
    const title =
      key === "portal" || key === "details"
        ? t("Could not open billing")
        : key === "cancel"
          ? t("Could not open the cancellation")
          : key === "stripe"
            ? t("Could not open Stripe")
            : key.startsWith("change")
              ? t("Could not change plan")
              : t("Could not start checkout");
    toast(title, text, { type: "error" });
  });
}

/** Opens Stripe's own page to end a subscription that a grant already covers. */
export function CancelPlanButton() {
  const t = useT();
  const { busy, open } = usePlanStripe();
  return (
    <Button size="sm" variant="secondary" busy={busy === "cancel"} onClick={() => open("cancel", "/api/subscription/cancel", { return_to: currentPath() })} className="shrink-0">
      {busy === "cancel" ? t("Opening Stripe...") : t("Cancel subscription")}
    </Button>
  );
}

function PlanOption({ card, currency, action, included = null }) {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-col rounded-qp-control border border-qp-line bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-white">{card.name}</p>
        {currency && (
          <p className="text-sm font-semibold tabular-nums text-qp-accent-text">
            {formatPlanAmount(card.prices[currency], currency)}
            <span className="font-medium text-white/40"> {t("a month")}</span>
          </p>
        )}
      </div>
      <p className="mt-2 text-sm font-medium text-white/70">{card.feeLabel}</p>
      <p className="mt-1 text-xs font-medium text-white/45">{card.quickpay}.</p>
      <p className="mt-0.5 text-xs font-medium text-white/45">
        {card.quickshop}
        {card.prioritySupport ? `. ${t("Priority support")}` : ""}.
      </p>
      {included && <p className="mt-3 text-xs font-semibold text-qp-accent-text">{included}</p>}
      <div className="mt-auto pt-4">{action}</div>
    </div>
  );
}

export default function PlanActions({ plan, subscribed = plan, grant = null, granted = false, currency, cards, feeOverride = false }) {
  const t = useT();
  const { toast } = useToast();
  const { busy, open } = usePlanStripe();
  const [chosen, setChosen] = usePlanCurrency();
  const [browsing, setBrowsing] = useState(false);
  const paid = subscribed !== "BASIC";
  const status = { plan, subscribed, grant, granted };
  const until = grant?.until ? t.date(grant.until, { dateStyle: "long", timeZone: "UTC" }) : null;
  const includedNote = (card) => (grantCovers(grant, card.id) ? (until ? t("Included in your grant until {date}", { date: until }) : t("Included in your grant")) : null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const checkout = planFromKey(url.searchParams.get("checkout"));
    const switched = planFromKey(url.searchParams.get("switched"));
    const canceled = url.searchParams.get("canceled") === "1";
    const target = cards.find((card) => card.id === (switched || checkout));
    if (!target && !canceled) return;
    const fee = target ? (feeOverride ? t("your custom rate") : feeText(target.feePercent, t)) : null;
    if (switched && target) {
      toast(t("Switched to {plan}", { plan: target.name }), t("New sales use {fee} once Stripe confirms the change.", { fee }), { type: "success" });
    } else if (target) {
      toast(t("Welcome to {plan}", { plan: target.name }), t("Your plan starts as soon as Stripe confirms the payment. New sales then use {fee}.", { fee }), { type: "success" });
    } else {
      toast(t("Subscription canceled"), t("It ends with the period you already paid for and is not billed again."), { type: "success" });
    }
    url.searchParams.delete("checkout");
    url.searchParams.delete("switched");
    url.searchParams.delete("canceled");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [toast, cards, feeOverride, t]);

  const go = (key, endpoint, body) => open(key, endpoint, { ...body, return_to: currentPath() });

  if (!paid) {
    const options = cards.filter((card) => planOffer(status, card.id) === "checkout");
    if (options.length === 0) {
      return <p className="mt-6 text-sm font-medium text-white/55">{t("Your grant gives you every paid plan with no end date, so there is nothing to buy.")}</p>;
    }
    const covered = options.every((card) => grantCovers(grant, card.id));
    if (covered && !browsing) {
      return (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-56 text-sm font-medium text-white/55">
            {t("Your grant already includes every paid plan, so there is nothing to buy. A subscription would keep the plan after the grant ends.")}
          </p>
          <Button size="sm" onClick={() => setBrowsing(true)}>
            {t("Subscribe anyway")}
          </Button>
        </div>
      );
    }
    return (
      <div className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-white">{covered ? t("Subscribe") : t("Upgrade")}</p>
          <PlanCurrencySwitch value={chosen} onChange={setChosen} label={t("Pay in")} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map((card) => {
            const included = includedNote(card);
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
                    onClick={() => go(card.key, "/api/subscription/checkout", { plan: card.key, currency: chosen })}
                  >
                    {busy === card.key
                      ? t("Opening Stripe...")
                      : included
                        ? t("Subscribe to {plan}", { plan: card.name })
                        : t("Choose {plan}", { plan: card.name })}
                  </Button>
                }
              />
            );
          })}
        </div>
        <p className="mt-3 text-xs font-medium text-white/40">
          {grant ? `${t("Your grant stays as it is.")} ` : ""}
          {t("Billed monthly in {currency} until you cancel. The checkout asks for your name and billing address; a company name and tax ID are optional.", { currency: chosen })}
        </p>
      </div>
    );
  }

  const switches = cards.filter((card) => planOffer(status, card.id) === "change");

  return (
    <div className="mt-6 flex flex-col gap-4">
      {switches.map((card) => {
        const included = includedNote(card);
        return (
          <PlanOption
            key={card.id}
            card={card}
            currency={currency}
            included={included}
            action={
              <Button
                variant={card.id === "NETWORK" && !included ? "primary" : "secondary"}
                busy={busy === `change:${card.key}`}
                disabled={Boolean(busy) && busy !== `change:${card.key}`}
                onClick={() => go(`change:${card.key}`, "/api/subscription/change", { plan: card.key })}
              >
                {busy === `change:${card.key}`
                  ? t("Opening Stripe...")
                  : included
                    ? t("Switch subscription to {plan}", { plan: card.name })
                    : t("Switch to {plan}", { plan: card.name })}
              </Button>
            }
          />
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button busy={busy === "portal"} disabled={Boolean(busy) && busy !== "portal"} onClick={() => go("portal", "/api/subscription/portal", {})}>
          {busy === "portal" ? t("Opening Stripe...") : t("Manage plan")}
        </Button>
        <p className="min-w-0 flex-1 basis-56 text-xs font-medium text-white/40">
          {currency ? `${t("Billed monthly in {currency}.", { currency })} ` : ""}
          {switches.length
            ? t("Stripe shows the prorated amount before you switch. Cancel or change the payment method with Manage plan.")
            : t("Cancel or change the payment method with Manage plan.")}
        </p>
      </div>
    </div>
  );
}
