"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { GuildAvatar } from "@/components/dash/GuildCard";
import { SETUP_STEPS, setupSteps } from "@/components/dash/guild/AddBotIntro";
import { BotLanguagePreview, CurrencyGrid, LanguageGrid, currencyName } from "@/components/dash/guild/RegionPicker";
import { Badge, Button } from "@/components/ui/controls";
import { buttonClass, labelClass, panelClass } from "@/components/ui/styles";
import { CheckIcon, StepProgress, SuccessMark } from "@/components/dash/ui";
import { localeInfo } from "@/lib/locales";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const STEPS = SETUP_STEPS;

const PAYMENT_STATE = {
  ready: { tone: "success", badge: msg("Ready"), title: msg("Payments are ready"), text: msg("Stripe is connected for this server. Buyers can pay as soon as you add a product.") },
  no_owner: { tone: "warning", badge: msg("No payout account"), title: msg("Nobody receives payments yet"), text: msg("Link the account that should receive the money. The Discord server owner can claim the server in Settings.") },
  no_stripe: { tone: "warning", badge: msg("Stripe not connected"), title: msg("Stripe is not connected"), text: msg("Connect Stripe so payments go straight to you. It takes a few minutes and you can add products meanwhile.") },
  stripe_incomplete: { tone: "warning", badge: msg("Stripe unfinished"), title: msg("Stripe setup is unfinished"), text: msg("Finish the Stripe onboarding so buyers can pay. Your products stay ready in the meantime.") },
};

