"use client";

import { useId } from "react";

export const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 hover:border-white/20 focus:border-[#b66dff]/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500/50";

const BUTTONS = {
  primary:
    "bg-[#611aa8] text-white hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60",
  secondary:
    "border border-white/10 bg-white/5 text-white/80 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/40",
  ghost: "text-white/50 hover:bg-white/5 hover:text-white",
  danger: "bg-red-500 text-white hover:bg-red-600 focus-visible:ring-2 focus-visible:ring-red-400/60",
  dangerGhost: "border border-white/10 text-white/50 hover:border-red-500/40 hover:text-red-400",
};

const SIZES = {
  sm: "rounded-lg px-3 py-1.5 text-xs",
  md: "rounded-xl px-4 py-2.5 text-sm",
};

export function Button({ variant = "secondary", size = "md", busy = false, className = "", children, disabled, ...props }) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-bold outline-none transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${SIZES[size]} ${BUTTONS[variant]} ${className}`}
      {...props}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "h-3.5 w-3.5" }) {
  return (
    <svg viewBox="0 0 24 24" className={`animate-spin ${className}`} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Field({ label, hint, error, optional, children, id: forcedId, className = "" }) {
  const generated = useId();
  const id = forcedId ?? generated;
  const control = typeof children === "function" ? children({ id, invalid: Boolean(error) }) : children;

  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-sm font-bold text-white">
          <span>{label}</span>
          {optional && <span className="text-xs font-medium text-white/30">Optional</span>}
        </label>
      )}
      {control}
      {error ? (
        <p className="text-xs font-medium text-red-400" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs font-medium text-white/40">{hint}</p>
      ) : null}
    </div>
  );
}

export function Switch({ on, onChange, disabled, label, size = "md" }) {
  const track = size === "sm" ? "h-5 w-9" : "h-6 w-11";
  const knob = size === "sm" ? "h-3 w-3" : "h-4 w-4";
  const offset = size === "sm" ? (on ? "left-5" : "left-1") : on ? "left-6" : "left-1";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(on)}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!on)}
      className={`relative shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${track} ${
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"
      } ${on ? "bg-[#611aa8]" : "bg-white/10"}`}
    >
      <span className={`absolute top-1 rounded-full bg-white transition-all duration-200 ${knob} ${offset}`} />
    </button>
  );
}

const BADGES = {
  neutral: "border-white/10 text-white/50",
  accent: "border-[#b66dff]/40 text-[#b66dff]",
  success: "border-emerald-400/30 text-emerald-300",
  warning: "border-amber-400/30 text-amber-300",
  danger: "border-red-500/30 text-red-400",
};

export function Badge({ tone = "neutral", children, className = "" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${BADGES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Notice({ tone = "neutral", title, children, action }) {
  const tones = {
    neutral: "border-white/10 bg-white/5",
    accent: "border-[#b66dff]/40 bg-[#b66dff]/[0.06]",
    warning: "border-amber-400/30 bg-amber-400/[0.06]",
    danger: "border-red-500/30 bg-red-500/[0.07]",
  };
  return (
    <div className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${tones[tone]}`}>
      <div className="min-w-0">
        {title && <p className="text-sm font-bold text-white">{title}</p>}
        {children && <div className="mt-0.5 text-sm font-medium text-white/55">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-white/10 px-6 py-12 text-center">
      <p className="text-sm font-bold text-white/70">{title}</p>
      {children && <p className="max-w-sm text-sm font-medium text-white/35">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
