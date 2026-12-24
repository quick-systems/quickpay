"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { inputClass, Spinner } from "@/components/ui/controls";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const MAX_QUERY = 100;
const DEBOUNCE_MS = 300;

const normalise = (value) => String(value ?? "").trim().slice(0, MAX_QUERY);

const SOURCES = [
  ["all", msg("All sources")],
  ["discord", "Discord"],
  ["website", msg("Website")],
];

function Segment({ label, options, value, onChange }) {
  return (
    <div className={`${segmentGroupClass} max-w-full overflow-x-auto`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          className={`${segmentClass(value === option.key)} whitespace-nowrap`}
        >
          {option.label}
          {option.count > 0 && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                option.highlight ? "bg-amber-300/15 text-amber-300" : "bg-white/5 text-qp-text-2"
              }`}
            >
              {option.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export default function SalesFilters({ source, status, q, attentionCount, refundedCount }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(q);
  const [seen, setSeen] = useState(q);
  const [sent, setSent] = useState(q);

  if (q !== seen) {
    setSeen(q);
    if (q !== sent) setText(q);
  }

  const navigate = useCallback(
    (updates) => {
      const next = { source, status, q, ...updates };
      const params = new URLSearchParams();
      if (next.source && next.source !== "all") params.set("source", next.source);
      if (next.status && next.status !== "all") params.set("status", next.status);
      if (next.q) params.set("q", next.q);
      const query = params.toString();
      startTransition(() => {
        router.replace(query ? `/dash/sales?${query}` : "/dash/sales", { scroll: false });
      });
    },
    [router, source, status, q]
  );

  useEffect(() => {
    const value = normalise(text);
    if (value === q) return undefined;
    const timer = setTimeout(() => {
      setSent(value);
      navigate({ q: value });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, q, navigate]);

  const active = source !== "all" || status !== "all" || Boolean(q) || Boolean(normalise(text));

  const pick = (updates) => {
    const value = normalise(text);
    setSent(value);
    navigate({ ...updates, q: value });
  };

  const clear = () => {
    setText("");
    setSent("");
    navigate({ source: "all", status: "all", q: "" });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor="sales-search" className="sr-only">
          {t("Search sales")}
        </label>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-qp-text-3"
        >
          <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" />
          <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          id="sales-search"
          type="search"
          value={text}
          maxLength={MAX_QUERY}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && text) {
              event.preventDefault();
              setText("");
            }
          }}
          placeholder={t("Item, email, Discord ID or sale ID")}
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} pl-10 pr-10`}
        />
        {pending && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-qp-text-3" role="status" aria-label={t("Loading results")}>
            <Spinner />
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Segment
            label={t("Filter by status")}
            value={status}
            onChange={(key) => pick({ status: key })}
            options={[
              { key: "all", label: t("All") },
              { key: "attention", label: t("Needs attention"), count: attentionCount, highlight: attentionCount > 0 },
              { key: "refunded", label: t("Refunded"), count: refundedCount },
            ]}
          />
          <Segment
            label={t("Filter by source")}
            value={source}
            onChange={(key) => pick({ source: key })}
            options={SOURCES.map(([key, label]) => ({ key, label: key === "discord" ? label : t(label) }))}
          />
        </div>
        {active && (
          <button
            type="button"
            onClick={clear}
            className="min-h-[var(--qp-hit-sm)] cursor-pointer rounded-qp-small px-3 py-1.5 text-qp-hint font-semibold text-qp-text-2 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50"
          >
            {t("Clear filters")}
          </button>
        )}
      </div>
    </div>
  );
}
