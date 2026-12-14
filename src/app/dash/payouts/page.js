import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { feePercentForUser, planCatalog, planStatus } from "@/lib/plans";
import { grantLabelText } from "@/lib/plan-view";
import { getT } from "@/lib/i18n-server";
import PayoutsPanel from "@/components/dash/PayoutsPanel";
import BuyerInvoices from "@/components/dash/BuyerInvoices";
import PaymentMethods from "@/components/dash/PaymentMethods";
import { Badge } from "@/components/ui/controls";
import { PageHeader, Section, StatCard, StatGrid, textLinkClass } from "@/components/dash/ui";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Payouts") };
}

const withdrawalStatus = (t) => ({
  PAID: { tone: "success", label: t("withdrawal::Paid") },
  PENDING: { tone: "neutral", label: t("withdrawal::Pending") },
  REJECTED: { tone: "danger", label: t("withdrawal::Rejected") },
});

export default async function PayoutsPage() {
  const user = await requireUser();
  const t = await getT();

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
    ? grantLabelText(grant, t)
    : paid
      ? current.feePercent === 0
        ? t("No platform fee while {plan} is active", { plan: current.name })
        : t("{fee} per sale while {plan} is active", { fee: t.percent(current.feePercent), plan: current.name })
      : plans.NETWORK.feePercent === 0
        ? t("Pro lowers the fee to {pro} and Network removes it", { pro: t.percent(plans.PRO.feePercent) })
        : t("Pro lowers the fee to {pro} and Network to {network}", { pro: t.percent(plans.PRO.feePercent), network: t.percent(plans.NETWORK.feePercent) });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("PAYOUTS")}
        title={t("Getting paid")}
        description={t("Buyers pay into your own Stripe account. Stripe then pays out to your bank on its usual schedule.")}
      />

      <PayoutsPanel />

      <PaymentMethods />

      <BuyerInvoices />

      <StatGrid label={t("Fees and plan")} columns={2}>
        <StatCard
          label={t("YOUR FEE")}
          hint={custom ? t("A custom rate set for your account, on top of Stripe's own processing fee") : t("Per sale, on top of Stripe's own processing fee")}
          t={t}
        >
          {t.percent(feePercent)}
        </StatCard>
        <StatCard
          label={t("PLAN")}
          hint={planHint}
          t={t}
          footer={
            <Link href="/dash/account" className={`mt-1 w-fit text-xs ${textLinkClass}`}>
              {paid ? t("Manage plan") : t("Compare plans")}
            </Link>
          }
        >
          {current.name}
        </StatCard>
      </StatGrid>

      {withdrawals.length > 0 && (
        <Section id="earlier" title={t("Earlier payouts")} description={t("Requested before Stripe started paying you directly.")}>
          <div className="rounded-2xl border border-white/10 bg-[#0d0d0f]">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">{t("Earlier payouts")}</caption>
              <thead>
                <tr>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    {t("REQUESTED")}
                  </th>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    {t("STATUS")}
                  </th>
                  <th scope="col" className="border-b border-white/10 px-4 py-3 text-right font-mono text-[10px] font-medium tracking-[0.2em] text-white/45 sm:px-5">
                    {t("AMOUNT")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((withdrawal, index) => {
                  const statuses = withdrawalStatus(t);
                  const meta = statuses[withdrawal.status] ?? statuses.PENDING;
                  const cell = `px-4 py-3.5 sm:px-5 ${index < withdrawals.length - 1 ? "border-b border-white/5" : ""}`;
                  return (
                    <tr key={withdrawal.id}>
                      <td className={`${cell} text-white/70`}>
                        <time dateTime={withdrawal.createdAt.toISOString()}>{t.date(withdrawal.createdAt, { dateStyle: "medium", timeZone: "UTC" })}</time>
                      </td>
                      <td className={cell}>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className={`${cell} text-right font-bold tabular-nums text-white`}>
                        {t.number(withdrawal.amount, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })}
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
