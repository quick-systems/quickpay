"use client";

import { useEffect, useId, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useSequence } from "@/components/home/hooks";
import { BrowserChrome, CheckIcon, LockIcon, MockField, PopupShell, Spinner, StatusPill } from "@/components/home/ui";

const BASE = 24;
const CODE = "LAUNCH10";
const SITE = "pixelforge.dev";

// Earlier sales already on the seller's dashboard. The demo adds one new row per run and never stacks them.
const EARLIER = [
  { name: msg("Sprite pack"), amount: 9, time: "17:58" },
  { name: msg("Icon set"), amount: 15, time: "16:20" },
];

const FOCUSABLE = 'button:not([aria-disabled="true"]), [href], input, [tabindex]:not([tabindex="-1"])';

export default function WebsiteDemo() {
  const t = useT();
  const run = useSequence();
  const titleId = useId();
  // page, checkout, processing, paid, closing
  const [stage, setStage] = useState("page");
  const [codeOpen, setCodeOpen] = useState(false);
  const [applied, setApplied] = useState(false);
  // The one sale this run produced, shown on the seller's side. Replaced, never appended.
  const [sale, setSale] = useState(null);

  const buyRef = useRef(null);
  const payRef = useRef(null);
  const doneRef = useRef(null);
  const dialogRef = useRef(null);
  const previous = useRef(stage);

  const amount = applied ? BASE * 0.9 : BASE;
  const price = t.money(amount, "EUR");
  const open = stage !== "page";

  // Focus follows the checkout: into it when it opens, onto the result when it is paid, back to the buy button after.
  useEffect(() => {
    const before = previous.current;
    previous.current = stage;
    if (before === stage) return;
    if (stage === "checkout" && before === "page") payRef.current?.focus({ preventScroll: true });
    if (stage === "paid") doneRef.current?.focus({ preventScroll: true });
    if (stage === "page" && before !== "page") buyRef.current?.focus({ preventScroll: true });
  }, [stage]);

  const start = () => {
    run([]);
    setCodeOpen(false);
    setApplied(false);
    setSale(null);
    setStage("checkout");
  };

  const pay = () => {
    if (stage !== "checkout") return;
    setStage("processing");
    const paid = { amount, code: applied ? CODE : null, delivered: false };
    run([
      [1100, () => {
        setStage("paid");
        setSale(paid);
      }],
      [900, () => setSale({ ...paid, delivered: true })],
    ]);
  };

  const close = () => {
    if (stage === "page" || stage === "closing") return;
    const finished = stage === "paid";
    // A checkout closed before paying sells nothing; a paid one keeps its sale on the seller's side.
    if (!finished) run([]);
    setStage("closing");
    window.setTimeout(() => setStage("page"), 160);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const busy = stage === "processing";

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        {/* The buyer's side: a seller's own pricing page with the quickpay button on it. */}
        <BrowserChrome url={`${SITE}/pricing`} tone="light" className="shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95),0_50px_140px_-60px_rgba(139,61,255,0.55)] ring-1 ring-white/10">
          <div className="relative isolate h-[430px] overflow-hidden bg-[#f6f5f9] text-[#16121d] sm:h-[470px]">
            <div className="flex items-center justify-between border-b border-black/[0.06] bg-white px-5 py-3">
              <span className="text-sm font-bold tracking-tight">Pixelforge</span>
              <span className="hidden gap-4 text-[12px] text-black/45 sm:flex" aria-hidden="true">
                <span>{t("Features")}</span>
                <span>{t("nav::Pricing")}</span>
                <span>{t("Docs")}</span>
              </span>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-[1fr_1.1fr] sm:items-center sm:p-10 lg:px-12">
              <div className="hidden sm:block">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7c3aed]">{t("nav::Pricing")}</p>
                <p className="mt-2 text-2xl font-bold leading-tight tracking-tight lg:text-[2rem]">{t("Ship pixel-perfect sprites, faster.")}</p>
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
                  ref={buyRef}
                  type="button"
                  onClick={start}
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  className="mt-4 w-full rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#7c3aed] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
                >
                  {t("Buy {name} - {price}", { name: t("Pro license"), price: t.money(BASE, "EUR") })}
                </button>
              </div>
            </div>

            {open && (
              <div data-closing={stage === "closing"} className="lp-scrim absolute inset-0 z-10 flex items-end justify-center bg-[#0d0a12]/60 p-3 sm:items-center">
                <div
                  ref={dialogRef}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  onKeyDown={onKeyDown}
                  className="lp-dialog w-full max-w-[340px]"
                >
                  <PopupShell shop="Pixelforge" className="relative">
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
                    <div className="flex min-h-[18rem] flex-col">
                      {stage === "paid" || (stage === "closing" && sale) ? (
                        <div className="lp-pop-in flex flex-1 flex-col items-center justify-center px-5 py-6 text-center" aria-live="polite">
                          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2dd4a7]/15 text-[#5ef0c6]">
                            <CheckIcon className="h-6 w-6" />
                          </span>
                          <p id={titleId} className="mt-3 text-base font-semibold">
                            {t("Payment complete")}
                          </p>
                          <p className="mt-1 text-[12px] text-[#a59bb3]">{t("Stripe emailed the receipt")}</p>
                          <button
                            ref={doneRef}
                            type="button"
                            onClick={close}
                            className="mt-5 rounded-lg border border-[#2a2233] px-4 py-2 text-[12px] font-medium outline-none transition-colors hover:border-[#b66dff]/50 focus-visible:ring-2 focus-visible:ring-[#b66dff]"
                          >
                            {t("Back to the site")}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col gap-3 p-4">
                          <div className="flex items-baseline justify-between pr-6">
                            <p id={titleId} className="text-sm font-semibold">
                              {t("Pro license")}
                            </p>
                            <p className="text-right">
                              {applied && <span className="mr-2 text-[11px] text-[#a59bb3] line-through">{t.money(BASE, "EUR")}</span>}
                              <span className="text-lg font-semibold tabular-nums">{price}</span>
                            </p>
                          </div>
                          <div className="flex min-h-[2.25rem] items-center">
                            {!codeOpen && !applied && (
                              <button
                                type="button"
                                onClick={() => setCodeOpen(true)}
                                aria-disabled={busy}
                                className="rounded text-[12px] font-medium text-[#c99bff] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]"
                              >
                                {t("Have a code?")}
                              </button>
                            )}
                            {codeOpen && !applied && (
                              <div className="flex w-full gap-2">
                                <MockField className="flex-1 font-mono text-white">{CODE}</MockField>
                                <button
                                  type="button"
                                  onClick={() => setApplied(true)}
                                  className="rounded-lg bg-[#17121f] px-3 text-[12px] font-semibold outline-none ring-1 ring-[#2a2233] hover:ring-[#b66dff]/50 focus-visible:ring-2 focus-visible:ring-[#b66dff]"
                                >
                                  {t("Apply")}
                                </button>
                              </div>
                            )}
                            {applied && <p className="text-[12px] font-medium text-[#5ef0c6]">{t("{code} applied", { code: CODE })}</p>}
                          </div>
                          <div className="space-y-2">
                            <MockField>buyer@example.com</MockField>
                            <MockField>4242 4242 4242 4242</MockField>
                          </div>
                          <button
                            ref={payRef}
                            type="button"
                            onClick={pay}
                            aria-disabled={busy}
                            className="mt-auto flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#611aa8] text-sm font-semibold outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d0a12] aria-disabled:cursor-default aria-disabled:hover:bg-[#611aa8]"
                          >
                            {busy ? (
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
                    </div>
                  </PopupShell>
                </div>
              </div>
            )}
          </div>
        </BrowserChrome>

        <SellerSide sale={sale} t={t} />
      </div>
      <p className="mt-4 text-center text-[12px] text-white/40 lg:text-left">{t("Interactive demo. No payment is made.")}</p>
    </div>
  );
}

// The seller's side of the same sale: it lands on the quickpay dashboard, then delivery is confirmed.
function SellerSide({ sale, t }) {
  return (
    <aside aria-live="polite">
      <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#d9c2ff]">{t("What you see")}</p>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0b10] shadow-[0_30px_70px_-24px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <p className="text-[13px] font-semibold text-white">{t("Sales")}</p>
          <span className="text-[11px] text-white/40">{t("Today")}</span>
        </div>
        <ul>
          {sale ? (
            <li key={sale.amount + String(sale.code)} className="lp-slide-in flex items-center justify-between gap-3 border-b border-white/[0.05] bg-[#8b5cf6]/[0.09] px-4 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium text-white">{t("Pro license")}</span>
                <span className="block truncate text-[11px] text-white/40">
                  {SITE}
                  {sale.code ? ` · ${sale.code}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2.5">
                <span className="text-[13px] tabular-nums text-white/85">{t.money(sale.amount, "EUR")}</span>
                {sale.delivered ? <StatusPill tone="green">{t("Delivered")}</StatusPill> : <StatusPill tone="violet">{t("Paid")}</StatusPill>}
              </span>
            </li>
          ) : (
            <li className="border-b border-white/[0.05] px-4 py-3">
              <span className="block rounded-lg border border-dashed border-white/10 py-2 text-center text-[12px] text-white/35">{t("Waiting for a sale")}</span>
            </li>
          )}
          {EARLIER.map((row) => (
            <li key={row.name} className="flex items-center justify-between gap-3 border-b border-white/[0.04] px-4 py-3 last:border-0">
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium text-white/60">{t(row.name)}</span>
                <span className="block truncate text-[11px] text-white/30">{SITE}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2.5">
                <span className="text-[13px] tabular-nums text-white/45">{t.money(row.amount, "EUR")}</span>
                <span className="text-[11px] text-white/30">{row.time}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <ul className="mt-3 space-y-2 text-[13px]">
        {[t("Stripe emailed the receipt"), t("Order sent to {site}", { site: SITE })].map((line, index) => {
          const done = Boolean(sale?.delivered) || (index === 0 && Boolean(sale));
          return (
            <li key={line} className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors duration-500 ${done ? "border-emerald-400/20 bg-emerald-400/[0.06] text-white/85" : "border-white/[0.06] text-white/35"}`}>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${done ? "bg-emerald-400/15 text-emerald-300" : "bg-white/5 text-white/25"}`}>
                <CheckIcon className="h-3 w-3" />
              </span>
              {line}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
