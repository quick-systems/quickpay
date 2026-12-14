import Link from "next/link";

import { Badge } from "@/components/ui/controls";
import { Panel, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";
import { englishT, msg } from "@/lib/i18n";

const STATES = {
  ready: {
    tone: "success",
    badge: msg("Taking payments"),
    text: msg("Stripe accepts card payments for your account. Every button on this site can sell."),
  },
  incomplete: {
    tone: "warning",
    badge: msg("Setup unfinished"),
    text: msg("Stripe still needs a few details. Until then the buttons show as unavailable to buyers."),
  },
  disconnected: {
    tone: "warning",
    badge: msg("Not connected"),
    text: msg("Connect a Stripe account so buyers can pay. The buttons show as unavailable until you do."),
  },
};

export default function WebsitePayments({ state, feePercent, currencies, t = englishT }) {
  const meta = STATES[state] ?? STATES.disconnected;
  return (
    <Panel
      id="website-payments"
      label={t("PAYMENTS")}
      title={t("Stripe and currencies")}
      tone={state === "ready" ? "default" : "warning"}
      actions={
        <Badge tone={meta.tone} dot>
          {t(meta.badge)}
        </Badge>
      }
    >
      <p className="mt-3 max-w-2xl text-sm font-medium text-white/55">{t(meta.text)}</p>

      <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-2">
        <div className="bg-[#0d0d0f] px-4 py-3.5">
          <dt className="font-mono text-[10px] tracking-[0.25em] text-white/45">{t("FEE PER SALE")}</dt>
          <dd className="mt-1.5 text-sm font-bold text-white">{t("{percent} plus Stripe's processing fee", { percent: t.percent(feePercent) })}</dd>
        </div>
        <div className="bg-[#0d0d0f] px-4 py-3.5">
          <dt className="font-mono text-[10px] tracking-[0.25em] text-white/45">{t("CURRENCIES")}</dt>
          <dd className="mt-1.5 flex flex-wrap gap-1.5">
            {currencies.length === 0 ? (
              <span className="text-sm font-medium text-white/45">{t("Set per button. None yet.")}</span>
            ) : (
              currencies.map((line) => (
                <Badge key={line.currency}>
                  <span className="font-mono">{line.currency}</span>
                  <span className="text-white/35">{t.n(line.count, "{count} button", "{count} buttons")}</span>
                </Badge>
              ))
            )}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-xs font-medium text-white/40">
        {t("Each button charges in its own currency. New buttons start in the one you use most.")}
      </p>

      <div className="mt-6 flex flex-wrap gap-2 border-t border-white/5 pt-5">
        <Link href="/dash/payouts" className={state === "ready" ? linkButtonClass : primaryLinkClass}>
          {state === "ready" ? t("Payout settings") : state === "incomplete" ? t("Finish Stripe setup") : t("Connect Stripe")}
        </Link>
      </div>
    </Panel>
  );
}
