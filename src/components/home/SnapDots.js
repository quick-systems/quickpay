"use client";

import { useEffect, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";

/**
 * Position dots for a sideways snap carousel (the list with `id`): the card most in view is lit, and a dot scrolls
 * the list to its card. Only the list scrolls, never the page. Hidden where the list is a grid.
 */
export default function SnapDots({ id, count, className = "" }) {
  const t = useT();
  const [active, setActive] = useState(0);

  useEffect(() => {
    const list = document.getElementById(id);
    if (!list) return;
    const items = [...list.children];
    const observer = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (best) setActive(items.indexOf(best.target));
      },
      { root: list, threshold: [0.6, 0.9] }
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [id]);

  const go = (index) => {
    const list = document.getElementById(id);
    const item = list?.children[index];
    if (!item) return;
    const left = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
    list.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <div className={`flex justify-center gap-1.5 ${className}`}>
      {Array.from({ length: count }, (_, index) => (
        <button
          key={index}
          type="button"
          onClick={() => go(index)}
          aria-label={t("Step {step} of {steps}", { step: index + 1, steps: count })}
          aria-current={index === active ? "step" : undefined}
          className="group flex h-6 items-center px-0.5 outline-none"
        >
          <span
            className={`block h-1.5 rounded-full transition-[width,background-color] duration-300 group-focus-visible:ring-2 group-focus-visible:ring-[#b66dff]/60 ${
              index === active ? "w-5 bg-[#c99bff]" : "w-1.5 bg-white/20"
            }`}
          />
        </button>
      ))}
    </div>
  );
}
