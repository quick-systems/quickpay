import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { websiteLabel } from "@/lib/website-name";
import { readCustomerFilters } from "@/lib/customer-filters";
import {
  ACTIVE_SUBSCRIPTION_STATUSES,
  ERASE_REASONS,
  HISTORY_LIMIT,
  customerKeys,
  customerRows,
  customerSubscriptions,
  eraseBlockers,
  findCustomer,
} from "@/lib/customers";
import { Badge } from "@/components/ui/controls";
import { MoneyLines, PageHeader, Panel, StatCard, StatGrid } from "@/components/dash/ui";
import { SALE_STATUS, saleStatus } from "@/components/dash/sales/status";
import CustomerNotes from "@/components/dash/customers/CustomerNotes";
import CustomerPrivacy from "@/components/dash/customers/CustomerPrivacy";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Customer") };
}

const SUBSCRIPTION_STATUS = {
  active: { label: msg("subscription::Active"), tone: "success" },
  trialing: { label: msg("subscription::Active"), tone: "success" },
  past_due: { label: msg("Payment failed"), tone: "warning" },
  unpaid: { label: msg("Unpaid"), tone: "danger" },
  incomplete: { label: msg("Incomplete"), tone: "neutral" },
  paused: { label: msg("subscription::Paused"), tone: "neutral" },
  canceled: { label: msg("subscription::Ended"), tone: "neutral" },
  incomplete_expired: { label: msg("subscription::Ended"), tone: "neutral" },
  ended: { label: msg("subscription::Ended"), tone: "neutral" },
};

const day = (t, value) => t.date(value, { dateStyle: "medium", timeZone: "UTC" });

