"use client";

import { Field, inputClass } from "@/components/ui/controls";
import { segmentClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

// The recurring part of a website product in the button editor: billed once, every month or every year, with an
// optional free trial and a grace period after a failed renewal. The server checks the same rules again.
export const DEFAULT_GRACE_DAYS = 3;
const MAX_DAYS = 30;

const BILLING_OPTIONS = [
  ["once", msg("One-time")],
  ["month", msg("Monthly")],
  ["year", msg("Yearly")],
];

export const recurringFormFrom = (recurring) => ({
  interval: recurring?.interval ?? "once",
  trialDays: recurring?.trialDays ? String(recurring.trialDays) : "",
  graceDays: String(recurring?.graceDays ?? DEFAULT_GRACE_DAYS),
});

const days = (value) => (String(value).trim() === "" ? null : Number(String(value).trim()));
const badDays = (value) => value !== null && (!Number.isInteger(value) || value < 0 || value > MAX_DAYS);

export function recurringFormErrors(form) {
  if (!form || form.interval === "once") return null;
  const errors = {};
  if (badDays(days(form.trialDays))) errors.trialDays = "The free trial must be a whole number of days between 0 and 30";
  if (badDays(days(form.graceDays))) errors.graceDays = "The grace period must be a whole number of days between 0 and 30";
  return Object.keys(errors).length ? errors : null;
}

export function recurringPayload(form) {
  if (!form || form.interval === "once") return { interval: null, trialDays: null };
  return {
    interval: form.interval,
    trialDays: days(form.trialDays) || null,
    graceDays: days(form.graceDays) ?? DEFAULT_GRACE_DAYS,
  };
}

export function RecurringFields({ form, onChange, errors = {}, idPrefix }) {
  const t = useT();
  const set = (patch) => onChange({ ...form, ...patch });
  const onKeyDown = (event, index) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + BILLING_OPTIONS.length) % BILLING_OPTIONS.length;
    set({ interval: BILLING_OPTIONS[next][0] });
    event.currentTarget.parentElement?.children[next]?.focus();
  };
  const recurring = form.interval !== "once";
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={t("Billing")} className="grid grid-cols-3 gap-1 rounded-qp-control border border-qp-line bg-white/5 p-1">
        {BILLING_OPTIONS.map(([key, text], index) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={form.interval === key}
            tabIndex={form.interval === key ? 0 : -1}
            onClick={() => set({ interval: key })}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={segmentClass(form.interval === key)}
          >
            {t(text)}
          </button>
        ))}
      </div>
      {recurring && (
        <div className="qp-dash-enter grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            id={`${idPrefix}-trial`}
            label={t("Free trial (days)")}
            optional
            error={t.api(errors.trialDays) || null}
            hint={t("Buyers pay nothing until the trial ends. Up to 30 days.")}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={form.trialDays}
                onChange={(event) => set({ trialDays: event.target.value })}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
          <Field
            id={`${idPrefix}-grace`}
            label={t("Grace period (days)")}
            error={t.api(errors.graceDays) || null}
            hint={t("How long buyers keep access after a renewal fails, while Stripe retries.")}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={form.graceDays}
                onChange={(event) => set({ graceDays: event.target.value })}
                inputMode="numeric"
                autoComplete="off"
                placeholder={String(DEFAULT_GRACE_DAYS)}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}
