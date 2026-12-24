"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button, Spinner, inputClass } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";
import { CUSTOMER_CURRENCIES, CUSTOMER_SORTS, MAX_QUERY, SORT_LABELS, customersHref, hasFilters, panelFilters, readCustomerFilters } from "@/lib/customer-filters";

const DEBOUNCE_MS = 300;
const PANEL_ID = "customer-filters";

/** Search and sort in one row, both applied at once, and the other filters in a panel below it. */
export default function CustomerFilters({ filters }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(filters.q);
  const [seen, setSeen] = useState(filters.q);
  const [sent, setSent] = useState(filters.q);

  // The address changed from elsewhere, for example a segment: show its search instead of the one typed here.
  if (filters.q !== seen) {
    setSeen(filters.q);
    if (filters.q !== sent) setText(filters.q);
  }

  const apply = useCallback(
    (changes) => {
      const next = readCustomerFilters({ ...filters, ...changes });
      setSent(next.q);
      startTransition(() => router.replace(customersHref(next, 1), { scroll: false }));
    },
    [filters, router]
  );

  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => apply({ q: text }), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, filters.q, apply]);

  const count = panelFilters(filters);
  const active = hasFilters(filters) || filters.sort !== "last" || Boolean(text.trim());
  const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium text-qp-text";
  const check = "flex items-center gap-2 text-sm text-qp-text max-md:min-h-10";

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply({ q: text });
        }}
      >
        <div className="relative min-w-0 flex-1 basis-60">
          <label htmlFor="customer-search" className="sr-only">
            {t("Search customers")}
          </label>
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-qp-text-3">
            <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" />
            <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            id="customer-search"
            type="search"
            value={text}
            maxLength={MAX_QUERY}
            onChange={(event) => setText(event.target.value)}
            placeholder={t("Email, Discord id or product")}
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
        <select aria-label={t("Sort")} value={filters.sort} onChange={(event) => apply({ q: text, sort: event.target.value })} className={`${inputClass} w-auto! max-w-full max-sm:flex-1 max-sm:basis-56`}>
          {CUSTOMER_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {sort === "spend" ? `${t(SORT_LABELS.spend)} (${filters.currency})` : t(SORT_LABELS[sort])}
            </option>
          ))}
        </select>
        <Button aria-expanded={open} aria-controls={PANEL_ID} onClick={() => setOpen((value) => !value)}>
          {t("Filters")}
          {count > 0 && <span className="rounded-full bg-qp-accent/25 px-1.5 text-xs font-semibold tabular-nums text-qp-text">{count}</span>}
        </Button>
        {active && (
          <Button
            variant="ghost"
            onClick={() => {
              setText("");
              setSent("");
              startTransition(() => router.replace("/dash/customers", { scroll: false }));
            }}
          >
            {t("Clear")}
          </Button>
        )}
      </form>

      <form
        // A new address means new starting values, so the fields are made again.
        key={customersHref(filters, 1)}
        id={PANEL_ID}
        hidden={!open}
        className="qp-dash-enter rounded-qp-panel border border-qp-line bg-qp-surface p-4 sm:p-5"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          apply({ q: text, min: form.get("min"), currency: form.get("currency"), from: form.get("from"), to: form.get("to"), refunded: form.get("refunded"), subscribed: form.get("subscribed") });
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className={label}>
            <label htmlFor="customer-min">{t("Spent at least")}</label>
            <span className="flex">
              <input id="customer-min" type="number" name="min" min="0" step="0.01" inputMode="decimal" defaultValue={filters.min ?? ""} className={`${inputClass} min-w-24! flex-1 rounded-r-none!`} />
              <select name="currency" defaultValue={filters.currency} aria-label={t("Currency")} className={`${inputClass} -ml-px w-auto! shrink-0 rounded-l-none!`}>
                {CUSTOMER_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </span>
          </div>
          <label className={label}>
            {t("Last purchase from")}
            <input type="date" name="from" defaultValue={filters.from ?? ""} className={inputClass} />
          </label>
          <label className={label}>
            {t("Last purchase until")}
            <input type="date" name="to" defaultValue={filters.to ?? ""} className={inputClass} />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <label className={check}>
            <input type="checkbox" name="refunded" value="1" defaultChecked={filters.refunded} className="h-4 w-4 accent-qp-accent" />
            {t("Has a refund")}
          </label>
          <label className={check}>
            <input type="checkbox" name="subscribed" value="1" defaultChecked={filters.subscribed} className="h-4 w-4 accent-qp-accent" />
            {t("Has an active subscription")}
          </label>
          <Button type="submit" variant="primary" className="sm:ml-auto">
            {t("Apply filters")}
          </Button>
        </div>
      </form>
    </div>
  );
}
