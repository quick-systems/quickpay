"use client";

import LanguageField from "@/components/dash/LanguageField";
import TipPricing, { PricingSwitch, tipFormErrors, tipFormFrom, tipPayload } from "@/components/dash/TipPricing";
import { Field, inputClass } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { BUTTON_NAME_MAX, buttonName, buttonPrice } from "@/lib/button-input";

export function blankProduct(currency, name = "") {
  return { pricing: "fixed", name, price: "", currency, tip: tipFormFrom(null, currency), locale: null };
}

export function productErrors(t, product) {
  const errors = { name: t.api(buttonName(product.name).error) || null };
  if (product.pricing === "tip") Object.assign(errors, tipFormErrors(product.tip, product.currency, t));
  else errors.price = t.api(buttonPrice(product.price, product.currency).error) || null;
  return errors;
}

export function productBody(product) {
  const name = product.name.trim();
  const locale = product.locale ?? null;
  return product.pricing === "tip"
    ? { name, currency: product.currency, tip: tipPayload(product.tip), locale }
    : { name, price: product.price, currency: product.currency, tip: null, locale };
}

export default function ProductFields({ product, onChange, errors = {}, idPrefix, siteLocale }) {
  const t = useT();
  const set = (patch) => onChange({ ...product, ...patch });
  const setCurrency = (currency) =>
    set({ currency, ...(ZERO_DECIMAL.has(currency) !== ZERO_DECIMAL.has(product.currency) ? { tip: tipFormFrom(null, currency) } : {}) });
  const fixed = product.pricing === "fixed";

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-sm">
        <PricingSwitch value={product.pricing} onChange={(pricing) => set({ pricing })} />
      </div>
      <div className={`grid gap-3 ${fixed ? "grid-cols-[minmax(0,1fr)_7rem] sm:grid-cols-[minmax(0,1fr)_8rem_7rem]" : "grid-cols-[minmax(0,1fr)_7rem]"}`}>
        <Field className={fixed ? "col-span-2 sm:col-span-1" : ""} label={t("Item")} error={errors.name} counter={`${product.name.length}/${BUTTON_NAME_MAX}`}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={product.name}
              maxLength={BUTTON_NAME_MAX}
              autoComplete="off"
              placeholder={fixed ? t("What are you selling?") : t("Support the stream")}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(event) => set({ name: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        {fixed && (
          <Field label={t("Price")} error={errors.price}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={product.price}
                inputMode="decimal"
                autoComplete="off"
                placeholder={ZERO_DECIMAL.has(product.currency) ? "1000" : "9.99"}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => set({ price: event.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
        )}
        <Field label={t("Currency")}>
          {({ id }) => (
            <select id={id} value={product.currency} onChange={(event) => setCurrency(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {!fixed && <TipPricing idPrefix={idPrefix} form={product.tip} currency={product.currency} errors={errors} onChange={(tip) => set({ tip })} />}
      <LanguageField value={product.locale} onChange={(locale) => set({ locale })} siteLocale={siteLocale} />
    </div>
  );
}