const ARROW = (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M3 8h10m0 0-4-4m4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function GuildWelcome({ guild, initialLocale, initialCurrency, sellerState, isOwner }) {
  const t = useT();
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState(1);
  const [locale, setLocale] = useState(initialLocale);
  const [currency, setCurrency] = useState(initialCurrency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const headingRef = useRef(null);
  const mounted = useRef(false);
  const current = STEPS[step];
  const payment = PAYMENT_STATE[sellerState] ?? PAYMENT_STATE.no_stripe;
  const ownStripe = isOwner && (sellerState === "no_stripe" || sellerState === "stripe_incomplete");

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const go = (index) => {
    setDirection(index >= step ? 1 : -1);
    setStep(index);
    setError(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/guilds/${encodeURIComponent(guild.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, currency }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(t.api(data.message, "Could not save. Try again."));
        setSaving(false);
        return false;
      }
    } catch {
      setError(t("Could not save. Check your connection and try again."));
      setSaving(false);
      return false;
    }
    setSaving(false);
    return true;
  };

  const next = async (event) => {
    event?.preventDefault();
    if (saving || current.id === "done") return;
    if (current.id === "currency" && !(await save())) return;
    go(Math.min(STEPS.length - 1, step + 1));
  };

  const heading = (text, tone = "text-white") => (
    <h2 ref={headingRef} tabIndex={-1} className={`text-xl font-black outline-none ${tone}`}>
      {text}
    </h2>
  );

  const summary = [
    ["language", t("Language"), localeInfo(locale).label],
    ["currency", t("Currency"), `${currency} · ${currencyName(t, currency)}`],
    ["payments", t("Payments"), t(payment.badge)],
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="qp-dash-enter flex items-center gap-4">
        <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
        <div className="min-w-0">
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("BOT ADDED")}</p>
          <h1 className="mt-2 break-words text-2xl font-black text-white sm:text-3xl">{t("Set up {name}", { name: guild.name })}</h1>
          <p className="mt-2 text-sm font-medium text-white/50">{t("A few choices and your server is ready to sell. Everything can be changed later in Settings.")}</p>
        </div>
      </div>

      <form onSubmit={next} noValidate className="flex flex-col gap-5">
        <StepProgress steps={setupSteps(t)} current={step} label={t("Server setup steps")} t={t} />

        <div key={current.id} className={`${panelClass} ${direction > 0 ? "qp-step-forward" : "qp-step-back"} grid grid-cols-1 gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_300px]`}>
          <div className="min-w-0">
            {current.id === "language" && (
              <>
                {heading(t("Which language do your members speak?"))}
                <p className="mb-6 mt-1.5 text-sm font-medium text-white/50">
                  {t("The bot, the payment pages and the Stripe checkout use it. Slash command descriptions follow each member's Discord language.")}
                </p>
                <LanguageGrid value={locale} onChange={setLocale} />
              </>
            )}
            {current.id === "currency" && (
              <>
                {heading(t("Which currency do you sell in?"))}
                <p className="mb-6 mt-1.5 text-sm font-medium text-white/50">{t("New products start in this currency. A single product can still use another one.")}</p>
                <CurrencyGrid value={currency} onChange={setCurrency} disabled={saving} />
              </>
            )}
            {current.id === "payments" && (
              <>
                <Badge tone={payment.tone} dot>
                  {t(payment.badge)}
                </Badge>
                <div className="mt-4">{heading(t(payment.title))}</div>
                <p className="mt-2 max-w-lg text-sm font-medium text-white/55">{t(payment.text)}</p>
                {sellerState !== "ready" && (
                  <div className="mt-6 flex flex-wrap gap-2">
                    {ownStripe ? (
                      <Link href="/dash/payouts" className={buttonClass("primary")}>
                        {sellerState === "stripe_incomplete" ? t("Finish Stripe setup") : t("Connect Stripe")}
                      </Link>
                    ) : (
                      <Link href={`/dash/guilds/${guild.id}?tab=settings`} className={buttonClass("secondary")}>
                        {isOwner || sellerState === "no_owner" ? t("Open payment settings") : t("See who receives payments")}
                      </Link>
                    )}
                  </div>
                )}
                <p className="mt-6 text-xs font-medium text-white/40">{t("You can finish this later. Products stay ready either way.")}</p>
              </>
            )}
            {current.id === "done" && (
              <>
                <SuccessMark />
                <div className="mt-5">{heading(t("Your server is set up"))}</div>
                <dl className="mt-6 divide-y divide-white/5 rounded-xl border border-white/10">
                  {summary.map(([key, term, value], index) => (
                    <div key={key} style={{ "--i": index + 1 }} className="qp-rise flex items-center justify-between gap-4 px-4 py-3">
                      <dt className="font-mono text-[10px] tracking-[0.25em] text-white/45">{term.toUpperCase()}</dt>
                      <dd className="flex min-w-0 items-center gap-2 text-sm font-bold text-white">
                        {key !== "payments" || sellerState === "ready" ? (
                          <CheckIcon className="h-3 w-3 shrink-0 text-emerald-300" />
                        ) : (
                          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                        )}
                        <span className="truncate">{value}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-sm font-medium text-white/50">
                  {t("Next, add a product. Members buy it with {command} in your server.", { command: <span className="font-mono text-white/80">/buy</span> })}
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="qp-dash-enter mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
                {error}
              </p>
            )}
          </div>
          <div className="lg:sticky lg:top-8 lg:self-start">
            <p className={`mb-3 ${labelClass}`}>{t("WHAT BUYERS SEE")}</p>
            <BotLanguagePreview locale={locale} />
          </div>
        </div>

        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d0d0f]/85 p-3 shadow-2xl shadow-black/50 backdrop-blur-md">
          {step > 1 && current.id !== "done" ? (
            <Button onClick={() => go(step - 1)} disabled={saving}>
              {t("Back")}
            </Button>
          ) : (
            <Link href={`/dash/guilds/${guild.id}`} className={buttonClass("ghost")}>
              {current.id === "done" ? t("Go to the server") : t("Skip for now")}
            </Link>
          )}
          {current.id === "done" ? (
            <Link href={`/dash/guilds/${guild.id}`} className={buttonClass("primary", "lg")}>
              {t("Add your first product")}
              {ARROW}
            </Link>
          ) : (
            <Button type="submit" variant="primary" size="lg" busy={saving}>
              {saving ? t("Saving") : t("Continue")}
              {!saving && ARROW}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
