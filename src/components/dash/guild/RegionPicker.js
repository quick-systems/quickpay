"use client";

import { CURRENCIES } from "@/lib/currencies";
import { LOCALES } from "@/lib/locales";
import { tr } from "@/lib/bot-i18n";

const choice = (active) =>
  `flex w-full cursor-pointer items-center rounded-xl border text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50 ${
    active ? "border-[#b66dff]/60 bg-[#b66dff]/15 text-white" : "border-white/10 bg-white/5 text-white/65 hover:-translate-y-px hover:border-[#b66dff]/30 hover:text-white"
  }`;

export function LanguageGrid({ value, onChange, disabled = false, label = "Bot and checkout language" }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {LOCALES.map((option) => {
        const active = value === option.code;
        return (
          <button key={option.code} type="button" role="radio" aria-checked={active} disabled={disabled} onClick={() => onChange(option.code)} className={`${choice(active)} gap-3 px-3.5 py-3 disabled:cursor-not-allowed disabled:opacity-60`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 font-mono text-xs font-bold uppercase">{option.code}</span>
            <span className="min-w-0">
              <span className="block font-bold" lang={option.html}>{option.label}</span>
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

export function CurrencyGrid({ value, onChange, disabled = false, label = "Default currency" }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {CURRENCIES.map((option) => {
        const active = value === option.code;
        return (
          <button key={option.code} type="button" role="radio" aria-checked={active} disabled={disabled} onClick={() => onChange(option.code)} className={`${choice(active)} justify-between gap-2 px-3.5 py-3 disabled:cursor-not-allowed disabled:opacity-60`}>
            <span className="min-w-0">
              <span className="block font-mono text-sm font-bold">{option.code}</span>
              <span className="block truncate text-[11px] font-medium text-white/40">{option.label}</span>
            </span>
            <span className="font-mono text-xs text-white/40">{option.symbol}</span>
          </button>
        );
      })}
    </div>
  );
}

export function BotLanguagePreview({ locale, product = "VIP" }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#2b2d31]" aria-label="Discord message preview">
      <div className="flex gap-3 p-4">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#611aa8] text-sm font-black text-white" aria-hidden="true">
          Q
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">
            quickpay <span className="ml-1 rounded bg-[#5865f2] px-1 py-px align-middle text-[9px] font-bold text-white">APP</span>
          </p>
          <div className="mt-2 border-l-4 border-[#b66dff] pl-3">
            <p className="text-base font-bold text-white">{tr(locale, "Almost there")}</p>
            <p className="mt-1 text-sm text-white/80">{tr(locale, "Your payment link is ready. Finish it in your browser.")}</p>
            <span className="mt-2 inline-block rounded bg-[#4e5058] px-3 py-1 text-xs font-medium text-white">{tr(locale, "Pay now")}</span>
            <p className="mt-2 text-[11px] text-white/45">{tr(locale, "Thanks for your support. **{product}** is now yours.", { product }).replace(/\*\*/g, "")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
