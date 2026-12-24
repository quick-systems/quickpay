import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { listCustomers } from "@/lib/customers";
import { CUSTOMER_PAGE_SIZE, customersHref, filterParams, hasFilters, readCustomerFilters } from "@/lib/customer-filters";
import { Badge, EmptyState } from "@/components/ui/controls";
import { PageHeader, linkButtonClass } from "@/components/dash/ui";
import CustomerFilters from "@/components/dash/customers/CustomerFilters";
import CustomerSegments from "@/components/dash/customers/CustomerSegments";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Customers") };
}

/** How the list names a customer: their email, or their Discord id the way the Sales page shows it. */
function Who({ customer, t }) {
  if (customer.email) {
    return (
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-semibold text-qp-text">{customer.email}</span>
        {customer.discordUserId && <span className="truncate font-mono text-xs text-qp-text-3">Discord {customer.discordUserId}</span>}
      </span>
    );
  }
  if (customer.discordUserId) return <span className="block font-mono text-sm text-qp-text [overflow-wrap:anywhere]">Discord {customer.discordUserId}</span>;
  return <span className="text-qp-text-3">{t("No buyer details")}</span>;
}

function Spend({ customer, t }) {
  if (customer.spend.length === 0) return <span>{t.money(0, "PLN")}</span>;
  return customer.spend.map((line, index) => (
    <span key={line.currency} className={`block tabular-nums ${index > 0 ? "text-qp-hint text-qp-text-2" : "font-semibold text-qp-text"}`}>
      {t.money(line.amount, line.currency)}
    </span>
  ));
}

function Flags({ customer, t }) {
  return (
    <span className="flex flex-wrap gap-1">
      {customer.activeSubscriptions > 0 && <Badge tone="success">{t.n(customer.activeSubscriptions, "{count} active subscription", "{count} active subscriptions")}</Badge>}
      {customer.refunds > 0 && <Badge tone="warning">{t.n(customer.refunds, "{count} refund", "{count} refunds")}</Badge>}
      {customer.disputes > 0 && <Badge tone="danger">{t.n(customer.disputes, "{count} dispute", "{count} disputes")}</Badge>}
    </span>
  );
}

const TH = "sticky top-14 z-10 lg:top-0 border-b border-qp-line bg-qp-surface/95 px-3 py-3 first:pl-4 last:pr-4 xl:px-4 qp-label backdrop-blur";
const day = (t, value) => t.date(value, { dateStyle: "medium", timeZone: "UTC" });

