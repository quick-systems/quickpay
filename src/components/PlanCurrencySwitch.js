"use client";

import { useState, useSyncExternalStore } from "react";
import { currencyForLocale, PLAN_CURRENCIES } from "@/lib/plans";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";

const subscribeNothing = () => () => {};

/** The plan currency: the viewer's pick, else one that fits their browser language. */
export function usePlanCurrency() {
  const locale = useSyncExternalStore(subscribeNothing, () => navigator.language || "", () => "");
  const [picked, setPicked] = useState(null);
  return [picked ?? currencyForLocale(locale), setPicked];
}

export default function PlanCurrencySwitch({ value, onChange, label = "Currency", className = "" }) {
  return (
    <div role="radiogroup" aria-label={label} className={`${segmentGroupClass} w-fit ${className}`}>
      {PLAN_CURRENCIES.map((code) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={value === code}
          onClick={() => onChange(code)}
          className={`${segmentClass(value === code)} min-w-12 font-mono tracking-wider`}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
