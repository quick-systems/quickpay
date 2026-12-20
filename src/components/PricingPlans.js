"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";

import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";
import Segmented from "@/components/home/Segmented";
import { ArrowIcon, CheckIcon } from "@/components/home/ui";
import { formatPlanAmount } from "@/lib/plans";
import { useT } from "@/components/i18n/I18nProvider";

// Sale amounts for the fee example, per plan currency.
const AMOUNTS = { PLN: [20, 50, 100, 250], EUR: [10, 25, 50, 100], USD: [10, 25, 50, 100] };

// The same rounding as applicationFee() in src/lib/fees.js: whole minor units, rounded half up.
const platformFee = (amount, percent) => Math.round((Math.round(amount * 100) * percent) / 100) / 100;

// The plan is shared with the plan switch above on phones, so the example always matches the card on screen.
function FeeExample({ cards, currency, planId, setPlanId, t }) {
  const amounts = AMOUNTS[currency] ?? AMOUNTS.USD;
  const [pick, setPick] = useState(1);
  const card = cards.find((item) => item.id === planId) ?? cards[0];
  const amount = amounts[pick];
  const fee = platformFee(amount, card.feePercent);
  const kept = amount - fee;
  const feeShare = amount > 0 ? (fee / amount) * 100 : 0;

  return (
    <div id="fees" className="lp-reveal mt-6 scroll-mt-24 overflow-hidden rounded-[1.75rem] border border-white/[0.08] bg-[#08070b]">
      <div className="flex flex-col gap-4 border-b border-white/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="text-lg font-semibold tracking-tight text-white">{t("What one sale looks like")}</p>
          <p className="mt-1 text-[13px] text-white/45">{t("Pick a plan and a price.")}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Segmented stretch label={t("Plan")} value={planId} onChange={setPlanId} items={cards.map((item) => ({ id: item.id, label: item.name }))} />
          <div className="flex items-center gap-2">
            <Segmented
              stretch
              label={t("Sale amount")}
              value={String(pick)}
              onChange={(value) => setPick(Number(value))}
              items={amounts.map((value, index) => ({
                id: String(index),
                // Phones show the bare numbers with the currency once beside them, so all four fit.
                label: (
                  <>
                    <span className="sm:hidden">{value}</span>
                    <span className="max-sm:hidden">{formatPlanAmount(value, currency)}</span>
                  </>
                ),
              }))}
            />
            <span className="shrink-0 font-mono text-[11px] text-white/40 sm:hidden">{currency}</span>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-8">
        <div className="flex h-12 overflow-hidden rounded-2xl sm:h-14" aria-hidden="true">
          <div className="flex items-center rounded-l-2xl bg-gradient-to-r from-[#2dd4a7]/25 to-[#2dd4a7]/45 px-4 text-[13px] font-semibold text-[#c8fff0] transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" style={{ width: `${100 - feeShare}%` }}>
            {t("You")}
          </div>
          <div className="bg-[#b66dff] transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" style={{ width: `${feeShare}%`, minWidth: fee > 0 ? 6 : 0 }} />
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.06] text-[14px] sm:mt-6 sm:grid-cols-4" aria-live="polite">
          <div className="bg-[#08070b] p-4">
            <dt className="text-white/45">{t("Sale")}</dt>
            <dd className="mt-1 whitespace-nowrap text-lg font-semibold tabular-nums sm:text-xl text-white">{t.money(amount, currency)}</dd>
          </div>
          <div className="bg-[#08070b] p-4">
            <dt className="flex items-start gap-2 text-white/45">
              <span className="mt-[0.45em] h-2 w-2 shrink-0 rounded-full bg-[#b66dff]" aria-hidden="true" />
              <span>{t("Platform fee")} ({t.percent(card.feePercent)})</span>
            </dt>
            <dd className="mt-1 whitespace-nowrap text-lg font-semibold tabular-nums sm:text-xl text-white">{fee > 0 ? `-${t.money(fee, currency)}` : t.money(0, currency)}</dd>
          </div>
          <div className="bg-[#08070b] p-4">
            <dt className="flex items-start gap-2 text-white/45">
              <span className="mt-[0.45em] h-2 w-2 shrink-0 rounded-full border border-white/40" aria-hidden="true" />
              <span>{t("Stripe processing fee")}</span>
            </dt>
            <dd className="mt-1 text-[13px] leading-snug text-white/70">{t("Set by Stripe, the same on every plan")}</dd>
          </div>
          <div className="bg-[#08070b] p-4">
            <dt className="flex items-start gap-2 text-white/45">
              <span className="mt-[0.45em] h-2 w-2 shrink-0 rounded-full bg-[#2dd4a7]" aria-hidden="true" />
              <span>{t("You receive")}</span>
            </dt>
            <dd className="mt-1 whitespace-nowrap text-lg font-semibold tabular-nums sm:text-xl text-[#5ef0c6]">{t.money(kept, currency)}</dd>
            <dd className="text-[12px] text-white/40">{t("minus Stripe's fee")}</dd>
          </div>
        </dl>
        <p className="mt-4 text-[12px] leading-relaxed text-white/40">
          {t("quickpay's share of each sale, set by your plan. Taken from the sale through Stripe, never billed separately.")}{" "}
          {t("Charged by Stripe on your own account, the same on every plan. Your rate is shown on Payouts.")}
        </p>
      </div>
    </div>
  );
}

