"use client";

import { useId, useState } from "react";

import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { buttonClass, focusRing, iconButtonClass, inputClass } from "@/components/ui/styles";

export { inputClass };

export function Button({ variant = "secondary", size = "md", busy = false, className = "", children, disabled, ...props }) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${buttonClass(variant, size)} ${className}`}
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

export function CopyButton({ value, label, className = "" }) {
  const t = useT();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async (event) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast(t("Could not copy"), t("Your browser blocked clipboard access."), { type: "error" });
    }
  };

  return (
    <button type="button" onClick={copy} aria-label={copied ? t("Copied") : label} title={copied ? t("Copied") : label} className={`${iconButtonClass} ${className}`}>
      {copied ? (
        <svg viewBox="0 0 20 20" className="h-4 w-4 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="7" y="7" width="10" height="10" rx="2" />
          <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

export function Field({ label, hint, error, optional, counter, children, id: forcedId, className = "" }) {
  const t = useT();
  const generated = useId();
  const id = forcedId ?? generated;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const control = typeof children === "function" ? children({ id, invalid: Boolean(error), describedBy }) : children;

  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-sm font-bold text-qp-text in-[.qp-dash]:font-semibold">
          <span>{label}</span>
          {optional ? (
            <span className="text-qp-hint font-medium text-white/35 in-[.qp-dash]:text-qp-text-3">{t("Optional")}</span>
          ) : counter ? (
            <span className="font-mono text-[11px] font-medium tabular-nums text-white/30 in-[.qp-dash]:text-xs in-[.qp-dash]:text-qp-text-3">{counter}</span>
          ) : null}
        </label>
      )}
      {control}
      {error ? (
        <p id={`${id}-error`} className="text-qp-hint font-medium text-red-400" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-qp-hint font-medium text-qp-text-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Switch({ on, onChange, disabled, label, size = "md", ...props }) {
  const track = size === "sm" ? "h-5 w-9" : "h-6 w-11";
  const knob = size === "sm" ? "h-3 w-3" : "h-4 w-4";
  const offset = on ? (size === "sm" ? "translate-x-4" : "translate-x-5") : "translate-x-0";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(on)}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!on)}
      className={`relative shrink-0 rounded-full transition-colors duration-200 in-[.qp-dash]:after:absolute in-[.qp-dash]:after:-inset-2 in-[.qp-dash]:after:content-[''] ${focusRing} ${track} ${
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"
      } ${on ? "bg-qp-accent-strong" : "bg-white/10 in-[.qp-dash]:bg-white/20"}`}
      {...props}
    >
      <span
        aria-hidden="true"
        className={`absolute left-1 top-1 rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${knob} ${offset}`}
      />
    </button>
  );
}

const BADGES = {
  neutral: "border-qp-line text-qp-text-2",
  accent: "border-qp-accent/40 text-qp-accent-text",
  success: "border-emerald-400/30 text-emerald-300",
  warning: "border-amber-400/30 text-amber-300",
  danger: "border-red-500/30 text-red-400",
};

const DOTS = {
  neutral: "bg-white/40",
  accent: "bg-qp-accent",
  success: "bg-emerald-300",
  warning: "bg-amber-300",
  danger: "bg-red-400",
};

export function Badge({ tone = "neutral", dot = false, children, className = "" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold in-[.qp-dash]:text-xs in-[.qp-dash]:font-semibold ${BADGES[tone] ?? BADGES.neutral} ${className}`}
    >
      {dot && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOTS[tone] ?? DOTS.neutral}`} />}
      {children}
    </span>
  );
}

const NOTICES = {
  neutral: "border-qp-line bg-white/[0.04]",
  accent: "border-qp-accent/35 bg-qp-accent-strong/[0.08]",
  warning: "border-amber-400/30 bg-amber-400/[0.06]",
  danger: "border-red-500/30 bg-red-500/[0.07]",
  success: "border-emerald-400/25 bg-emerald-400/[0.06]",
};

export function Notice({ tone = "neutral", title, children, action }) {
  return (
    <div className={`flex flex-col gap-3 rounded-qp-control border p-4 sm:flex-row sm:items-center sm:justify-between ${NOTICES[tone] ?? NOTICES.neutral}`}>
      <div className="min-w-0">
        {title && <p className="text-sm font-bold text-qp-text in-[.qp-dash]:font-semibold">{title}</p>}
        {children && <div className="mt-0.5 text-sm font-medium text-qp-text-2 in-[.qp-dash]:font-normal">{children}</div>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action, icon }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-qp-panel border border-dashed border-qp-line px-6 py-12 text-center">
      {icon && (
        <span className="flex h-11 w-11 items-center justify-center rounded-qp-control border border-qp-line bg-white/5 text-qp-accent" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="text-sm font-bold text-white/80 in-[.qp-dash]:font-semibold in-[.qp-dash]:text-qp-text">{title}</p>
      {children && <p className="max-w-sm text-sm font-medium text-qp-text-3 in-[.qp-dash]:font-normal in-[.qp-dash]:text-qp-text-2">{children}</p>}
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
