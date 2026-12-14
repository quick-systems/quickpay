"use client";

import { CopyButton } from "@/components/ui/controls";
import { SuccessMark } from "@/components/dash/ui";
import { choiceClass, focusRing, labelClass } from "@/components/ui/styles";

export function chipClass(active) {
  return `inline-flex shrink-0 cursor-pointer items-center justify-center rounded-qp-small border px-3 py-2 text-xs font-semibold tabular-nums transition-colors duration-200 ${focusRing} ${
    active ? "border-qp-accent/60 bg-qp-accent-strong/25 text-white" : "border-qp-line bg-white/5 text-white/60 hover:border-qp-accent/30 hover:text-white"
  }`;
}

export function ChoiceCards({ label, value, options, onChange, columns = 1 }) {
  const enabled = options.filter((option) => !option.disabled);
  const onKeyDown = (event) => {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step || enabled.length === 0) return;
    event.preventDefault();
    const at = enabled.findIndex((option) => option.value === value);
    const next = enabled[(at + step + enabled.length) % enabled.length];
    onChange(next.value);
    event.currentTarget.querySelector(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`grid grid-cols-1 gap-2 ${columns === 2 ? "sm:grid-cols-2" : columns === 3 ? "sm:grid-cols-3" : ""}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            data-value={option.value}
            aria-checked={active}
            disabled={option.disabled}
            tabIndex={active || (!enabled.some((item) => item.value === value) && option === enabled[0]) ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={`${choiceClass(active)} flex-col items-start gap-1 px-4 py-3`}
          >
            <span className="text-sm font-semibold">{option.title}</span>
            {option.text && <span className="text-xs font-medium text-white/50">{option.text}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function CopyRow({ label, value, copyLabel, hint, multiline = false }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className={labelClass}>{label}</p>
        <CopyButton value={value} label={copyLabel} />
      </div>
      <pre
        className={`min-w-0 overflow-x-auto rounded-qp-small border border-qp-line bg-black/40 px-3 py-2.5 font-mono text-xs leading-relaxed text-white/70 ${
          multiline ? "whitespace-pre-wrap break-words" : "whitespace-pre-wrap break-all"
        }`}
      >
        <code>{value}</code>
      </pre>
      {hint && <p className="text-xs font-medium text-white/40">{hint}</p>}
    </div>
  );
}

export function DoneHeader({ title, children }) {
  return (
    <div className="flex items-start gap-4">
      <SuccessMark className="h-11 w-11" />
      <div className="min-w-0">
        <p className="text-lg font-semibold text-white">{title}</p>
        {children && <p className="mt-1 text-sm font-medium text-white/50">{children}</p>}
      </div>
    </div>
  );
}

export function PreviewFrame({ label, children, note }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-0">
      <p className={labelClass}>{label}</p>
      <div className="min-w-0 overflow-hidden rounded-qp-control border border-qp-line bg-black/40 p-4">{children}</div>
      {note && <p className="text-xs font-medium text-white/40">{note}</p>}
    </div>
  );
}

export function Section({ label, children }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-qp-control border border-qp-line bg-white/[0.02] p-4">
      <p className={labelClass}>{label}</p>
      {children}
    </section>
  );
}

export async function send(url, method, body) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({ error: true }));
  return { response, data, failed: Boolean(data?.error) };
}
