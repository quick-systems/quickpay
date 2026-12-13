"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { buttonClass, textLinkClass } from "@/components/ui/styles";
import { CheckIcon, Panel } from "@/components/dash/ui";

const EXTERNAL = (
  <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M6 3h7v7M13 3 6.5 9.5M11 9.5V13H3V5h3.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function PaymentMethods() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/stripe/payment-methods", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body || body.error) throw new Error("methods");
        return body;
      })
      .then((body) => live && setData(body))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (data && !data.connected) return null;

  const methods = data?.methods ?? [];
  const waiting = data?.waiting ?? [];

  return (
    <Panel
      id="payment-methods"
      label="PAYMENT METHODS"
      title="How buyers can pay"
      description="Set in your own Stripe account and used by every checkout, in Discord and on your websites. Each buyer sees the ones that fit the price's currency and their country."
      className="qp-dash-enter"
    >
      {failed ? (
        <p className="mt-5 text-sm font-medium text-white/55" role="status">
          Stripe did not answer just now. Your payment methods are not affected; reload the page to try again.
        </p>
      ) : !data ? (
        <div className="mt-5 flex flex-wrap gap-2" aria-hidden="true">
          {["w-20", "w-24", "w-28", "w-16"].map((width) => (
            <Skeleton key={width} className={`h-7 rounded-full ${width}`} />
          ))}
        </div>
      ) : (
        <>
          {methods.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Payment methods that are on">
              {methods.map((method) => (
                <li
                  key={method.type}
                  className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-bold text-white/80"
                >
                  <CheckIcon className="h-3 w-3 text-emerald-300" />
                  {method.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-sm font-medium text-white/55">
              {data.chargesEnabled ? "Stripe lists no payment methods for this account yet." : "Payment methods turn on once Stripe accepts payments for your account."}
            </p>
          )}

          {waiting.length > 0 && (
            <p className="mt-3 text-xs font-medium text-amber-200/80">
              Turned on, waiting for Stripe: {waiting.map((method) => method.name).join(", ")}. Stripe may need more details first.
            </p>
          )}

          <p className="mt-5 max-w-2xl text-xs font-medium leading-5 text-white/45">
            Apple Pay and Google Pay come with cards. Local methods help where buyers expect them, for example BLIK and Przelewy24 for
            prices in PLN, iDEAL in the Netherlands and Bancontact in Belgium, both in EUR. PayPal is not available for quickpay checkouts.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            {data.manageUrl && (
              <a href={data.manageUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
                Turn on more in Stripe
                {EXTERNAL}
              </a>
            )}
            <Link href="/docs#seller-payment-methods" className={`text-xs ${textLinkClass}`}>
              Which ones to turn on
            </Link>
          </div>
        </>
      )}
    </Panel>
  );
}
