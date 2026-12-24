"use client";

import { useDismissibleNotice } from "@/lib/browser-state";
import Link from "next/link";

import { buttonClass, surfaceClass, textLinkClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function MigrationNotice() {
  const t = useT();
  const [show, dismiss] = useDismissibleNotice("migration", true);

  if (!show) return null;

  return (
    <section aria-labelledby="migration-title" className={`qp-dash-enter rounded-qp-panel border border-qp-accent/40 ${surfaceClass} p-4 sm:p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 id="migration-title" className="text-base font-semibold text-qp-text">
            {t("Your products and checkout buttons need adding again")}
          </h2>
          <p className="mt-2 text-sm text-qp-text-2">
            {t("quickpay now runs on Stripe Connect: payments go to your own Stripe account and quickpay no longer stores your Stripe keys.")}
          </p>
          <p className="mt-2 text-sm text-qp-text-2">
            {t("Your account, servers, websites and sales history are all here. Only server products and checkout buttons have to be created once more.")}
          </p>

          <ol className="mt-4 space-y-2 text-sm text-qp-text-2">
            <li className="flex gap-3">
              <span className="font-semibold tabular-nums text-qp-accent-text">1.</span>
              <span>
                {t("Connect Stripe on {payouts}. This replaces pasting an API key, and takes a couple of minutes.", {
                  payouts: (
                    <Link href="/dash/payouts" className={textLinkClass}>
                      {t("Payouts")}
                    </Link>
                  ),
                })}
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-semibold tabular-nums text-qp-accent-text">2.</span>
              <span>{t("Add your products again on each server's page.")}</span>
            </li>
            <li className="flex gap-3">
              <span className="font-semibold tabular-nums text-qp-accent-text">3.</span>
              <span>
                {t("Recreate your checkout buttons under {websites}, then paste the new snippet into your page.", {
                  websites: (
                    <Link href="/dash/websites" className={textLinkClass}>
                      {t("Websites")}
                    </Link>
                  ),
                })}
              </span>
            </li>
          </ol>

          <p className="mt-4 text-qp-hint text-qp-text-3">
            {t("Your old products still exist in your Stripe dashboard if you need to check a price before entering it.")}
          </p>
        </div>

        <button type="button" onClick={dismiss} className={`shrink-0 ${buttonClass("secondary")}`}>
          {t("Got it")}
        </button>
      </div>
    </section>
  );
}
