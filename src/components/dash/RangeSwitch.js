import Link from "next/link";

import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { TREND_RANGES } from "@/lib/dash-stats";
import { planCatalog } from "@/lib/plans";

/** The 30, 90 and 365 day switch. A range the plan does not reach links to the plans and names the one that opens it. */
export default function RangeSwitch({ range, ranges, hrefFor, t }) {
  const plans = planCatalog();
  const options = TREND_RANGES.map((days) => ({ days, plan: ["BASIC", "PRO", "NETWORK"].map((id) => plans[id]).find((plan) => plan.analyticsDays >= days)?.name }));
  return (
    <nav aria-label={t("Chart range")} className={`${segmentGroupClass} w-fit max-w-full overflow-x-auto`}>
      {options.map((option) => {
        const label = t("{days} days", { days: option.days });
        if (!ranges.includes(option.days)) {
          return (
            <Link
              key={option.days}
              href="/dash/account#plan"
              className={`${segmentClass(false)} whitespace-nowrap`}
              title={t("Charts reach back {days} days on {plan}", { days: option.days, plan: option.plan })}
            >
              {label}
              <span className="rounded-full border border-white/15 px-1.5 text-xs text-qp-text-3">{option.plan}</span>
            </Link>
          );
        }
        return (
          <Link
            key={option.days}
            href={hrefFor(option.days)}
            scroll={false}
            aria-current={option.days === range ? "page" : undefined}
            className={`${segmentClass(option.days === range)} whitespace-nowrap`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
