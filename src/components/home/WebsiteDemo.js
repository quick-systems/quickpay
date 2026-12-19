"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { useSequence } from "@/components/home/hooks";
import { BrowserChrome, CheckIcon, LockIcon, MockField, PopupShell, Spinner } from "@/components/home/ui";

const BASE = 24;
const CODE = "LAUNCH10";

export default function WebsiteDemo() {
  const t = useT();
  const run = useSequence();
  const [stage, setStage] = useState("page");
  const [codeOpen, setCodeOpen] = useState(false);
  const [applied, setApplied] = useState(false);
  const [events, setEvents] = useState([]);

  const amount = applied ? BASE * 0.9 : BASE;
  const price = t.money(amount, "EUR");

  const open = () => {
    run([]);
    setStage("popup");
    setCodeOpen(false);
    setApplied(false);
  };
  const pay = () => {
    setStage("processing");
    run([
      [1200, () => setStage("paid")],
      [700, () => setEvents((list) => [{ id: Date.now(), amount, code: applied ? CODE : null }, ...list].slice(0, 3))],
    ]);
  };
  const close = () => {
    run([]);
    setStage("page");
  };

  return (
    <div className="relative">
      <div className="lp-frame overflow-hidden p-1.5">
        <BrowserChrome url="pixelforge.dev/pricing" tone="light" className="!rounded-[0.7rem] border-0">
          <div className="relative h-[440px] overflow-hidden bg-[#f6f5f9] text-[#16121d] sm:h-[500px]">
            <div className="flex items-center justify-between border-b border-black/[0.06] bg-white px-5 py-3">
              <span className="text-sm font-bold tracking-tight">Pixelforge</span>
              <span className="hidden gap-4 text-[12px] text-black/45 sm:flex" aria-hidden="true">
                <span>{t("Features")}</span>
                <span>{t("nav::Pricing")}</span>
                <span>{t("Docs")}</span>
              </span>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-[1fr_1.1fr] sm:p-10 lg:grid-cols-[1.2fr_0.8fr] lg:px-16">
              <div className="hidden flex-col justify-center sm:flex">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7c3aed]">{t("nav::Pricing")}</p>
                <p className="mt-2 text-2xl font-bold leading-tight tracking-tight lg:text-4xl">{t("Ship pixel-perfect sprites, faster.")}</p>
                <p className="mt-2 text-[13px] text-black/50">{t("One payment, lifetime updates.")}</p>
              </div>
              <div className="rounded-2xl border border-black/[0.07] bg-white p-5 shadow-[0_12px_40px_-20px_rgba(20,10,40,0.35)]">
                <p className="text-sm font-semibold">{t("Pro license")}</p>
                <p className="mt-1 text-3xl font-bold tracking-tight">{t.money(BASE, "EUR")}</p>
                <ul className="mt-3 space-y-1.5 text-[12px] text-black/55">
                  {[t("Commercial use"), t("Lifetime updates"), t("Priority email support")].map((line) => (
                    <li key={line} className="flex items-center gap-2">
                      <CheckIcon className="h-3.5 w-3.5 text-[#7c3aed]" /> {line}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={open}
                  className="mt-4 w-full rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] focus-visible:ring-offset-2"
                >
                  {t("Buy {name} - {price}", { name: t("Pro license"), price: t.money(BASE, "EUR") })}
                </button>
                <p className="mt-2 text-center font-mono text-[10px] text-black/35">&lt;quickpay-checkout-button&gt;</p>
              </div>
            </div>

            {stage !== "page" && (
              <div className="absolute inset-0 flex items-end justify-center bg-[#0d0a12]/55 p-3 backdrop-blur-[3px] sm:items-center">
                <PopupShell shop="Pixelforge" className="lp-pop-in relative w-full max-w-[340px]">
                  <button
                    type="button"
                    onClick={close}
                    aria-label={t("Close checkout")}
                    className="absolute right-3 top-3 rounded-md p-1 text-[#a59bb3] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]"
                  >
                    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                  {stage === "paid" ? (
                    <div className="flex flex-col items-center px-5 py-8 text-center">
                      <span className="qp-pop flex h-12 w-12 items-center justify-center rounded-full bg-[#2dd4a7]/15 text-[#5ef0c6]">
                        <CheckIcon className="h-6 w-6" />
                      </span>
                      <p className="mt-3 text-base font-semibold">{t("Payment complete")}</p>
                      <p className="mt-1 text-[12px] text-[#a59bb3]">{t("Stripe emailed the receipt")}</p>
                      <button type="button" onClick={close} className="mt-5 rounded-lg border border-[#2a2233] px-4 py-2 text-[12px] font-medium outline-none hover:border-[#b66dff]/50 focus-visible:ring-2 focus-visible:ring-[#b66dff]">
                        {t("Back to the site")}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 p-4">
                      <div className="flex items-baseline justify-between">
                        <p className="text-sm font-semibold">{t("Pro license")}</p>
                        <p className="text-right">
                          {applied && <span className="mr-2 text-[11px] text-[#a59bb3] line-through">{t.money(BASE, "EUR")}</span>}
                          <span className="text-lg font-semibold tabular-nums">{price}</span>
                        </p>
                      </div>
                      {!codeOpen && !applied && (
                        <button type="button" onClick={() => setCodeOpen(true)} className="rounded text-[12px] font-medium text-[#c99bff] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]">
                          {t("Have a code?")}
                        </button>
                      )}
                      {codeOpen && !applied && (
                        <div className="flex gap-2">
                          <MockField className="flex-1 font-mono text-white">{CODE}</MockField>
                          <button type="button" onClick={() => setApplied(true)} className="rounded-lg bg-[#17121f] px-3 text-[12px] font-semibold outline-none ring-1 ring-[#2a2233] hover:ring-[#b66dff]/50 focus-visible:ring-2 focus-visible:ring-[#b66dff]">
                            {t("Apply")}
                          </button>
                        </div>
                      )}
                      {applied && <p className="text-[12px] font-medium text-[#5ef0c6]">{t("{code} applied", { code: CODE })}</p>}
                      <div className="space-y-2">
                        <MockField>buyer@example.com</MockField>
                        <MockField>4242 4242 4242 4242</MockField>
                      </div>
                      <button
                        type="button"
                        onClick={pay}
                        disabled={stage === "processing"}
                        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#611aa8] text-sm font-semibold outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] disabled:cursor-default"
                      >
                        {stage === "processing" ? (
                          <>
                            <Spinner /> {t("Processing")}
                          </>
                        ) : (
                          t("Pay {amount}", { amount: price })
                        )}
                      </button>
                      <p className="flex items-center justify-center gap-1.5 text-[10px] text-[#a59bb3]">
                        <LockIcon className="h-3 w-3" /> {t("Payments by Stripe")}
                      </p>
                    </div>
                  )}
                </PopupShell>
              </div>
            )}
          </div>
        </BrowserChrome>
      </div>

      <div className="relative z-10 mt-4 rounded-xl border border-white/[0.1] bg-[#09090c]/95 font-mono text-[11.5px] shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)] backdrop-blur lg:absolute lg:-bottom-10 lg:-right-8 lg:mt-0 lg:w-[420px]" aria-live="polite">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2 text-white/40">
          <span>{t("Your backend")} · POST /api/quickpay</span>
          <span className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${events.length ? "bg-emerald-400" : "bg-white/25"}`} />
            {t("listening")}
          </span>
        </div>
        <div className="min-h-[76px] space-y-1 px-4 py-2.5">
          {events.length === 0 ? (
            <p className="text-white/30">{t("Buy the Pro license above to send a signed event.")}</p>
          ) : (
            events.map((event) => (
              <p key={event.id} className="lp-pop-in flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="text-emerald-300">200</span>
                <span className="text-[#c99bff]">payment.completed</span>
                <span className="text-white/60">{t.money(event.amount, "EUR")}</span>
                {event.code && <span className="text-white/40">discount_code: {event.code}</span>}
                <span className="text-white/30">sha256=9f2c…</span>
              </p>
            ))
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-[11px] text-white/35 lg:text-left">{t("Interactive demo. No payment is made.")}</p>
    </div>
  );
}
