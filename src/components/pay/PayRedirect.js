"use client";

import { useEffect, useRef, useState } from "react";

import { primaryLinkClass } from "@/components/pay/PayShell";

const DELAY_MS = 1400;
const REDUCED_DELAY_MS = 250;
const ANSWER_MS = 20_000;

const DEFAULT_LABELS = { redirecting: "Redirecting in a moment", opening: "Opening Stripe...", continue: "Continue to payment" };

/** The Stripe page of this checkout in `lang`, or null when the checkout is closed. */
async function stripePageIn(lang, payLinkId, signal) {
  const response = await fetch(`/api/pay/${encodeURIComponent(payLinkId)}/language`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lang }),
    signal,
  });
  if (response.status === 410) return null;
  const data = await response.json();
  if (!response.ok || typeof data?.url !== "string") throw new Error("no answer");
  return data.url;
}

/**
 * Takes the buyer on to Stripe. `lang` is a language they picked on quickpay's page: Stripe's page is then asked for in
 * that language first, and when that fails they still get the page the link already had.
 */
export default function PayRedirect({ url, payLinkId = null, lang = null, labels = DEFAULT_LABELS }) {
  const [leaving, setLeaving] = useState(false);
  // Someone who reaches for the language picker is not taken away from under it; the button below goes on.
  const [held, setHeld] = useState(false);
  const [target, setTarget] = useState(lang ? null : url);
  const waiting = useRef(false);

  useEffect(() => {
    if (!lang) return undefined;
    const stop = new AbortController();
    const timer = window.setTimeout(() => stop.abort(), ANSWER_MS);
    let gone = false;
    stripePageIn(lang, payLinkId, stop.signal)
      // The answer can be lost after the page changed; asking again gives the same page.
      .catch(() => (gone ? url : stripePageIn(lang, payLinkId, stop.signal).catch(() => url)))
      .then((page) => {
        if (gone) return;
        // Closed meanwhile: loaded again, this page says so.
        if (page === null) window.location.reload();
        else if (waiting.current) window.location.replace(page);
        else setTarget(page);
      });
    return () => {
      gone = true;
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [lang, payLinkId, url]);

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
    if (held || !target) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      setLeaving(true);
      window.location.replace(target);
    }, reduced ? REDUCED_DELAY_MS : DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [target, held]);

  // Pressed before Stripe's page is ready: it opens the moment it is.
  const goOn = (event) => {
    if (target) return;
    event.preventDefault();
    waiting.current = true;
    setHeld(false);
    setLeaving(true);
  };

  return (
    <div className="mt-8">
      <div className={held ? "invisible" : undefined}>
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div
            className="qp-pay-fill h-full w-full rounded-full bg-gradient-to-r from-[#611aa8] to-[#b66dff]"
            style={{ "--qp-pay-duration": `${target ? DELAY_MS : DELAY_MS * 2}ms` }}
          />
        </div>
        <p className="mt-3 text-xs font-medium text-white/40" role="status" aria-live="polite">
          {leaving ? labels.opening : labels.redirecting}
        </p>
      </div>

      <a href={target ?? url} onClick={goOn} rel="noreferrer" className={`${primaryLinkClass} mt-6`}>
        {labels.continue}
      </a>
    </div>
  );
}
