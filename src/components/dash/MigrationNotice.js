"use client";

import { useDismissibleNotice } from "@/lib/browser-state";
import Link from "next/link";

import { buttonClass, surfaceClass, textLinkClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

const KEY = "qp-migration-notice-dismissed";

export default function MigrationNotice() {
  const t = useT();
  const [show, dismiss] = useDismissibleNotice(KEY, true);

  if (!show) return null;

  return (
    <section aria-labelledby="migration-title" className={`qp-dash-enter rounded-2xl border border-[#b66dff]/40 ${surfaceClass} p-5 sm:p-8`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="font-mono text-[10px] tracking-[0.25em] text-[#b66dff]">{t("WELCOME BACK")}</p>
          <h2 id="migration-title" className="mt-3 text-lg font-bold text-white">
            {t("Your products and checkout buttons need adding again")}
          </h2>
          <p className="mt-3 text-sm font-medium leading-relaxed text-white/55">
            {t("quickpay now runs on Stripe Connect. Payments are created on your own Stripe account and pay out to your bank directly, and quickpay no longer stores your Stripe keys at all.")}
          </p>
          <p className="mt-3 text-sm font-medium leading-relaxed text-white/55">
            {t("That change could not carry your old records over. Your server products and website checkout buttons lived in your Stripe account rather than here, so they have to be created once more. Your account, servers, websites and sales history are all intact.")}
          </p>

          <ul className="mt-5 space-y-2 text-sm font-medium text-white/70">
            <li className="flex gap-3">
              <span className="font-mono text-[#b66dff]">1.</span>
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
              <span className="font-mono text-[#b66dff]">2.</span>
              <span>{t("Add your products again on each server's page.")}</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-[#b66dff]">3.</span>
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
          </ul>

          <p className="mt-5 text-xs font-medium text-white/40">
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
