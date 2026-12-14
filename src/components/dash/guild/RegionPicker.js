"use client";

import { CURRENCIES } from "@/lib/currencies";
import { LOCALES } from "@/lib/locales";
import { tr } from "@/lib/bot-i18n";
import { choiceClass } from "@/components/ui/styles";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const CURRENCY_NAMES = {
  PLN: msg("Polish zloty"),
  EUR: msg("Euro"),
  USD: msg("US dollar"),
  GBP: msg("British pound"),
  CAD: msg("Canadian dollar"),
  AUD: msg("Australian dollar"),
  CHF: msg("Swiss franc"),
  SEK: msg("Swedish krona"),
  NOK: msg("Norwegian krone"),
  DKK: msg("Danish krone"),
  CZK: msg("Czech koruna"),
  BRL: msg("Brazilian real"),
  JPY: msg("Japanese yen"),
};

export function currencyName(t, code) {
  if (CURRENCY_NAMES[code]) return t(CURRENCY_NAMES[code]);
  return CURRENCIES.find((option) => option.code === code)?.label ?? code;
}

export function LanguageGrid({ value, onChange, disabled = false, label }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label ?? t("Bot and checkout language")} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {LOCALES.map((option) => {
        const active = value === option.code;
        return (
          <button key={option.code} type="button" role="radio" aria-checked={active} disabled={disabled} onClick={() => onChange(option.code)} className={`${choiceClass(active)} gap-3 px-3.5 py-2.5`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-qp-small border border-qp-line bg-white/5 font-mono text-[11px] font-semibold uppercase">{option.code}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold" lang={option.html}>{option.label}</span>
              <span className="block truncate text-[11px] font-medium text-white/40" lang={option.html}>
                {tr(option.code, "Pay now")} · {tr(option.code, "Your purchases")}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CurrencyGrid({ value, onChange, disabled = false, label }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label ?? t("Default currency")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {CURRENCIES.map((option) => {
        const active = value === option.code;
        return (
          <button key={option.code} type="button" role="radio" aria-checked={active} disabled={disabled} onClick={() => onChange(option.code)} className={`${choiceClass(active)} justify-between gap-2 px-3.5 py-2.5`}>
            <span className="min-w-0">
              <span className="block font-mono text-sm font-semibold">{option.code}</span>
              <span className="block truncate text-[11px] font-medium text-white/40">{currencyName(t, option.code)}</span>
            </span>
            <span className="font-mono text-xs text-white/40">{option.symbol}</span>
          </button>
        );
      })}
    </div>
  );
}

export function BotLanguagePreview({ locale, product = "VIP" }) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-qp-control border border-qp-line bg-[#2b2d31]" aria-label={t("Discord message preview")}>
      <div className="flex gap-3 p-4">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-qp-accent-strong text-sm font-semibold text-white" aria-hidden="true">
          Q
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">
            quickpay <span className="ml-1 rounded bg-[#5865f2] px-1 py-px align-middle text-[9px] font-semibold text-white">APP</span>
          </p>
          <div className="mt-2 border-l-4 border-qp-accent pl-3">
            <p className="text-base font-semibold text-white">{tr(locale, "Almost there")}</p>
            <p className="mt-1 text-sm text-white/80">{tr(locale, "Your payment link is ready. Finish it in your browser.")}</p>
            <span className="mt-2 inline-block rounded bg-[#4e5058] px-3 py-1 text-xs font-medium text-white">{tr(locale, "Pay now")}</span>
            <p className="mt-2 text-[11px] text-white/45">{tr(locale, "Thanks for your support. **{product}** is now yours.", { product }).replace(/\*\*/g, "")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
