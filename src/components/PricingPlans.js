"use client";

import CountUp from "@/components/CountUp";
import Reveal from "@/components/Reveal";
import Spotlight from "@/components/Spotlight";
import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";
import { formatPlanAmount } from "@/lib/plans";
import { surfaceClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

const FROM = ["left", "up", "right"];

export default function PricingPlans({ cards }) {
  const t = useT();
  const [currency, setCurrency] = usePlanCurrency();

  return (
    <>
      <Reveal className="mt-10 flex justify-center">
        <PlanCurrencySwitch value={currency} onChange={setCurrency} label={t("Show prices in")} />
      </Reveal>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map((card, index) => {
          const paid = card.id !== "BASIC";
          return (
            <Reveal key={card.id} from={FROM[index] ?? "up"} delay={index * 90}>
              <Spotlight
                className={`lift flex h-full flex-col rounded-2xl border ${card.id === "NETWORK" ? "border-[#b66dff]/40" : "border-white/10"} ${surfaceClass} p-8`}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-bold text-white">{card.name}</h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      paid ? "border-[#b66dff]/40 text-[#c99bff]" : "border-white/10 text-white/45"
                    }`}
                  >
                    {paid ? t("{price}/mo", { price: formatPlanAmount(card.prices[currency], currency) }) : t("No monthly fee")}
                  </span>
                </div>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-white">
                    <CountUp value={card.feePercent} decimals={Number.isInteger(card.feePercent) ? 0 : 1} suffix="%" />
                  </span>
                  <span className="text-sm font-medium text-white/40">{t("per sale")}</span>
                </div>
                <p className="mt-3 text-sm font-medium text-white/50">
                  {paid
                    ? t("Unlimited servers, websites and products. {quickshop}.", { quickshop: card.quickshop })
                    : t("Unlimited servers, websites and products. Money settles to your own Stripe account. {quickshop}.", { quickshop: card.quickshop })}
                </p>
                {card.prioritySupport && <p className="mt-3 text-sm font-bold text-[#c99bff]">{t("Priority support")}</p>}
              </Spotlight>
            </Reveal>
          );
        })}
      </div>
    </>
  );
}
