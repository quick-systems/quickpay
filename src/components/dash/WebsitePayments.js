import Link from "next/link";

import { Badge } from "@/components/ui/controls";
import { Panel, linkButtonClass } from "@/components/dash/ui";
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
      title={t("Stripe and currencies")}
      description={t(meta.text)}
      tone={state === "ready" ? "default" : "warning"}
      actions={
        <Badge tone={meta.tone} dot>
          {t(meta.badge)}
        </Badge>
      }
    >
      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-qp-text-2">{t("Fee per sale")}</dt>
          <dd className="mt-0.5 font-semibold text-qp-text">{t("{percent} plus Stripe's processing fee", { percent: t.percent(feePercent) })}</dd>
        </div>
        <div>
          <dt className="text-qp-text-2">{t("Currencies")}</dt>
          <dd className="mt-1 flex flex-wrap gap-1.5">
            {currencies.length === 0 ? (
              <span className="text-qp-text-2">{t("Set per button. None yet.")}</span>
            ) : (
              currencies.map((line) => (
                <Badge key={line.currency}>
                  {line.currency} <span className="text-qp-text-2">{t.n(line.count, "{count} button", "{count} buttons")}</span>
                </Badge>
              ))
            )}
          </dd>
        </div>
      </dl>

      <Link href="/dash/payouts" className={`mt-5 ${linkButtonClass}`}>
        {state === "ready" ? t("Payout settings") : state === "incomplete" ? t("Finish Stripe setup") : t("Connect Stripe")}
      </Link>
    </Panel>
  );
}
