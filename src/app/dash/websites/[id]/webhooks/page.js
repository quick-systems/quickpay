import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { quickpayLimits } from "@/lib/plan-features";
import { DELIVERED_BODY_DAYS, MAX_AUTO_ATTEMPTS, canReplay, canRetry } from "@/lib/webhook-deliveries";
import { endpointHealth, listEndpoints } from "@/lib/webhook-endpoint-admin";
import { extraEndpointsCheck } from "@/lib/webhook-endpoints";
import { websiteLabel } from "@/lib/website-name";
import { msg } from "@/lib/i18n";
import DeliveryRetry from "@/components/dash/DeliveryRetry";
import WebhookEndpoints from "@/components/dash/WebhookEndpoints";
import { Badge } from "@/components/ui/controls";
import { Empty, PageHeader, linkButtonClass, loneLinkClass, panelClass, textLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const STATUSES = ["all", "pending", "retrying", "delivered", "failed"];
const STATUS_LABELS = { all: msg("All"), pending: msg("Sending"), retrying: msg("Retrying"), delivered: msg("Delivered"), failed: msg("Failed") };
const STATUS_TONES = { pending: "neutral", retrying: "warning", delivered: "success", failed: "danger" };
const REASONS = {
  timeout: msg("No answer within 5 seconds"),
  unreachable: msg("Could not connect"),
  not_configured: msg("No webhook address is set"),
  invalid_url: msg("The webhook address is not valid"),
  blocked_host: msg("The address points to a private network"),
  body_unavailable: msg("The stored event could not be read"),
  endpoint_disabled: msg("The endpoint was switched off"),
  endpoint_paused: msg("The endpoint is paused: your plan includes only the primary endpoint"),
  endpoint_removed: msg("The endpoint was removed"),
};

function reasonText(t, delivery) {
  if (!delivery.lastError) return null;
  if (delivery.lastError.startsWith("http_")) return t("Your endpoint answered {status}", { status: delivery.lastError.slice(5) });
  return REASONS[delivery.lastError] ? t(REASONS[delivery.lastError]) : delivery.lastError;
}

const historySince = (days) => new Date(Date.now() - days * 86_400_000);

const when = (t, date) => (date ? `${t.date(date, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC` : null);

export default async function WebhookDeliveriesPage({ params, searchParams }) {
  const workspace = await requireWorkspace("webhooks.view");
  const seller = await workspaceSeller(workspace);
  const t = await getT();
  const { id } = await params;
  const query = (await searchParams) ?? {};
  const status = STATUSES.includes(query.status) ? query.status : "all";
  const endpointFilter = typeof query.endpoint === "string" && /^(primary|whe_[a-z0-9]{1,32})$/.test(query.endpoint) ? query.endpoint : null;
  const page = Math.max(1, Math.min(200, Number.parseInt(query.page, 10) || 1));

  const website = await prisma.website.findFirst({ where: { id: String(id), ownerId: workspace.sellerId }, select: { id: true, name: true, domain: true, linkOnly: true, webhookUrl: true } });
  if (!website) notFound();

  const days = quickpayLimits(seller).webhookHistoryDays;
  const since = historySince(days);
  const endpointWhere = endpointFilter ? { endpointId: endpointFilter === "primary" ? null : endpointFilter } : {};
  const where = { websiteId: website.id, createdAt: { gte: since }, ...endpointWhere, ...(status === "all" ? {} : { status }) };
  const [deliveries, total, counts] = await Promise.all([
    prisma.webhookDelivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        eventId: true,
        event: true,
        test: true,
        endpointId: true,
        status: true,
        attempts: true,
        lastStatus: true,
        lastError: true,
        lastAttemptAt: true,
        nextAttemptAt: true,
        deliveredAt: true,
        createdAt: true,
        payload: true,
        attemptsLog: { orderBy: { number: "desc" }, take: 10, select: { number: true, manual: true, httpStatus: true, error: true, durationMs: true, createdAt: true } },
      },
    }),
    prisma.webhookDelivery.count({ where }),
    prisma.webhookDelivery.groupBy({ by: ["status"], where: { websiteId: website.id, createdAt: { gte: since }, ...endpointWhere }, _count: { _all: true } }),
  ]);
  const [endpoints, health] = await Promise.all([listEndpoints(prisma, { websiteId: website.id, seller }), endpointHealth(prisma, { websiteId: website.id })]);
  const plan = extraEndpointsCheck(seller);
  const endpointUrls = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint.url]));
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, row._count._all]));
  const retrying = can(workspace, "webhooks.retry");
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (next) => {
    const params = new URLSearchParams();
    if (next.status && next.status !== "all") params.set("status", next.status);
    const endpoint = next.endpoint === undefined ? endpointFilter : next.endpoint;
    if (endpoint) params.set("endpoint", endpoint);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    const text = params.toString();
    return `/dash/websites/${website.id}/webhooks${text ? `?${text}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: `/dash/websites/${website.id}`, label: websiteLabel(website, t) }}
        title={t("Webhook deliveries")}
        description={t("Every event of the last {days} days. Failed ones are sent again automatically, up to 24 hours later.", { days })}
        actions={
          <Link href={`/dash/websites/${website.id}?tab=webhook`} className={linkButtonClass}>
            {t("Webhook settings")}
          </Link>
        }
      />

      <WebhookEndpoints
        websiteId={website.id}
        endpoints={endpoints}
        health={Object.fromEntries(health)}
        allowed={plan.allowed}
        limit={plan.limit}
        networkExtra={quickpayLimits("NETWORK").webhookEndpoints - 1}
        upgradeName={plan.upgrade?.name ?? null}
        canManage={can(workspace, "websites.manage")}
        primary={{ url: website.webhookUrl }}
      />

      {endpoints.length > 0 && (
        <nav aria-label={t("Filter by endpoint")} className="flex flex-wrap gap-2">
          {[{ id: null, label: t("All endpoints") }, { id: "primary", label: t("Primary") }, ...endpoints.map((endpoint) => ({ id: endpoint.id, label: endpoint.description || endpoint.url }))].map((option) => {
            const active = option.id === endpointFilter;
            return (
              <Link
                key={option.id ?? "all"}
                href={href({ status, endpoint: option.id })}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[var(--qp-hit-sm)] max-w-xs items-center rounded-full border px-3 py-1.5 text-qp-hint font-semibold outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60 ${active ? "border-qp-accent/50 bg-qp-accent/15 text-qp-text" : "border-qp-line text-qp-text-2 hover:text-white"}`}
              >
                <span className="truncate">{option.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <nav aria-label={t("Filter by status")} className="flex flex-wrap gap-2">
        {STATUSES.map((option) => {
          const count = option === "all" ? Object.values(byStatus).reduce((sum, value) => sum + value, 0) : byStatus[option] ?? 0;
          const active = option === status;
          return (
            <Link
              key={option}
              href={href({ status: option })}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-[var(--qp-hit-sm)] items-center gap-1.5 rounded-full border px-3 py-1.5 text-qp-hint font-semibold outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60 ${active ? "border-qp-accent/50 bg-qp-accent/15 text-qp-text" : "border-qp-line text-qp-text-2 hover:text-white"}`}
            >
              {t(STATUS_LABELS[option])}
              <span className="tabular-nums text-qp-text-3">{count}</span>
            </Link>
          );
        })}
      </nav>

      {!website.webhookUrl && (
        <p className="text-sm text-qp-text-2">{t("This website has no webhook address, so nothing is sent. Add one in the webhook settings.")}</p>
      )}

      {deliveries.length === 0 ? (
        <Empty title={status === "all" ? t("No deliveries yet") : t("Nothing with this status")}>
          {t("Events appear here after a payment, refund or dispute, or when you send a test event.")}
        </Empty>
      ) : (
        <ul className={`${panelClass} divide-y divide-white/[0.06] overflow-hidden`}>
          {deliveries.map((delivery) => (
            <li key={delivery.id} className="px-4 py-3 sm:px-5">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1.5 rounded-qp-small outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60">
                  <Badge tone={STATUS_TONES[delivery.status]} dot>
                    {t(STATUS_LABELS[delivery.status])}
                  </Badge>
                  <span className="font-mono text-qp-hint text-qp-text">{delivery.event}</span>
                  {delivery.test && <Badge>{t("Test")}</Badge>}
                  {endpoints.length > 0 && (
                    <span className="max-w-[16rem] truncate text-qp-hint text-qp-text-3">
                      {delivery.endpointId ? endpointUrls.get(delivery.endpointId) ?? delivery.endpointId : t("Primary")}
                    </span>
                  )}
                  <span className="text-qp-hint text-qp-text-3">{when(t, delivery.createdAt)}</span>
                  <span className="ml-auto text-qp-hint tabular-nums text-qp-text-2">
                    {t.n(delivery.attempts, "{count} attempt", "{count} attempts")}
                    {delivery.lastStatus ? `, HTTP ${delivery.lastStatus}` : ""}
                  </span>
                </summary>
                <div className="mt-3 flex flex-col gap-3 text-qp-hint text-qp-text-2">
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    <div className="flex gap-2">
                      <dt className="text-qp-text-3">{t("Event ID")}</dt>
                      <dd className="break-all font-mono text-qp-text">{delivery.eventId}</dd>
                    </div>
                    {delivery.deliveredAt && (
                      <div className="flex gap-2">
                        <dt className="text-qp-text-3">{t("Delivered")}</dt>
                        <dd>{when(t, delivery.deliveredAt)}</dd>
                      </div>
                    )}
                    {delivery.status === "retrying" && delivery.nextAttemptAt && (
                      <div className="flex gap-2">
                        <dt className="text-qp-text-3">{t("Next try")}</dt>
                        <dd>{when(t, delivery.nextAttemptAt)}</dd>
                      </div>
                    )}
                    {reasonText(t, delivery) && delivery.status !== "delivered" && (
                      <div className="flex gap-2">
                        <dt className="text-qp-text-3">{t("Last problem")}</dt>
                        <dd className="text-amber-200/90">{reasonText(t, delivery)}</dd>
                      </div>
                    )}
                  </dl>
                  {delivery.attemptsLog.length > 0 && (
                    <table className="w-full text-left">
                      <caption className="sr-only">{t("Attempts")}</caption>
                      <thead className="text-qp-text-3">
                        <tr>
                          <th scope="col" className="py-1 pr-3 font-medium">#</th>
                          <th scope="col" className="py-1 pr-3 font-medium">{t("Time")}</th>
                          <th scope="col" className="py-1 pr-3 font-medium">{t("Result")}</th>
                          <th scope="col" className="py-1 font-medium">{t("Took")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {delivery.attemptsLog.map((attempt) => (
                          <tr key={attempt.number} className="border-t border-white/[0.05]">
                            <td className="py-1 pr-3 tabular-nums">
                              {attempt.number}
                              {attempt.manual ? ` (${t("manual")})` : ""}
                            </td>
                            <td className="py-1 pr-3">{when(t, attempt.createdAt)}</td>
                            <td className="py-1 pr-3">{attempt.httpStatus ? `HTTP ${attempt.httpStatus}` : reasonText(t, { lastError: attempt.error }) ?? "-"}</td>
                            <td className="py-1 tabular-nums">{attempt.durationMs != null ? `${attempt.durationMs} ms` : "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {retrying && canRetry(delivery) && (
                    <div className="flex flex-wrap items-center gap-3">
                      <DeliveryRetry websiteId={website.id} deliveryId={delivery.id} />
                      <span className="text-qp-text-3">
                        {delivery.status === "failed" && delivery.attempts >= MAX_AUTO_ATTEMPTS
                          ? t("Automatic retries are used up. Sending again goes to your current webhook address.")
                          : t("Sends the same event, with the same ID, to your current webhook address.")}
                      </span>
                    </div>
                  )}
                  {retrying && !canRetry(delivery) && canReplay(delivery) && (
                    <div className="flex flex-wrap items-center gap-3">
                      <DeliveryRetry websiteId={website.id} deliveryId={delivery.id} mode="replay" />
                      <span className="text-qp-text-3">{t("Sends the same event again, with the same ID and a fresh signature. Your server should skip IDs it has already handled.")}</span>
                    </div>
                  )}
                  {delivery.status === "delivered" && !delivery.payload && (
                    <p className="text-qp-text-3">{t("The body of a delivered event is kept for {days} days, so this one can no longer be replayed.", { days: DELIVERED_BODY_DAYS })}</p>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label={t("Pages")} className="flex items-center justify-between text-sm">
          {page > 1 ? <Link href={href({ status, page: page - 1 })} className={loneLinkClass}>{t("Newer")}</Link> : <span />}
          <span className="text-qp-text-3">{t("Page {page} of {pages}", { page, pages })}</span>
          {page < pages ? <Link href={href({ status, page: page + 1 })} className={loneLinkClass}>{t("Older")}</Link> : <span />}
        </nav>
      )}

      <p className="text-qp-hint text-qp-text-3">
        {t("Each event has an id that stays the same on every retry (also in the X-Quickpay-Event-Id header). Store it and skip ids you have already handled.")}{" "}
        <Link href="/docs#webhooks" className={textLinkClass}>
          {t("Webhook docs")}
        </Link>
      </p>
    </div>
  );
}
