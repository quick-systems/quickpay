"use client";

import { Field, inputClass } from "@/components/ui/controls";
import { segmentClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";
import { englishT, msg } from "@/lib/i18n";

export const TIP_SLOTS = 4;
const TIP_MAX = 100000;

const decimals = (currency) => (ZERO_DECIMAL.has(currency) ? 0 : 2);
const amountText = (value, currency) => Number(value).toFixed(decimals(currency));

function readAmount(raw) {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export function tipFormFrom(tip, currency) {
  if (!tip) {
    const whole = ZERO_DECIMAL.has(currency);
    return { min: whole ? "500" : "5", max: whole ? "50000" : "500", suggested: whole ? ["500", "1000", "2500", "5000"] : ["5", "10", "25", "50"] };
  }
  const suggested = tip.suggested.map((value) => amountText(value, currency));
  while (suggested.length < TIP_SLOTS) suggested.push("");
  return { min: amountText(tip.min, currency), max: amountText(tip.max, currency), suggested };
}

export function tipPayload(form) {
  return { min: form.min.trim(), max: form.max.trim(), suggested: form.suggested.map((value) => value.trim()).filter(Boolean) };
}

export function tipFormErrors(form, currency, t = englishT) {
  const errors = {};
  const floor = fromMinorUnits(MIN_CHARGE_MINOR, currency);
  const digits = decimals(currency);
  const amount = (value) => t.number(value, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
  const check = (raw, name) => {
    const label = t(name);
    const value = readAmount(raw);
    if (!String(raw ?? "").trim() || !Number.isFinite(value)) return t("{label}: use a number like 5 or 4,99.", { label });
    if (toMinorUnits(value, currency) < MIN_CHARGE_MINOR) return t("{label}: at least {amount} {currency}.", { label, amount: amount(floor), currency });
    if (digits === 0 && !Number.isInteger(value)) return t("{label}: use a whole number for {currency}.", { label, currency });
    if (value > TIP_MAX) return t("{label}: at most {max}.", { label, max: TIP_MAX });
    return null;
  };
  errors.min = check(form.min, msg("Minimum"));
  errors.max = check(form.max, msg("Maximum"));
  if (!errors.min && !errors.max && readAmount(form.min) > readAmount(form.max)) errors.max = t("The maximum must be at least the minimum.");
  const low = readAmount(form.min);
  const high = readAmount(form.max);
  for (const raw of form.suggested) {
    if (!raw.trim()) continue;
    const problem = check(raw, msg("Quick amounts"));
    if (problem) {
      errors.suggested = problem;
      break;
    }
    const value = readAmount(raw);
    if (Number.isFinite(low) && Number.isFinite(high) && (value < low || value > high)) {
      errors.suggested = t("Quick amounts must sit between the minimum and the maximum.");
      break;
    }
  }
  return Object.fromEntries(Object.entries(errors).filter(([, value]) => value));
}

const PRICING_OPTIONS = [
  ["fixed", msg("Fixed price")],
  ["tip", msg("Pay what you want")],
];

export function PricingSwitch({ value, onChange, label }) {
  const t = useT();
  const options = PRICING_OPTIONS;
  const onKeyDown = (event, index) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next][0]);
    event.currentTarget.parentElement?.children[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label ?? t("Pricing")} className="grid grid-cols-2 gap-1 rounded-qp-control border border-qp-line bg-white/5 p-1">
      {options.map(([key, text], index) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          tabIndex={value === key ? 0 : -1}
          onClick={() => onChange(key)}
          onKeyDown={(event) => onKeyDown(event, index)}
          className={segmentClass(value === key)}
        >
          {t(text)}
        </button>
      ))}
    </div>
  );
}

export default function TipPricing({ form, currency, errors = {}, onChange, idPrefix }) {
  const t = useT();
  const set = (patch) => onChange({ ...form, ...patch });
  const placeholder = ZERO_DECIMAL.has(currency) ? "500" : "5";
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${idPrefix}-min`} label={t("Minimum ({currency})", { currency })} error={errors.min}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={form.min}
              inputMode="decimal"
              autoComplete="off"
              placeholder={placeholder}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(event) => set({ min: event.target.value })}
              className={`${inputClass} tabular-nums`}
            />
          )}
        </Field>
        <Field id={`${idPrefix}-max`} label={t("Maximum ({currency})", { currency })} error={errors.max}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={form.max}
              inputMode="decimal"
              autoComplete="off"
              placeholder={ZERO_DECIMAL.has(currency) ? "50000" : "500"}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(event) => set({ max: event.target.value })}
              className={`${inputClass} tabular-nums`}
            />
          )}
        </Field>
      </div>
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 flex w-full items-baseline justify-between gap-3 text-sm font-semibold text-white">
          <span>{t("Quick amounts")}</span>
          <span className="text-xs font-medium text-white/35">{t("Optional")}</span>
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {form.suggested.map((value, index) => (
            <input
              key={index}
              value={value}
              inputMode="decimal"
              autoComplete="off"
              aria-label={t("Quick amount {number}", { number: index + 1 })}
              aria-invalid={Boolean(errors.suggested) || undefined}
              onChange={(event) => set({ suggested: form.suggested.map((entry, slot) => (slot === index ? event.target.value : entry)) })}
              className={`${inputClass} px-3 text-center tabular-nums`}
            />
          ))}
        </div>
        {errors.suggested ? (
          <p className="text-xs font-medium text-red-400" role="alert">
            {errors.suggested}
          </p>
        ) : (
          <p className="text-xs font-medium text-white/45">
            {t("One-tap buttons in the checkout. Supporters can still type any amount in the range and add a name and a short public message.")}
          </p>
        )}
      </fieldset>
    </div>
  );
}
