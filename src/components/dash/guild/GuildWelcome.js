"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { GuildAvatar } from "@/components/dash/GuildCard";
import { BotLanguagePreview, CurrencyGrid, LanguageGrid } from "@/components/dash/guild/RegionPicker";
import { CURRENCIES } from "@/lib/currencies";
import { localeInfo } from "@/lib/locales";

const STEPS = [
  { id: "language", label: "Language" },
  { id: "currency", label: "Currency" },
  { id: "payments", label: "Payments" },
  { id: "done", label: "Ready" },
];

const PAYMENT_STATE = {
  ready: { tone: "text-emerald-300", title: "Payments are ready", text: "Stripe is connected for this server. Buyers can pay as soon as you add a product." },
  no_owner: { tone: "text-amber-300", title: "No payout account yet", text: "Link the account that should receive the money. The Discord server owner can claim the server in Settings." },
  no_stripe: { tone: "text-amber-300", title: "Stripe is not connected", text: "Connect Stripe so payments go straight to you. It takes a few minutes and you can add products meanwhile." },
  stripe_incomplete: { tone: "text-amber-300", title: "Stripe setup is unfinished", text: "Finish the Stripe onboarding so buyers can pay. Your products stay ready in the meantime." },
};

const primary =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#611aa8] to-[#b66dff] px-6 py-3 text-sm font-bold text-white outline-none transition-opacity duration-200 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-bold text-white/80 outline-none transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-50";

export default function GuildWelcome({ guild, initialLocale, initialCurrency, sellerState, isOwner }) {
  const [step, setStep] = useState(0);
  const [locale, setLocale] = useState(initialLocale);
  const [currency, setCurrency] = useState(initialCurrency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const headingRef = useRef(null);
  const current = STEPS[step];
  const payment = PAYMENT_STATE[sellerState] ?? PAYMENT_STATE.no_stripe;

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/guilds/${guild.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, currency }),
      });
      const data = await response.json();
      if (data.error) {
        setError(data.message || "Could not save. Try again.");
        setSaving(false);
        return false;
      }
    } catch {
      setError("Could not save. Check your connection and try again.");
      setSaving(false);
      return false;
    }
    setSaving(false);
    return true;
  };

  const next = async () => {
    if (current.id === "currency" && !(await save())) return;
    setStep((value) => Math.min(STEPS.length - 1, value + 1));
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="qp-dash-enter flex items-center gap-4">
        <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.3em] text-[#b66dff]">BOT ADDED</p>
          <h1 className="mt-1 break-words text-2xl font-black text-white sm:text-3xl">Set up {guild.name}</h1>
          <p className="mt-1 text-sm font-medium text-white/50">A few choices and your server is ready to sell. Everything can be changed later in Settings.</p>
        </div>
      </div>

      <ol className="flex items-center gap-1.5" aria-label="Setup steps">
        {STEPS.map((item, index) => (
          <li key={item.id} className="flex min-w-0 flex-1 flex-col gap-2" aria-current={index === step ? "step" : undefined}>
            <span className={`h-1 rounded-full transition-colors duration-300 ${index <= step ? "bg-[#b66dff]" : "bg-white/10"}`} aria-hidden="true" />
            <span className={`hidden truncate font-mono text-[10px] tracking-[0.2em] sm:block ${index === step ? "text-white" : index < step ? "text-white/50" : "text-white/25"}`}>
              {item.label.toUpperCase()}
            </span>
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">{`Step ${step + 1} of ${STEPS.length}: ${current.label}`}</p>

      <div key={current.id} className="qp-dash-enter grid gap-6 rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {current.id === "language" && (
            <>
              <h2 ref={headingRef} tabIndex={-1} className="text-lg font-black text-white outline-none">Which language do your members speak?</h2>
              <p className="mb-5 mt-1 text-sm font-medium text-white/50">The bot, the payment pages and the Stripe checkout use it. Slash command descriptions follow each member&apos;s Discord language.</p>
              <LanguageGrid value={locale} onChange={setLocale} />
            </>
          )}
          {current.id === "currency" && (
            <>
              <h2 ref={headingRef} tabIndex={-1} className="text-lg font-black text-white outline-none">Which currency do you sell in?</h2>
              <p className="mb-5 mt-1 text-sm font-medium text-white/50">New products start in this currency. You can still price a single product differently.</p>
              <CurrencyGrid value={currency} onChange={setCurrency} disabled={saving} />
            </>
          )}
          {current.id === "payments" && (
            <>
              <h2 ref={headingRef} tabIndex={-1} className={`text-lg font-black outline-none ${payment.tone}`}>{payment.title}</h2>
              <p className="mt-2 text-sm font-medium text-white/60">{payment.text}</p>
              {sellerState !== "ready" && (
                <Link href={`/dash/guilds/${guild.id}?tab=settings`} className={`${secondary} mt-6`}>
                  {isOwner || sellerState === "no_owner" ? "Open payment settings" : "See who receives payments"}
                </Link>
              )}
            </>
          )}
          {current.id === "done" && (
            <>
              <h2 ref={headingRef} tabIndex={-1} className="text-lg font-black text-white outline-none">You are set</h2>
              <dl className="mt-5 divide-y divide-white/5 rounded-xl border border-white/10">
                {[
                  ["Language", localeInfo(locale).label],
                  ["Currency", `${currency} · ${CURRENCIES.find((option) => option.code === currency)?.label ?? currency}`],
                  ["Payments", payment.title],
                ].map(([term, value]) => (
                  <div key={term} className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="font-mono text-[10px] tracking-[0.25em] text-white/35">{term.toUpperCase()}</dt>
                    <dd className="truncate text-sm font-bold text-white">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm font-medium text-white/50">Next, add a product. Members buy it with <span className="font-mono text-white/80">/buy</span> in your server.</p>
            </>
          )}
          {error && (
            <p role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
              {error}
            </p>
          )}
        </div>
        <div className="lg:self-start">
          <p className="mb-3 font-mono text-[10px] tracking-[0.3em] text-white/35">WHAT BUYERS SEE</p>
          <BotLanguagePreview locale={locale} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {step > 0 && current.id !== "done" ? (
          <button type="button" onClick={() => setStep((value) => value - 1)} disabled={saving} className={secondary}>
            Back
          </button>
        ) : (
          <Link href={`/dash/guilds/${guild.id}`} className="rounded-lg px-2 text-sm font-bold text-white/45 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50">
            {current.id === "done" ? "Go to the server" : "Skip for now"}
          </Link>
        )}
        {current.id === "done" ? (
          <Link href={`/dash/guilds/${guild.id}`} className={primary}>
            Add your first product
          </Link>
        ) : (
          <button type="button" onClick={next} disabled={saving} className={primary}>
            {saving ? "Saving" : "Continue"}
          </button>
        )}
      </div>
    </div>
  );
}