// What a plan adds in each app, from the shared plan catalog through planCards, so it matches what the apps enforce.
function PlanFeatures({ card, t }) {
  const { shops, historyDays, proThemes, customDomain, teamMembers, exportSchedules, exportRetentionDays, webhookHistoryDays, checkoutIdentity } = card.limits;
  const groups = [
    {
      name: "quickpay",
      dot: "bg-[#b66dff]",
      lines: [
        t("Sales charts for {count} days", { count: historyDays }),
        t("Webhook retries, {count} days of history", { count: webhookHistoryDays }),
        teamMembers > 0 && t.n(teamMembers, "Team access for {count} person", "Team access for {count} people"),
        exportSchedules > 0 &&
          t.n(exportSchedules, "{count} scheduled export, kept {days} days", "{count} scheduled exports, kept {days} days", { days: exportRetentionDays }),
        checkoutIdentity && t("Checkout name and logo per website"),
      ].filter(Boolean),
    },
    {
      name: "quickshop",
      dot: "bg-[#5eead4]",
      lines: [
        shops == null ? t("Unlimited shops") : t("Up to {count} shops", { count: shops }),
        t("Sales charts for {count} days", { count: historyDays }),
        proThemes && customDomain && t("Pro themes and a custom domain"),
      ].filter(Boolean),
    },
  ];
  return (
    <div className="relative mt-6 space-y-5">
      {groups.map((group) => (
        <div key={group.name}>
          <p className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-white/40">
            <span className={`h-1.5 w-1.5 rounded-full ${group.dot}`} aria-hidden="true" />
            {group.name}
          </p>
          <ul className="mt-2.5 space-y-2">
            {group.lines.map((line) => (
              <li key={line} className="flex gap-2.5 text-[13.5px] leading-snug text-white/75">
                <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
                {line}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {card.prioritySupport && (
        <p className="flex gap-2.5 border-t border-white/[0.07] pt-4 text-[13.5px] font-medium text-white/85">
          <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
          {t("Priority support")}
        </p>
      )}
    </div>
  );
}

// The fee is shown as plain text, not an animated counter, so it reads the same with or without scripts.
export default function PricingPlans({ cards }) {
  const t = useT();
  const [currency, setCurrency] = usePlanCurrency();
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated" && Boolean(session?.user);
  const planHref = signedIn ? "/dash/account" : `/auth?callbackUrl=${encodeURIComponent("/dash/account")}`;
  // Phones and tablets show one plan at a time, picked here, instead of three full cards in a row down the page.
  const [shown, setShown] = useState(cards[0].id);

  return (
    <div className="mt-12">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <span className="text-[13px] text-white/45">{t("Show prices in")}</span>
        <PlanCurrencySwitch value={currency} onChange={setCurrency} label={t("Show prices in")} />
      </div>

      <div className="mt-8 flex justify-center lg:hidden">
        <Segmented stretch label={t("Plan")} value={shown} onChange={setShown} items={cards.map((item) => ({ id: item.id, label: item.name }))} />
      </div>

      {/* Phones and tablets stack the three cards in one grid cell and show the picked one, so the row is always as
          tall as the longest card: switching plans here or in the calculator below never moves the page. */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:mx-auto sm:max-w-xl lg:mt-10 lg:max-w-none lg:grid-cols-3">
        {cards.map((card, index) => {
          const free = card.id === "BASIC";

          return (
            <div
              key={card.id}
              data-shown={card.id === shown}
              className={`lp-reveal lp-lift group relative flex flex-col rounded-[1.75rem] p-px max-lg:[grid-area:1/1] ${card.id === shown ? "" : "max-lg:invisible"} ${
                free ? "bg-gradient-to-b from-[#c084fc] via-[#611aa8]/50 to-white/[0.06]" : "bg-white/[0.08] hover:bg-white/[0.14]"
              }`}
              style={{ animationRangeStart: `entry ${index * 8}%` }}
            >
              {/* Picked after a switch, the card's content fades up: the animation is only set on the picked card, so it
                  starts again each time a card becomes the picked one. */}
              <div className={`relative flex h-full flex-col overflow-hidden rounded-[calc(1.75rem-1px)] p-6 max-lg:group-data-[shown=true]:animate-[lpXIn_0.45s_cubic-bezier(0.16,1,0.3,1)_backwards] sm:p-8 ${free ? "bg-[#0e0918]" : "bg-[#09090c]"}`}>
                {free && <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-[#8b3dff]/30 blur-3xl" aria-hidden="true" />}
                <div className="relative flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-white">{card.name}</h3>
                  {free && (
                    <span className="rounded-full border border-[#b66dff]/40 bg-[#b66dff]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#e3cfff]">
                      {t("Start here")}
                    </span>
                  )}
                </div>

                <p className="relative mt-6 text-[4.5rem] font-semibold leading-[0.85] tabular-nums tracking-[-0.06em] text-white sm:mt-8 sm:text-[5.5rem]">{t.percent(card.feePercent)}</p>
                <p className="relative mt-3 text-sm text-white/50">{card.feePercent === 0 ? t("No platform fee") : t("platform fee per sale")}</p>

                <div className="relative mt-7 flex items-baseline gap-1.5 border-t border-white/[0.07] pt-5">
                  {free ? (
                    <>
                      <span className="text-xl font-semibold text-white">{formatPlanAmount(0, currency)}</span>
                      <span className="text-sm text-white/45">{t("No monthly fee")}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-xl font-semibold tabular-nums text-white">{formatPlanAmount(card.prices[currency], currency)}</span>
                      <span className="text-sm text-white/45">{t("a month")}</span>
                    </>
                  )}
                </div>

                <PlanFeatures card={card} t={t} />

                <div className="relative mt-auto pt-8">
                  {free ? (
                    <Link href={signedIn ? "/dash" : "/auth"} className="lp-btn lp-btn-primary lp-btn-md w-full">
                      {signedIn ? t("Go to dashboard") : t("Start selling for free")}
                      <ArrowIcon />
                    </Link>
                  ) : (
                    <Link href={planHref} className="lp-btn lp-btn-ghost lp-btn-md w-full">
                      {t("Choose {plan}", { plan: card.name })}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="lp-reveal mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-white/50">
        <span className="text-white/35">{t("Every plan")}:</span>
        <span className="flex items-center gap-1.5">
          <CheckIcon className="h-3.5 w-3.5 text-[#c99bff]" /> {t("Unlimited servers, websites and products")}
        </span>
        <span className="flex items-center gap-1.5">
          <CheckIcon className="h-3.5 w-3.5 text-[#c99bff]" /> {t("Sales list, exports and webhooks")}
        </span>
      </p>

      <FeeExample cards={cards} currency={currency} planId={shown} setPlanId={setShown} t={t} />
    </div>
  );
}
