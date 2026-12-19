"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";
import { ArrowIcon, CheckIcon } from "@/components/home/ui";
import { formatPlanAmount } from "@/lib/plans";
import { useT } from "@/components/i18n/I18nProvider";

// The fee is shown as plain text, not an animated counter, so it reads the same with or without scripts.
export default function PricingPlans({ cards }) {
  const t = useT();
  const [currency, setCurrency] = usePlanCurrency();
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated" && Boolean(session?.user);
  const planHref = signedIn ? "/dash/account" : `/auth?callbackUrl=${encodeURIComponent("/dash/account")}`;

  return (
    <div className="mt-12">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <span className="text-[13px] text-white/45">{t("Show prices in")}</span>
        <PlanCurrencySwitch value={currency} onChange={setCurrency} label={t("Show prices in")} />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {cards.map((card) => {
          const free = card.id === "BASIC";
          const features = [
            t("Unlimited servers, websites and products"),
            t("Payments go to your own Stripe account"),
            card.quickshop,
          ];
          if (card.prioritySupport) features.push(t("Priority support"));

          return (
            <div
              key={card.id}
              className={`relative flex flex-col rounded-[1.4rem] p-px ${
                free ? "bg-gradient-to-b from-[#b66dff]/70 via-[#611aa8]/40 to-white/[0.06]" : "bg-white/[0.08]"
              }`}
            >
              <div className={`flex h-full flex-col rounded-[calc(1.4rem-1px)] p-7 sm:p-8 ${free ? "bg-[#0d0916]" : "bg-[#09090c]"}`}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-white">{card.name}</h3>
                  {free && (
                    <span className="rounded-full border border-[#b66dff]/40 bg-[#b66dff]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#e3cfff]">
                      {t("Start here")}
                    </span>
                  )}
                </div>

                <p className="mt-6 flex items-baseline gap-2">
                  <span className="text-6xl font-semibold tabular-nums tracking-[-0.04em] text-white">{t.percent(card.feePercent)}</span>
                </p>
                <p className="mt-1 text-sm text-white/50">{card.feePercent === 0 ? t("No platform fee") : t("platform fee per sale")}</p>

                <div className="mt-6 flex items-baseline gap-1.5 border-t border-white/[0.07] pt-5">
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

                <ul className="mt-6 flex-1 space-y-3">
                  {features.map((line) => (
                    <li key={line} className="flex gap-2.5 text-sm leading-relaxed text-white/65">
                      <CheckIcon className="mt-1 h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8">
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

      <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.08] sm:grid-cols-2">
        <div className="bg-[#09090c] p-5 sm:p-6">
          <p className="text-sm font-semibold text-white">{t("Platform fee")}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("quickpay's share of each sale, set by your plan. Taken from the sale through Stripe, never billed separately.")}</p>
        </div>
        <div className="bg-[#09090c] p-5 sm:p-6">
          <p className="text-sm font-semibold text-white">{t("Stripe processing fee")}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("Charged by Stripe on your own account, the same on every plan. Your rate is shown on Payouts.")}</p>
        </div>
      </div>
    </div>
  );
}
