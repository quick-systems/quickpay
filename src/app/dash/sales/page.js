import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace } from "@/lib/workspace";
import { keptSales } from "@/lib/sales";
import { websiteLabel } from "@/lib/website-name";
import { Badge, EmptyState, Notice } from "@/components/ui/controls";
import { comparePeriods, moneyByCurrency, periodWindows, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import { getT } from "@/lib/i18n-server";
import { MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass } from "@/components/dash/ui";
import SalesFilters from "@/components/dash/sales/SalesFilters";
import SaleActions from "@/components/dash/sales/SaleActions";
import { ATTENTION_STATUSES, SALE_STATUS, attentionWhere, saleStatus } from "@/components/dash/sales/status";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Sales") };
}

const PAGE_SIZE = 50;
const MAX_QUERY = 100;
const SOURCES = { discord: "GUILD", website: "WEBSITE" };
const STATUSES = new Set(["all", "attention", "refunded"]);

const first = (value) => (Array.isArray(value) ? value[0] : value);

function readFilters(params) {
  const source = first(params?.source);
  const status = first(params?.status);
  const page = Number.parseInt(first(params?.page), 10);
  return {
    source: Object.hasOwn(SOURCES, source ?? "") ? source : "all",
    status: STATUSES.has(status) ? status : "all",
    q: String(first(params?.q) ?? "").trim().slice(0, MAX_QUERY),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

function salesWhere(sellerId, { source, status, q }) {
  const and = [{ sellerId }];
  if (source !== "all") and.push({ source: SOURCES[source] });
  if (status === "attention") and.push(attentionWhere(sellerId));
  if (status === "refunded") and.push({ refundedAt: { not: null } });
  if (q) {
    const contains = { contains: q, mode: "insensitive" };
    and.push({
      OR: [{ itemName: contains }, { customerEmail: contains }, { discordUserId: contains }, { id: contains }],
    });
  }
  return { AND: and };
}

function hrefFor(filters, page) {
  const params = new URLSearchParams();
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.q) params.set("q", filters.q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/dash/sales?${query}` : "/dash/sales";
}

function toRow(sale, now, t) {
  const status = saleStatus(sale);
  const amount = Number(sale.amount);
  const buyer = { email: sale.customerEmail, discord: sale.discordUserId };
  let role = null;
  if (sale.source === "GUILD" && sale.delivered && sale.grantRoleId) {
    if (sale.roleRemovedAt) role = t("Role removed");
    else if (sale.roleExpiresAt) role = t("Role until {date}", { date: t.date(sale.roleExpiresAt, { dateStyle: "medium", timeZone: "UTC" }) });
  }

  return {
    id: sale.id,
    itemName: sale.itemName,
    source: sale.source === "WEBSITE" ? websiteLabel(sale.website) || t("Website") : sale.guild?.name ?? t("Discord server"),
    guildId: sale.source === "GUILD" ? sale.guildId : null,
    iso: sale.createdAt.toISOString(),
    exact: `${t.date(sale.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`,
    relative: t.relative(sale.createdAt, now),
    buyer,
    amountLabel: t.money(amount, sale.currency),
    refunded: Boolean(sale.refundedAt),
    status,
    attention: ATTENTION_STATUSES.has(status),
    error: sale.deliveryError ? t.api(sale.deliveryError) : null,
    role,
    canRetry: status === "retrying" || status === "failed",
    canRefund: !sale.refundedAt && !sale.disputeId && Boolean(sale.paymentIntentId) && amount > 0,
  };
}

async function loadSales(userId, filters, t) {
  const where = salesWhere(userId, filters);

  const { previousStart, start } = periodWindows(Date.now(), TREND_DAYS);
  const recentGroup = (createdAt) =>
    prisma.sale.groupBy({
      by: ["currency"],
      where: { ...keptSales(userId), createdAt },
      _sum: { amount: true },
      _count: { _all: true },
    });

  const [kept, refunded, allCount, attentionCount, filteredCount, current, previous] = await Promise.all([
    prisma.sale.groupBy({ by: ["currency"], where: keptSales(userId), _sum: { amount: true }, _count: { _all: true } }),
    prisma.sale.groupBy({
      by: ["currency"],
      where: { sellerId: userId, refundedAt: { not: null } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.sale.count({ where: { sellerId: userId } }),
    prisma.sale.count({ where: attentionWhere(userId) }),
    prisma.sale.count({ where }),
    recentGroup({ gte: start }),
    recentGroup({ gte: previousStart, lt: start }),
  ]);

  const pages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));
  const page = Math.min(filters.page, pages);

  const sales =
    filteredCount === 0
      ? []
      : await prisma.sale.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
          select: {
            id: true,
            source: true,
            itemName: true,
            amount: true,
            currency: true,
            customerEmail: true,
            discordUserId: true,
            paymentIntentId: true,
            guildId: true,
            delivered: true,
            deliveryCode: true,
            deliveryError: true,
            deliveryAttempts: true,
            grantRoleId: true,
            roleExpiresAt: true,
            roleRemovedAt: true,
            refundedAt: true,
            disputeId: true,
            disputeClosedAt: true,
            disputeOutcome: true,
            createdAt: true,
            website: { select: { name: true, domain: true } },
            guild: { select: { name: true } },
          },
        });

  const now = Date.now();

  return {
    earned: moneyByCurrency(kept),
    refunds: moneyByCurrency(refunded),
    period: comparePeriods(current, previous),
    countNow: totalCount(moneyByCurrency(current)),
    countBefore: totalCount(moneyByCurrency(previous)),
    totalCount: allCount,
    attentionCount,
    filteredCount,
    page,
    pages,
    rows: sales.map((sale) => toRow(sale, now, t)),
  };
}

function Buyer({ buyer, t }) {
  if (!buyer.email && !buyer.discord) return <span className="text-qp-text-3">{t("No buyer details")}</span>;
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {buyer.email && <span className="truncate text-qp-text">{buyer.email}</span>}
      {buyer.discord && <span className="truncate font-mono text-xs text-qp-text-3">Discord {buyer.discord}</span>}
    </span>
  );
}

function Problem({ sale, t }) {
  if (sale.status === "disputed") {
    return (
      <p className="mt-1.5 break-words text-qp-hint font-medium text-red-300">
        {t("Answer it in your Stripe Dashboard before the deadline.")}{" "}
        <Link href="/docs#seller-disputes" className="rounded font-semibold text-qp-text underline decoration-white/25 underline-offset-2 hover:text-white">
          {t("How to answer a dispute")}
        </Link>
      </p>
    );
  }
  if (!(sale.attention && sale.error)) return null;
  const waitingForCodes = sale.status === "waiting_for_codes";
  return (
    <p className={`mt-1.5 break-words text-qp-hint font-medium ${sale.status === "failed" ? "text-red-300" : "text-amber-300"}`}>
      {waitingForCodes
        ? t("Out of codes. Add more to this product and the order is delivered automatically.")
        : sale.error}
      {waitingForCodes && sale.guildId && (
        <>
          {" "}
          <Link
            href={`/dash/guilds/${sale.guildId}`}
            className="rounded font-semibold text-qp-text underline decoration-white/25 underline-offset-2 hover:text-white"
          >
            {t("Add codes")}
          </Link>
        </>
      )}
    </p>
  );
}

function Amount({ sale }) {
  return (
    <span className={`text-sm font-semibold tabular-nums ${sale.refunded ? "text-qp-text-3 line-through" : "text-qp-text"}`}>
      {sale.amountLabel}
    </span>
  );
}

function Actions({ sale }) {
  return (
    <SaleActions
      saleId={sale.id}
      itemName={sale.itemName}
      amountLabel={sale.amountLabel}
      canRetry={sale.canRetry}
      canRefund={sale.canRefund}
    />
  );
}

// On a phone a row is a card with the same four facts as the table: item, status, date and amount.
function SaleCard({ sale, t }) {
  const meta = SALE_STATUS[sale.status] ?? SALE_STATUS.paid;
  const hasActions = sale.canRetry || sale.canRefund;

  return (
    <li className={`p-4 ${sale.attention ? "bg-amber-300/[0.03] shadow-[inset_2px_0_0_rgba(252,211,77,0.6)]" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 flex-1 break-words text-sm font-semibold text-qp-text">{sale.itemName}</p>
        <Amount sale={sale} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <time dateTime={sale.iso} title={sale.exact} className="text-qp-hint text-qp-text-3">
          {sale.relative}
        </time>
        <Badge tone={meta.tone}>{t(meta.label)}</Badge>
      </div>
      <div className="mt-2 flex flex-col gap-0.5 text-qp-hint text-qp-text-2">
        <span className="truncate">{sale.source}</span>
        <Buyer buyer={sale.buyer} t={t} />
        {sale.role && <span className="text-qp-text-3">{sale.role}</span>}
      </div>
      <Problem sale={sale} t={t} />
      {hasActions && (
        <div className="mt-3 flex justify-end">
          <Actions sale={sale} />
        </div>
      )}
    </li>
  );
}

const TH = "sticky top-14 z-10 lg:top-0 border-b border-qp-line bg-qp-surface/95 px-3 py-3 first:pl-4 last:pr-4 xl:px-4 qp-label backdrop-blur";

// Below xl the buyer stands under the item, so names, amounts and the button keep their width next to the sidebar.
function SalesTable({ rows, t }) {
  const actions = rows.some((sale) => sale.canRetry || sale.canRefund);
  const both = rows.some((sale) => sale.canRetry && sale.canRefund);
  return (
    <div className="hidden rounded-qp-panel border border-qp-line bg-qp-surface md:block">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{t("Sales")}</caption>
        <colgroup>
          <col />
          <col className="hidden w-[24%] xl:table-column" />
          <col className="w-26 xl:w-36" />
          <col className="w-34 xl:w-40" />
          <col className="w-32" />
          {actions && <col className={both ? "w-30 xl:w-46" : "w-30"} />}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={`${TH} rounded-tl-qp-panel`}>
              {t("Item")}
            </th>
            <th scope="col" className={`${TH} hidden xl:table-cell`}>
              {t("Buyer")}
            </th>
            <th scope="col" className={TH}>
              {t("Date")}
            </th>
            <th scope="col" className={TH}>
              {t("Status")}
            </th>
            <th scope="col" className={`${TH} text-right last:rounded-tr-qp-panel`}>
              {t("Amount")}
            </th>
            {actions && <td className={`${TH} rounded-tr-qp-panel`} />}
          </tr>
        </thead>
        <tbody>
          {rows.map((sale, index) => {
            const meta = SALE_STATUS[sale.status] ?? SALE_STATUS.paid;
            const last = index === rows.length - 1;
            const cell = `px-3 py-3 align-top first:pl-4 last:pr-4 xl:px-4 ${last ? "" : "border-b border-white/5"}`;
            return (
              <tr
                key={sale.id}
                className={`transition-colors duration-150 hover:bg-white/[0.025] ${sale.attention ? "bg-amber-300/[0.03]" : ""}`}
              >
                <td className={`${cell} ${sale.attention ? "shadow-[inset_2px_0_0_rgba(252,211,77,0.6)]" : ""}`}>
                  <p className="truncate font-semibold text-qp-text" title={sale.itemName}>
                    {sale.itemName}
                  </p>
                  <p className="mt-0.5 truncate text-qp-hint text-qp-text-2" title={sale.source}>
                    {sale.source}
                  </p>
                  <div className="mt-0.5 text-qp-hint xl:hidden">
                    <Buyer buyer={sale.buyer} t={t} />
                  </div>
                  {sale.role && <p className="mt-0.5 text-qp-hint text-qp-text-3">{sale.role}</p>}
                  <Problem sale={sale} t={t} />
                </td>
                <td className={`${cell} hidden xl:table-cell`}>
                  <Buyer buyer={sale.buyer} t={t} />
                </td>
                <td className={`${cell} text-qp-text-2`}>
                  <time dateTime={sale.iso} title={sale.exact}>
                    {sale.relative}
                  </time>
                </td>
                <td className={cell}>
                  <Badge tone={meta.tone}>{t(meta.label)}</Badge>
                </td>
                <td className={`${cell} text-right`}>
                  <Amount sale={sale} />
                </td>
                {actions && (
                  <td className={cell}>
                    <div className="-my-1.5 flex justify-end">
                      <Actions sale={sale} />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PageLink({ href, label, children }) {
  const base = "inline-flex min-h-10 items-center rounded-qp-control border px-4 py-2 text-sm font-semibold transition-colors duration-200";
  if (!href) {
    return (
      <span aria-disabled="true" className={`${base} cursor-not-allowed border-white/5 text-qp-text-3`}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={href}
      aria-label={label}
      className={`${base} border-qp-line bg-white/5 text-qp-text outline-none hover:border-qp-accent/40 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50`}
    >
      {children}
    </Link>
  );
}

export default async function SalesPage({ searchParams }) {
  const workspace = await requireWorkspace("sales.view");
  const filters = readFilters(await searchParams);
  const t = await getT();
  const data = await loadSales(workspace.sellerId, filters, t);
  // Actions a team role does not include are not offered (the API refuses them as well).
  data.rows = data.rows.map((row) => ({
    ...row,
    canRetry: row.canRetry && can(workspace, "sales.redeliver"),
    canRefund: row.canRefund && can(workspace, "sales.refund"),
  }));
  const exporting = can(workspace, "sales.export");

  const filtered = filters.source !== "all" || filters.status !== "all" || Boolean(filters.q);
  const onlyAttention = filters.status === "attention" && filters.source === "all" && !filters.q;
  const keptCount = totalCount(data.earned);
  const refundedCount = totalCount(data.refunds);
  const from = (data.page - 1) * PAGE_SIZE + 1;
  const to = from + data.rows.length - 1;
  const single = data.attentionCount === 1;
  const primary = data.period[0] ?? null;
  const otherPeriod = data.period.slice(1).filter((line) => line.amount > 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Sales")}
        description={t("Every payment from your Discord servers and websites, newest first.")}
        actions={
          exporting && (
            <>
              <Link href="/dash/exports" className={linkButtonClass}>
                {t("Scheduled exports")}
              </Link>
              {data.totalCount > 0 && (
                <a href="/api/sales/export" download className={linkButtonClass}>
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M8 2v8m0 0 3-3m-3 3L5 7M3 13h10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {t("Export CSV")}
                </a>
              )}
            </>
          )
        }
      />

      <StatGrid label={t("Totals")} columns={refundedCount > 0 ? 4 : 3}>
        <StatCard
          label={t("Revenue, {days} days", { days: TREND_DAYS })}
          trend={primary?.trend}
          hint={otherPeriod.length > 0 ? t("Also {amounts}", { amounts: otherPeriod.map((line) => t.money(line.amount, line.currency)).join(", ") }) : null}
          t={t}
        >
          {t.money(primary?.amount ?? 0, primary?.currency ?? data.earned[0]?.currency ?? "PLN")}
        </StatCard>
        <StatCard label={t("Sales, {days} days", { days: TREND_DAYS })} trend={trend(data.countNow, data.countBefore)} t={t}>
          {data.countNow}
        </StatCard>
        <StatCard label={t("Earned, all time")} hint={t.n(keptCount, "{count} payment kept", "{count} payments kept")} t={t}>
          <MoneyLines lines={data.earned} t={t} />
        </StatCard>
        {refundedCount > 0 && (
          <StatCard label={t("Refunded")} tone="muted" hint={t.n(refundedCount, "{count} payment handed back", "{count} payments handed back")} t={t}>
            <MoneyLines lines={data.refunds} negative t={t} />
          </StatCard>
        )}
      </StatGrid>

      {data.totalCount === 0 ? (
        <EmptyState
          title={t("No sales yet")}
          action={
            <Link href="/dash" className={linkButtonClass}>
              {t("Back to overview")}
            </Link>
          }
        >
          {t("Payments show up here the moment Stripe confirms them. Add the bot to a server or embed a checkout button to start selling.")}
        </EmptyState>
      ) : (
        <>
          {data.attentionCount > 0 && filters.status !== "attention" && (
            <Notice
              tone="warning"
              title={t.n(data.attentionCount, "{count} Discord order needs attention", "{count} Discord orders need attention")}
              action={
                <Link href={hrefFor({ ...filters, status: "attention" }, 1)} className={linkButtonClass}>
                  {single ? t("Show it") : t("Show them")}
                </Link>
              }
            >
              {single
                ? t("The bot could not deliver it yet. Retry, or add codes if the product ran out.")
                : t("The bot could not deliver them yet. Retry, or add codes if the product ran out.")}
            </Notice>
          )}

          <SalesFilters
            source={filters.source}
            status={filters.status}
            q={filters.q}
            attentionCount={data.attentionCount}
            refundedCount={refundedCount}
          />

          {data.rows.length === 0 ? (
            <EmptyState
              title={onlyAttention ? t("Nothing needs attention") : t("No sales match")}
              action={
                filtered && (
                  <Link href="/dash/sales" className={linkButtonClass}>
                    {t("Clear filters")}
                  </Link>
                )
              }
            >
              {onlyAttention
                ? t("Every Discord order is delivered or on its way.")
                : t("Try another search, or clear the filters to see every sale.")}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-qp-hint text-qp-text-3" aria-live="polite">
                {data.filteredCount === 1 ? t("1 sale") : t("Showing {from} to {to} of {total} sales", { from, to, total: data.filteredCount })}
              </p>
              <SalesTable rows={data.rows} t={t} />
              <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-qp-panel border border-qp-line bg-qp-surface md:hidden">
                {data.rows.map((sale) => (
                  <SaleCard key={sale.id} sale={sale} t={t} />
                ))}
              </ul>
              {data.pages > 1 && (
                <nav aria-label={t("Pages")} className="flex items-center justify-between gap-3 pt-2">
                  <PageLink href={data.page > 1 ? hrefFor(filters, data.page - 1) : null} label={t("Previous page")}>
                    {t("page::Previous")}
                  </PageLink>
                  <span className="text-qp-hint text-qp-text-2">
                    {t("Page {page} of {pages}", { page: data.page, pages: data.pages })}
                  </span>
                  <PageLink href={data.page < data.pages ? hrefFor(filters, data.page + 1) : null} label={t("Next page")}>
                    {t("page::Next")}
                  </PageLink>
                </nav>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
