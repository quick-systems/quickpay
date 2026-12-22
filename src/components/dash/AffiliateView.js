"use client";

import { useState } from "react";

import { Badge, Button } from "@/components/ui/controls";
import { Section } from "@/components/dash/ui";
import { labelClass, surfaceClass } from "@/components/ui/styles";
import { LinkList, Money, ReferralList } from "@/components/dash/AffiliatesPanel";
import { useT } from "@/components/i18n/I18nProvider";

const DAY = { day: "numeric", month: "short", year: "numeric" };

function Program({ program }) {
  const t = useT();
  const [links, setLinks] = useState(false);
  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-qp-panel border border-qp-accent/30 bg-qp-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className={labelClass}>{t("YOU PROMOTE")}</p>
          <h3 className="mt-2 truncate text-lg font-semibold text-white">{program.seller ?? t("A quickpay seller")}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-white/45">
            {t("Your code")} <span className="font-mono font-semibold text-qp-accent-text">{program.code}</span>
            <Badge tone="accent">{t("{percent}% commission", { percent: program.commissionPercent })}</Badge>
            {!program.active && <Badge tone="warning">{t("Paused by the seller")}</Badge>}
          </p>
        </div>
        <Button size="sm" variant={links ? "primary" : "secondary"} aria-expanded={links} onClick={() => setLinks(!links)}>
          {t("Your links")}
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-qp-control border border-qp-line bg-white/10 sm:grid-cols-5">
        {[
          [t("SALES"), program.sales],
          [t("PENDING"), <Money key="pending" lines={program.pending} />],
          [t("APPROVED, NOT PAID"), <Money key="owed" lines={program.owed} />],
          [t("PAID TO YOU"), <Money key="paid" lines={program.paid} />],
          [t("REVERSED"), <Money key="reversed" lines={program.reversed} />],
        ].map(([label, value]) => (
          <div key={label} className={`${surfaceClass} min-w-0 px-4 py-3`}>
            <dt className={labelClass}>{label}</dt>
            <dd className="mt-1.5 break-words text-lg font-semibold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>

      <p className="text-xs font-medium text-white/45">
        {t.n(program.holdDays, "Commission is pending for {count} day after a sale, then approved. Refunds, lost disputes and sales flagged as self-referrals reverse it.", "Commission is pending for {count} days after a sale, then approved. Refunds, lost disputes and sales flagged as self-referrals reverse it.")}
      </p>

      {links && <LinkList links={program.links} code={program.code} />}

      <ReferralList rows={program.referrals} showAffiliate={false} empty={t("Sales through your link or code show up here, with your commission.")} />

      {program.payouts.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={labelClass}>{t("PAYOUTS THE SELLER RECORDED")}</p>
          <ul className="flex flex-wrap gap-2">
            {program.payouts.map((payout) => (
              <li key={payout.id} className="rounded-qp-small border border-qp-line bg-white/5 px-3 py-1.5 text-xs font-medium text-white/70">
                {t.date(payout.createdAt, DAY)} · <span className="font-semibold tabular-nums text-white">{t.money(payout.amount, payout.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export default function AffiliateView({ programs }) {
  const t = useT();
  return (
    <Section
      id="programs"
      title={t("Programs you are part of")}
      description={t("Sellers who added you as an affiliate. The seller pays your commission directly; quickpay only keeps the ledger and shows what they recorded.")}
    >
      <div className="flex flex-col gap-4">
        {programs.map((program) => (
          <Program key={program.id} program={program} />
        ))}
      </div>
    </Section>
  );
}
