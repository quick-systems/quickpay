"use client";

import { memo, useId, useRef } from "react";

import { nextIndex } from "@/lib/gallery";

const KEYS = ["bg", "card", "accent", "accent2"];

function Chip({ palette, size }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 grid-cols-2 overflow-hidden rounded-full border border-white/20 ${size}`}>
      {KEYS.map((key) => (
        <span key={key} className="block" style={{ background: palette.swatch?.[key] }} />
      ))}
    </span>
  );
}

function PaletteSwatches({ palettes, value = "default", onChange, label = "Color palette", className = "" }) {
  const labelId = useId();
  const buttons = useRef([]);
  const list = Array.isArray(palettes) ? palettes : [];
  if (list.length < 2) return null;

  if (!onChange) {
    return (
      <span className={`inline-flex items-center gap-1 ${className}`} role="img" aria-label={`${list.length} palettes: ${list.map((palette) => palette.name).join(", ")}`}>
        {list.map((palette) => (
          <Chip key={palette.id} palette={palette} size="h-3.5 w-3.5" />
        ))}
      </span>
    );
  }

  const index = Math.max(0, list.findIndex((palette) => palette.id === value));
  const select = (position, focus = false) => {
    const palette = list[position];
    if (!palette) return;
    onChange(palette.id);
    if (focus) requestAnimationFrame(() => buttons.current[position]?.focus());
  };

  return (
    <div className={className}>
      <p id={labelId} className="mb-1.5 text-xs font-bold text-white/60">
        {label}: <span className="text-white">{list[index]?.name}</span>
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="flex flex-wrap gap-1"
        onKeyDown={(event) => {
          const next = nextIndex(index, list.length, event.key);
          if (next === null) return;
          event.preventDefault();
          select(next, true);
        }}
      >
        {list.map((palette, position) => {
          const active = position === index;
          return (
            <button
              key={palette.id}
              ref={(node) => {
                buttons.current[position] = node;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${palette.name}${palette.scheme ? `, ${palette.scheme}` : ""}`}
              title={palette.name}
              tabIndex={active ? 0 : -1}
              onClick={() => select(position)}
              className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 transition-[border-color,transform] duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400 motion-reduce:transition-none motion-reduce:hover:scale-100 ${
                active ? "border-purple-400" : "border-transparent"
              }`}
            >
              <Chip palette={palette} size="h-8 w-8" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default memo(PaletteSwatches);
