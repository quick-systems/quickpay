import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { feePercentForUser, formatPercent, grantLabel, planCatalog, planStatus } from "@/lib/plans";
import PayoutsPanel from "@/components/dash/PayoutsPanel";
import BuyerInvoices from "@/components/dash/BuyerInvoices";
import PaymentMethods from "@/components/dash/PaymentMethods";
import { Badge } from "@/components/ui/controls";
import { PageHeader, Section, StatCard, StatGrid, textLinkClass } from "@/components/dash/ui";

export const metadata = { title: "Payouts" };

const WITHDRAWAL_STATUS = {
  PAID: { tone: "success", label: "Paid" },
  PENDING: { tone: "neutral", label: "Pending" },
  REJECTED: { tone: "danger", label: "Rejected" },
};

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default async function PayoutsPage() {
  const user = await requireUser();

  const withdrawals = await prisma.withdrawal.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, amount: true, status: true, createdAt: true },
  });

  const feePercent = feePercentForUser(user);
  const plans = planCatalog();
  const { plan, grant, granted } = planStatus(user);
  const current = plans[plan];
  const paid = plan !== "BASIC";
  const custom = user.feePercentOverride != null;
  const planHint = granted
    ? grantLabel(grant)
    : paid
      ? current.feePercent === 0
        ? `No platform fee while ${current.name} is active`
        : `${formatPercent(current.feePercent)} per sale while ${current.name} is active`
      : `Pro lowers the fee to ${formatPercent(plans.PRO.feePercent)} and Network ${
          plans.NETWORK.feePercent === 0 ? "removes it" : `to ${formatPercent(plans.NETWORK.feePercent)}`
        }`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="PAYOUTS"
        title="Getting paid"
        description="Buyers pay into your own Stripe account. Stripe then pays out to your bank on its usual schedule."
      />

      <PayoutsPanel />

      <PaymentMethods />

      <BuyerInvoices />

      <StatGrid label="Fees and plan" columns={2}>
        <StatCard
          label="YOUR FEE"
          hint={custom ? "A custom rate set for your account, on top of Stripe's own processing fee" : "Per sale, on top of Stripe's own processing fee"}
        >
          {formatPercent(feePercent)}
        </StatCard>
        <StatCard
          label="PLAN"
          hint={planHint}
          footer={
            <Link href="/dash/account" className={`mt-1 w-fit text-xs ${textLinkClass}`}>
              {paid ? "Manage plan" : "Compare plans"}
            </Link>
          }
        >
          {current.name}
        </StatCard>
      </StatGrid>

      {withdrawals.length > 0 && (
        <Section id="earlier" title="Earlier payouts" description="Requested before Stripe started paying you directly.">
          <div className="rounded-2xl border border-white/10 bg-[#0d0d0f]">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Earlier payouts</caption>
              <thead>
                <tr>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    REQUESTED
                  </th>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    STATUS
                  </th>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 text-right font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    AMOUNT
                  </th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((withdrawal, index) => {
                  const meta = WITHDRAWAL_STATUS[withdrawal.status] ?? WITHDRAWAL_STATUS.PENDING;
                  const cell = `px-4 py-3.5 sm:px-5 ${index < withdrawals.length - 1 ? "border-b border-white/5" : ""}`;
                  return (
                    <tr key={withdrawal.id}>
                      <td className={`${cell} text-white/70`}>
                        <time dateTime={withdrawal.createdAt.toISOString()}>{dayFormat.format(withdrawal.createdAt)}</time>
                      </td>
                      <td className={cell}>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className={`${cell} text-right font-bold tabular-nums text-white`}>
                        {Number(withdrawal.amount).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  );
}
