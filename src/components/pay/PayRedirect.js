"use client";

import { useEffect, useState } from "react";

import { primaryLinkClass } from "@/components/pay/PayShell";

const DELAY_MS = 1400;
const REDUCED_DELAY_MS = 250;

const DEFAULT_LABELS = { redirecting: "Redirecting in a moment", opening: "Opening Stripe...", continue: "Continue to payment" };

export default function PayRedirect({ url, labels = DEFAULT_LABELS }) {
  const [leaving, setLeaving] = useState(false);
  // Someone who reaches for the language picker is not taken away from under it; the button below goes on.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const hold = (event) => {
      if (event.target instanceof Element && event.target.closest("[data-buyer-language]")) setHeld(true);
    };
    document.addEventListener("pointerdown", hold);
    document.addEventListener("focusin", hold);
    return () => {
      document.removeEventListener("pointerdown", hold);
      document.removeEventListener("focusin", hold);
    };
  }, []);

  useEffect(() => {
    if (held) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      setLeaving(true);
      window.location.replace(url);
    }, reduced ? REDUCED_DELAY_MS : DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [url, held]);

  return (
    <div className="mt-8">
      <div className={held ? "invisible" : undefined}>
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div
            className="qp-pay-fill h-full w-full rounded-full bg-gradient-to-r from-[#611aa8] to-[#b66dff]"
            style={{ "--qp-pay-duration": `${DELAY_MS}ms` }}
          />
        </div>
        <p className="mt-3 text-xs font-medium text-white/40" role="status" aria-live="polite">
          {leaving ? labels.opening : labels.redirecting}
        </p>
      </div>

      <a href={url} rel="noreferrer" className={`${primaryLinkClass} mt-6`}>
        {labels.continue}
      </a>
    </div>
  );
}
