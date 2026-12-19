"use client";

import { useThumb } from "@/components/home/hooks";

/**
 * A pill-shaped toggle group with a sliding thumb. Items: { id, label, icon?, after? }. With `stretch`, phones get a
 * full-width group of equal buttons instead of one that runs off the screen.
 */
export default function Segmented({ items, value, onChange, label, className = "", stretch = false }) {
  const [ref, box] = useThumb(value);
  return (
    <div ref={ref} role="group" aria-label={label} className={`lp-seg ${stretch ? "max-sm:flex max-sm:w-full" : ""} ${className}`}>
      {box && <span className="lp-seg-thumb" style={{ width: box.w, transform: `translateX(${box.x}px)` }} aria-hidden="true" />}
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={`lp-seg-btn ${stretch ? "max-sm:flex-1 max-sm:justify-center max-sm:px-2" : ""} ${!box && active ? "bg-white/10" : ""}`}
          >
            {item.icon && <span className="hidden sm:inline-flex">{item.icon}</span>}
            {item.label}
            {item.after}
          </button>
        );
      })}
    </div>
  );
}