function SubscriptionList({ items, t }) {
  return (
    <ul className="mt-4 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
      {items.map((item) => {
        const status = SUBSCRIPTION_STATUS[item.status] ?? { label: null, tone: "neutral" };
        return (
          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
            <span className="min-w-0 flex-1 truncate font-semibold text-white">{item.name || t("Subscription")}</span>
            {item.kind && <span className="text-xs text-white/45">{item.kind}</span>}
            {item.amount != null && item.currency && <span className="tabular-nums text-white/70">{t.money(item.amount, item.currency)}</span>}
            {item.currentPeriodEnd && ACTIVE_SUBSCRIPTION_STATUSES.includes(item.status) && (
              <span className="text-xs text-white/45">
                {item.cancelAtPeriodEnd ? t("Ends {date}", { date: day(t, item.currentPeriodEnd) }) : t("Renews {date}", { date: day(t, item.currentPeriodEnd) })}
              </span>
            )}
            <Badge tone={status.tone}>{status.label ? t(status.label) : item.status}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

export default async function CustomerPage({ params }) {
  const workspace = await requireWorkspace("customers.view");
  const { id } = await params;
  const customer = await findCustomer(prisma, workspace.sellerId, id);
  if (!customer) notFound();
  const t = await getT();
  const canManage = can(workspace, "customers.manage");
  const sellerId = workspace.sellerId;

  const [seller, totals, sales, subscriptions, notes, blockers] = await Promise.all([
    prisma.user.findUnique({ where: { id: sellerId }, select: PLAN_FIELDS }),
    customerRows(prisma, sellerId, readCustomerFilters({}), { limit: 1, onlyId: customer.id }),
    prisma.sale.findMany({
      where: { sellerId, id: { in: customer.saleIds } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: HISTORY_LIMIT,
      select: {
        id: true,
        source: true,
        itemName: true,
        amount: true,
        currency: true,
        createdAt: true,
        discordUserId: true,
        delivered: true,
        deliveryCode: true,
        deliveryError: true,
        deliveryAttempts: true,
        refundedAt: true,
        refundedAmount: true,
        disputeId: true,
        disputeClosedAt: true,
        disputeOutcome: true,
        website: { select: { name: true, domain: true } },
        guild: { select: { name: true } },
      },
    }),
    customerSubscriptions(prisma, sellerId, customer),
    prisma.customerNote.findMany({
      where: { sellerId, customerKey: { in: customerKeys(customer) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, body: true, createdAt: true, authorId: true },
    }),
    canManage ? eraseBlockers(prisma, sellerId, customer) : Promise.resolve([]),
  ]);
  const summary = totals.rows[0];
  if (!summary) notFound();
  const authorIds = [...new Set(notes.map((note) => note.authorId).filter(Boolean))];
  const authors = authorIds.length
    ? new Map((await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]))
    : new Map();

  const title = summary.email || (summary.discordUserId ? `Discord ${summary.discordUserId}` : t("Customer"));
  const refunds = sales.filter((sale) => sale.refundedAt || Number(sale.refundedAmount ?? 0) > 0);
  const subscriptionItems = [
    ...subscriptions.role.map((sub) => ({ ...sub, name: sub.productName, kind: t("Discord role") })),
    ...subscriptions.website.map((sub) => ({ ...sub, kind: t("Website") })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: "/dash/customers", label: t("CUSTOMERS") }}
        title={<span className="break-all">{title}</span>}
        description={
          summary.email && summary.discordUserId ? <span className="font-mono text-xs">Discord {summary.discordUserId}</span> : t("Customer since {date}", { date: day(t, summary.firstAt) })
        }
      />

      <StatGrid label={t("Totals")} columns={4}>
        <StatCard label={t("LIFETIME VALUE")} hint={t("After refunds")} t={t}>
          <MoneyLines lines={summary.spend} t={t} />
        </StatCard>
        <StatCard label={t("ORDERS")} hint={t("Last {date}", { date: day(t, summary.lastAt) })} t={t}>
          {summary.orders}
        </StatCard>
        <StatCard label={t("REFUNDED")} tone="muted" hint={t.n(summary.refunds, "{count} payment handed back", "{count} payments handed back")} t={t}>
          <MoneyLines lines={summary.refunded} negative t={t} />
        </StatCard>
        <StatCard label={t("ACTIVE SUBSCRIPTIONS")} hint={summary.disputes > 0 ? t.n(summary.disputes, "{count} dispute", "{count} disputes") : null} t={t}>
          {summary.activeSubscriptions + subscriptions.website.filter((sub) => ACTIVE_SUBSCRIPTION_STATUSES.includes(sub.status)).length}
        </StatCard>
      </StatGrid>

      <Panel
        id="customer-purchases"
        label={t("PURCHASES")}
        title={t("Purchase history")}
        description={customer.saleIds.length > HISTORY_LIMIT ? t("The latest {count} purchases.", { count: HISTORY_LIMIT }) : null}
        actions={
          <Link href={`/dash/sales?q=${encodeURIComponent(summary.email || summary.discordUserId || "")}`} className="text-sm font-semibold text-qp-accent-text underline-offset-4 hover:underline">
            {t("Open in Sales")}
          </Link>
        }
      >
        <ul className="mt-4 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
          {sales.map((sale) => {
            const status = saleStatus(sale);
            const meta = SALE_STATUS[status] ?? SALE_STATUS.paid;
            const refunded = Boolean(sale.refundedAt);
            return (
              <li key={sale.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <div className={`min-w-0 flex-1 ${refunded ? "opacity-60" : ""}`}>
                  <p className="truncate font-semibold text-white">{sale.itemName}</p>
                  <p className="truncate text-xs text-white/50">
                    {sale.source === "WEBSITE" ? websiteLabel(sale.website) || t("Website") : sale.guild?.name ?? t("Discord server")} <span aria-hidden="true">·</span>{" "}
                    {day(t, sale.createdAt)}
                  </p>
                </div>
                <span className={`tabular-nums font-semibold ${refunded ? "text-white/40 line-through" : "text-white"}`}>{t.money(Number(sale.amount), sale.currency)}</span>
                <Badge tone={meta.tone}>{t(meta.label)}</Badge>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel id="customer-subscriptions" label={t("SUBSCRIPTIONS")} title={t("Subscriptions")}>
        {subscriptionItems.length === 0 ? (
          <p className="mt-3 text-sm text-white/55">{t("No subscriptions.")}</p>
        ) : (
          <SubscriptionList items={subscriptionItems} t={t} />
        )}
      </Panel>

      {refunds.length > 0 && (
        <Panel id="customer-refunds" label={t("REFUNDS")} title={t("Refund history")}>
          <ul className="mt-4 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
            {refunds.map((sale) => {
              const amount = sale.refundedAt ? Number(sale.amount) : Math.min(Number(sale.amount), Number(sale.refundedAmount ?? 0));
              return (
                <li key={sale.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold text-white">{sale.itemName}</span>
                  <span className="text-xs text-white/45">{sale.refundedAt ? day(t, sale.refundedAt) : t("Partly refunded")}</span>
                  <span className="tabular-nums text-white/70">-{t.money(amount, sale.currency)}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <CustomerNotes
        customerId={customer.id}
        notes={notes.map((note) => ({ id: note.id, body: note.body, at: note.createdAt.toISOString(), author: authors.get(note.authorId) ?? null }))}
        canManage={canManage}
        planAllows={featureCheck(seller, "advancedAnalytics").allowed}
      />

      {canManage && <CustomerPrivacy customerId={customer.id} blockers={blockers.map((reason) => ERASE_REASONS[reason])} />}
    </div>
  );
}
