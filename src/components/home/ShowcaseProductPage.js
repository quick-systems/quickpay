"use client";

import { useEffect, useId, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { useSequence } from "@/components/home/hooks";
import { BrowserChrome, CheckIcon, FakeQr, LockIcon, MockField, PopupShell, Spinner, StatusPill } from "@/components/home/ui";

const PRICE = 49;
const CURRENCY = "PLN";
const ADDRESS = "quickpay.kotelek.dev/p/sticker-pack";

const FOCUSABLE = 'button:not([aria-disabled="true"]), [href], input, [tabindex]:not([tabindex="-1"])';

// A product page as quickpay hosts it: no website of the seller's own, one public address, the same checkout popup
// as on a website, and a thank you on the page once Stripe confirms. Nothing here calls a payment API.
export default function ProductPageDemo() {
  const t = useT();
  const run = useSequence();
  const titleId = useId();
  // page, checkout, processing, paid. A paid page keeps its thank you until the next run.
  const [stage, setStage] = useState("page");
  // The one sale this run produced, shown on the seller's side. Replaced, never appended.
  const [sale, setSale] = useState(null);

  const buyRef = useRef(null);
  const payRef = useRef(null);
  const dialogRef = useRef(null);
  const previous = useRef(stage);

  const price = t.money(PRICE, CURRENCY);
  const open = stage === "checkout" || stage === "processing";
  const paid = stage === "paid";

  // Focus follows the checkout: into it when it opens, back to the page when it closes or is paid.
  useEffect(() => {
    const before = previous.current;
    previous.current = stage;
    if (before === stage) return;
    if (stage === "checkout" && before === "page") payRef.current?.focus({ preventScroll: true });
    if ((stage === "page" || stage === "paid") && (before === "checkout" || before === "processing")) buyRef.current?.focus({ preventScroll: true });
  }, [stage]);

  const start = () => {
    run([]);
    setSale(null);
    setStage("checkout");
  };

  const pay = () => {
    if (stage !== "checkout") return;
    setStage("processing");
    run([
      [1100, () => {
        setStage("paid");
        setSale({ webhook: false });
      }],
      [900, () => setSale({ webhook: true })],
    ]);
  };

  const close = () => {
    if (stage !== "checkout") return;
    setStage("page");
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
        {/* The buyer's side: the page quickpay hosts for one product, opened from a shared link or a QR code. */}
        <BrowserChrome url={ADDRESS} className="shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95),0_50px_140px_-60px_rgba(139,61,255,0.55)] ring-1 ring-white/10">
          <div className="relative isolate h-[430px] overflow-hidden bg-[#0d0a12] text-white sm:h-[470px]">
            <div className="flex items-center gap-2.5 border-b border-white/[0.06] px-5 py-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-[12px] font-bold">K</span>
              <span className="text-sm font-semibold">Kasia Draws</span>
            </div>
            <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] items-center gap-4 p-4 sm:gap-8 sm:p-10 lg:px-12">
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-[#2a2233]" aria-hidden="true">
                <div className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 20% 10%, rgb(182 109 255 / 0.55), transparent 60%), radial-gradient(90% 80% at 90% 90%, rgb(232 121 249 / 0.35), transparent 60%), #17121f" }} />
                <span className="relative text-5xl font-bold sm:text-7xl">S</span>
              </div>
              <div className="min-w-0">
                {/* The line is reserved, so the page does not move when the thank you appears. */}
                <div className="mb-2 min-h-[2.75rem] sm:min-h-[2rem]" aria-live="polite">
                  {paid && (
                    <p className="lp-pop-in flex items-center gap-1.5 rounded-lg border border-[#2dd4a7]/40 bg-[#2dd4a7]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#5ef0c6]">
                      <CheckIcon className="h-3.5 w-3.5 shrink-0" /> {t("Thank you for your purchase")}
                    </p>
                  )}
                </div>
                <p className="text-lg font-bold leading-tight sm:text-2xl">{t("Sticker pack")}</p>
                <p className="mt-1 text-base font-semibold tabular-nums sm:text-xl">{price}</p>
                <p className="mt-2 hidden text-[12px] leading-relaxed text-[#a59bb3] sm:block">{t("Twelve hand-drawn stickers for your chats and streams.")}</p>
                <button
                  ref={buyRef}
                  type="button"
                  onClick={start}
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  className="mt-4 w-full rounded-xl bg-[#611aa8] px-3 py-2.5 text-[13px] font-semibold text-white outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d0a12]"
                >
                  {paid ? t("Buy again") : t("Buy now")}
                </button>
                <p className="mt-2 flex items-center gap-1 text-[10px] text-[#a59bb3]">
                  <LockIcon className="h-3 w-3 shrink-0" /> {t("Secure checkout by Stripe")}
                </p>
              </div>
            </div>

            {open && (
              <div className="lp-scrim absolute inset-0 z-10 flex items-end justify-center bg-black/60 p-3 sm:items-center">
                <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown} className="lp-dialog w-full max-w-[340px]">
                  <PopupShell shop="Kasia Draws" className="relative">
                    <button
                      type="button"
                      onClick={close}
                      aria-disabled={busy}
                      aria-label={t("Close checkout")}
                      className="absolute right-3 top-3 rounded-md p-1 text-[#a59bb3] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff] aria-disabled:cursor-default"
                    >
                      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden="true">
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                    <div className="flex flex-col gap-3 p-4">
                      <div className="flex items-baseline justify-between pr-6">
                        <p id={titleId} className="text-sm font-semibold">
                          {t("Sticker pack")}
                        </p>
                        <p className="text-lg font-semibold tabular-nums">{price}</p>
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
                        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#611aa8] text-sm font-semibold outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] aria-disabled:cursor-default aria-disabled:hover:bg-[#611aa8]"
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

// The seller's side: the link and QR code to share, then the sale, the receipt and the webhook for their own delivery.
function SellerSide({ sale, t }) {
  const steps = [
    { label: t("Stripe emailed the receipt"), done: Boolean(sale) },
    { label: t("Payment webhook sent"), done: Boolean(sale?.webhook) },
  ];
  return (
    <aside aria-live="polite">
      <p className="mb-2.5 text-[13px] font-semibold text-[#d9c2ff]">{t("What you see")}</p>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0b10] shadow-[0_30px_70px_-24px_rgba(0,0,0,0.9)]">
        <div className="flex items-center gap-4 p-4">
          <FakeQr seed={3} className="w-20 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/40">{t("Link")}</p>
            <p className="mt-0.5 font-mono text-[11.5px] leading-snug text-white/80 [overflow-wrap:anywhere]">{ADDRESS}</p>
            <p className="mt-1.5 text-[11px] text-white/40">{t("QR code as a PNG")}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3">
          {sale ? (
            <>
              <span className="lp-slide-in min-w-0">
                <span className="block truncate text-[13px] font-medium text-white">{t("Sticker pack")}</span>
                <span className="block truncate text-[11px] text-white/40">/p/sticker-pack</span>
              </span>
              <span className="lp-slide-in flex shrink-0 items-center gap-2.5">
                <span className="text-[13px] tabular-nums text-white/85">{t.money(PRICE, CURRENCY)}</span>
                <StatusPill tone="green">{t("Paid")}</StatusPill>
              </span>
            </>
          ) : (
            <span className="block w-full rounded-lg border border-dashed border-white/10 py-2 text-center text-[12px] text-white/35">{t("Waiting for a sale")}</span>
          )}
        </div>
      </div>

      <ul className="mt-3 space-y-2 text-[13px]">
        {steps.map((step) => (
          <li key={step.label} className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors duration-500 ${step.done ? "border-emerald-400/20 bg-emerald-400/[0.06] text-white/85" : "border-white/[0.06] text-white/35"}`}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${step.done ? "bg-emerald-400/15 text-emerald-300" : "bg-white/5 text-white/25"}`}>
              <CheckIcon className="h-3 w-3" />
            </span>
            {step.label}
          </li>
        ))}
      </ul>
    </aside>
  );
}
