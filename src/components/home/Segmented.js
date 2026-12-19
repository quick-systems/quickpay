"use client";

import { useThumb } from "@/components/home/hooks";

/** A pill-shaped toggle group with a sliding thumb. Items: { id, label, icon?, after? }. */
export default function Segmented({ items, value, onChange, label, className = "" }) {
  const [ref, box] = useThumb(value);
  return (
    <div ref={ref} role="group" aria-label={label} className={`lp-seg ${className}`}>
      {box && <span className="lp-seg-thumb" style={{ width: box.w, transform: `translateX(${box.x}px)` }} aria-hidden="true" />}
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={`lp-seg-btn ${!box && active ? "bg-white/10" : ""}`}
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
