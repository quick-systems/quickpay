"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const KEY = "qp-migration-notice-dismissed";

/**
 * Tells a seller who used the old quickpay why their shop looks empty.
 *
 * The rewrite moved payments onto Stripe Connect. The old site stored each
 * seller's Stripe secret key and kept their products in their own Stripe
 * account; the new one holds an account id and keeps products here. There was
 * no way to carry the old records across without inventing prices, so a
 * returning seller signs in to a dashboard missing things they created, and
 * without this they would reasonably assume the data was lost.
 *
 * Dismissal is local to the browser. Persisting it would need a column, and a
 * notice someone has already read costing a schema change is a bad trade.
 */
export default function MigrationNotice() {
  // Rendered only after the check, so the notice never flashes for someone who
  // dismissed it on a previous visit.
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      setShow(window.localStorage.getItem(KEY) !== "1");
    } catch {
      // Private mode, or storage disabled. Showing it again is the safe failure.
      setShow(true);
    }
  }, []);

  if (!show) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      // Nothing to do; it reappears next visit, which is harmless.
    }
    setShow(false);
  }

  return (
    <div className="rounded-2xl border border-[#b66dff]/40 bg-[#120e19] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="font-mono text-[10px] tracking-[0.28em] text-[#b66dff]">
            WELCOME BACK
          </p>
          <h2 className="mt-3 text-lg font-bold text-white">
            Your products and checkout buttons need adding again
          </h2>
          <p className="mt-3 text-sm font-medium leading-relaxed text-white/55">
            quickpay now runs on Stripe Connect. Payments are created on your own
            Stripe account and pay out to your bank directly, and quickpay no longer
            stores your Stripe keys at all.
          </p>
          <p className="mt-3 text-sm font-medium leading-relaxed text-white/55">
            That change could not carry your old records over. Your server products
            and website checkout buttons lived in your Stripe account rather than
            here, so they have to be created once more. Your account, servers,
            websites and sales history are all intact.
          </p>

          <ul className="mt-5 space-y-2 text-sm font-medium text-white/70">
            <li className="flex gap-3">
              <span className="text-[#b66dff]">1.</span>
              <span>
                Connect Stripe on{" "}
                <Link href="/dash/payouts" className="font-bold text-[#b66dff] hover:text-white">
                  Payouts
                </Link>
                . This replaces pasting an API key, and takes a couple of minutes.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-[#b66dff]">2.</span>
              <span>Add your products again on each server&apos;s page.</span>
            </li>
            <li className="flex gap-3">
              <span className="text-[#b66dff]">3.</span>
              <span>
                Recreate your checkout buttons under{" "}
                <Link href="/dash/websites" className="font-bold text-[#b66dff] hover:text-white">
                  Websites
                </Link>
                , then paste the new snippet into your page.
              </span>
            </li>
          </ul>

          <p className="mt-5 text-xs font-medium text-white/35">
            Your old products still exist in your Stripe dashboard if you need to
            check a price before entering it.
          </p>
        </div>

        <button
          onClick={dismiss}
          className="shrink-0 rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-white/50 transition-colors duration-200 hover:border-white/25 hover:text-white"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