function CustomersTable({ rows, t }) {
  return (
    <div className="hidden rounded-qp-panel border border-qp-line bg-qp-surface md:block">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{t("Customers")}</caption>
        <colgroup>
          <col />
          <col className="hidden w-34 xl:table-column" />
          <col className="w-30 xl:w-34" />
          <col className="w-27" />
          <col className="w-28 xl:w-32" />
          <col className="w-47 xl:w-52" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={`${TH} rounded-tl-qp-panel`}>{t("Customer")}</th>
            <th scope="col" className={`${TH} hidden xl:table-cell`}>{t("First purchase")}</th>
            <th scope="col" className={TH}>{t("Last purchase")}</th>
            <th scope="col" className={`${TH} text-right`}>{t("Orders")}</th>
            <th scope="col" className={`${TH} text-right`}>{t("Spent")}</th>
            <th scope="col" className={`${TH} rounded-tr-qp-panel`}>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((customer, index) => {
            const cell = `px-3 py-3.5 align-top first:pl-4 last:pr-4 xl:px-4 ${index === rows.length - 1 ? "" : "border-b border-white/5"}`;
            return (
              <tr key={customer.id} className="transition-colors duration-150 hover:bg-white/[0.025]">
                <td className={cell}>
                  <Link href={`/dash/customers/${customer.id}`} className="block min-w-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/50">
                    <Who customer={customer} t={t} />
                  </Link>
                </td>
                <td className={`${cell} hidden text-qp-text-2 xl:table-cell`}>{day(t, customer.firstAt)}</td>
                <td className={`${cell} text-qp-text-2`}>{day(t, customer.lastAt)}</td>
                <td className={`${cell} text-right tabular-nums text-qp-text`}>{customer.orders}</td>
                <td className={`${cell} text-right`}>
                  <Spend customer={customer} t={t} />
                </td>
                <td className={cell}>
                  <Flags customer={customer} t={t} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CustomerCard({ customer, t }) {
  return (
    <li>
      <Link
        href={`/dash/customers/${customer.id}`}
        className="block rounded-qp-panel border border-qp-line bg-qp-surface p-4 outline-none transition-colors duration-200 hover:border-qp-accent/30 focus-visible:ring-2 focus-visible:ring-qp-accent/50"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 text-sm">
            <Who customer={customer} t={t} />
            <p className="mt-1 flex flex-wrap gap-x-3 text-qp-hint text-qp-text-3">
              <span>{t.n(customer.orders, "{count} order", "{count} orders")}</span>
              <span>{t("Last {date}", { date: day(t, customer.lastAt) })}</span>
            </p>
          </div>
          <div className="shrink-0 text-right text-sm">
            <Spend customer={customer} t={t} />
          </div>
        </div>
        <div className="mt-2">
          <Flags customer={customer} t={t} />
        </div>
      </Link>
    </li>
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
    <Link href={href} aria-label={label} className={`${base} border-qp-line bg-white/5 text-qp-text outline-none hover:border-qp-accent/40 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50`}>
      {children}
    </Link>
  );
}

export default async function CustomersPage({ searchParams }) {
  const workspace = await requireWorkspace("customers.view");
  const filters = readCustomerFilters(await searchParams);
  const t = await getT();
  const [seller, data, segments, anySale] = await Promise.all([
    prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS }),
    listCustomers(prisma, workspace.sellerId, filters, CUSTOMER_PAGE_SIZE),
    prisma.customerSegment.findMany({ where: { sellerId: workspace.sellerId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, filters: true } }),
    prisma.sale.findFirst({ where: { sellerId: workspace.sellerId }, select: { id: true } }),
  ]);
  const proAnalytics = featureCheck(seller, "advancedAnalytics").allowed;
  const proExports = featureCheck(seller, "exports").allowed;
  const canExport = can(workspace, "sales.export");
  const canManage = can(workspace, "customers.manage");
  const exportQuery = new URLSearchParams(filterParams(filters, { page: false })).toString();
  const from = (data.page - 1) * CUSTOMER_PAGE_SIZE + 1;
  const to = from + data.rows.length - 1;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Customers")}
        description={t("Everyone who bought from you. Open a customer for their purchases, subscriptions and notes.")}
        actions={
          canExport &&
          data.total > 0 &&
          (proExports ? (
            <a href={exportQuery ? `/api/customers/export?${exportQuery}` : "/api/customers/export"} download className={linkButtonClass}>
              {t("Export CSV")}
            </a>
          ) : (
            <Link href="/dash/account#plan" className={linkButtonClass}>
              {t("Export CSV")} <Badge tone="accent">Pro</Badge>
            </Link>
          ))
        }
      />

      {!anySale ? (
        <EmptyState
          title={t("No customers yet")}
          action={
            <Link href="/dash" className={linkButtonClass}>
              {t("Back to overview")}
            </Link>
          }
        >
          {t("Customers show up here after their first payment.")}
        </EmptyState>
      ) : (
        <>
          <CustomerFilters filters={filters} />
          <CustomerSegments
            segments={segments.map((segment) => ({ id: segment.id, name: segment.name, href: customersHref(readCustomerFilters(segment.filters ?? {}), 1) }))}
            filters={filterParams(filters, { page: false })}
            canSave={hasFilters(filters) || filters.sort !== "last"}
            canManage={canManage}
            planAllows={proAnalytics}
          />
          {data.rows.length === 0 ? (
            <EmptyState
              title={t("No customers match")}
              action={
                <Link href="/dash/customers" className={linkButtonClass}>
                  {t("Clear filters")}
                </Link>
              }
            >
              {t("Try another search, or clear the filters to see every customer.")}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-qp-hint text-qp-text-3" aria-live="polite">
                {data.total === 1 ? t("1 customer") : t("Showing {from} to {to} of {total} customers", { from, to, total: data.total })}
              </p>
              <CustomersTable rows={data.rows} t={t} />
              <ul className="grid grid-cols-1 gap-2 md:hidden">
                {data.rows.map((customer) => (
                  <CustomerCard key={customer.id} customer={customer} t={t} />
                ))}
              </ul>
              {data.pages > 1 && (
                <nav aria-label={t("Pages")} className="flex items-center justify-between gap-3 pt-2">
                  <PageLink href={data.page > 1 ? customersHref(filters, data.page - 1) : null} label={t("Previous page")}>
                    {t("page::Previous")}
                  </PageLink>
                  <span className="text-qp-hint text-qp-text-2">{t("Page {page} of {pages}", { page: data.page, pages: data.pages })}</span>
                  <PageLink href={data.page < data.pages ? customersHref(filters, data.page + 1) : null} label={t("Next page")}>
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
