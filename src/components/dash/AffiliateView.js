"use client";

import { useState } from "react";

import { Badge, Button } from "@/components/ui/controls";
import { Section } from "@/components/dash/ui";
import { labelClass, surfaceClass } from "@/components/ui/styles";
import { formatMoney } from "@/lib/currencies";
import { LinkList, Money, ReferralList } from "@/components/dash/AffiliatesPanel";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Program({ program }) {
  const [links, setLinks] = useState(false);
  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-2xl border border-[#b66dff]/30 bg-[#0d0d0f] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className={labelClass}>YOU PROMOTE</p>
          <h3 className="mt-2 truncate text-lg font-bold text-white">{program.seller}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-white/45">
            Your code <span className="font-mono font-bold text-[#c99bff]">{program.code}</span>
            <Badge tone="accent">{program.commissionPercent}% commission</Badge>
            {!program.active && <Badge tone="warning">Paused by the seller</Badge>}
          </p>
        </div>
        <Button size="sm" variant={links ? "primary" : "secondary"} aria-expanded={links} onClick={() => setLinks(!links)}>
          Your links
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-4">
        {[
          ["SALES", program.sales],
          ["EARNED", <Money key="earned" lines={program.earned} />],
          ["PAID TO YOU", <Money key="paid" lines={program.paid} />],
          ["STILL OWED", <Money key="owed" lines={program.owed} />],
        ].map(([label, value]) => (
          <div key={label} className={`${surfaceClass} min-w-0 px-4 py-3`}>
            <dt className={labelClass}>{label}</dt>
            <dd className="mt-1.5 break-words text-lg font-black tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>

      {links && <LinkList links={program.links} code={program.code} />}

      <ReferralList rows={program.referrals} showAffiliate={false} empty="Sales through your link or code show up here, with your commission." />

      {program.payouts.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={labelClass}>PAYOUTS THE SELLER RECORDED</p>
          <ul className="flex flex-wrap gap-2">
            {program.payouts.map((payout) => (
              <li key={payout.id} className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/70">
                {dayFormat.format(new Date(payout.createdAt))} · <span className="font-bold tabular-nums text-white">{formatMoney(payout.amount, payout.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export default function AffiliateView({ programs }) {
  return (
    <Section
      id="programs"
      title="Programs you are part of"
      description="Sellers who added you as an affiliate. The seller pays your commission directly; quickpay shows what they recorded."
    >
      <div className="flex flex-col gap-4">
        {programs.map((program) => (
          <Program key={program.id} program={program} />
        ))}
      </div>
    </Section>
  );
}
