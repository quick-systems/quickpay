"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/browser-state";
import { useT } from "@/components/i18n/I18nProvider";

export default function CountUp({ value, decimals = 0, suffix = "", currency, format, duration = 900, className }) {
  const t = useT();
  const [display, setDisplay] = useState(0);
  const ref = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const node = ref.current;
    if (!node || reduced) return;
    let frame;
    let done = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || done) return;
        done = true;

        const start = performance.now();
        const tick = (now) => {
          const progress = duration <= 0 ? 1 : Math.min(1, (now - start) / duration);
          setDisplay(value * (1 - Math.pow(1 - progress, 3)));
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration, reduced]);

  const render = (amount) => {
    if (format) return format(amount);
    if (currency) return t.money(amount, currency);
    const fixed = Number(amount).toFixed(decimals);
    if (t.lang === "en") return `${fixed}${suffix}`;
    // Other languages write the decimal separator their own way (9,5 in Polish and German).
    const options = { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false };
    return `${t.number(Number(fixed), options)}${suffix}`;
  };

  // The final value sits invisibly in the same grid cell as the counting one, so the number holds its full width
  // from the first frame and nothing beside it shifts while it counts.
  return (
    <span ref={ref} className={`inline-grid tabular-nums ${className ?? ""}`}>
      <span className="sr-only">{render(value)}</span>
      <span aria-hidden="true" className="invisible [grid-area:1/1]">
        {render(value)}
      </span>
      <span aria-hidden="true" className="[grid-area:1/1]">
        {render(reduced ? value : display)}
      </span>
    </span>
  );
}
