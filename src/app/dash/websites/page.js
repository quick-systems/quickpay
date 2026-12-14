import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { keptSales } from "@/lib/sales";
import { websiteLabel } from "@/lib/website-name";
import { getT } from "@/lib/i18n-server";
import { Badge } from "@/components/ui/controls";
import { Empty, PageHeader, panelClass, primaryLinkClass } from "@/components/dash/ui";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Websites") };
}

async function loadWebsites(userId) {
  const [websites, sales] = await Promise.all([
    prisma.website.findMany({
      where: { ownerId: userId },
      orderBy: { domain: "asc" },
      select: { id: true, name: true, domain: true, webhookUrl: true, linkOnly: true, _count: { select: { buttons: true } } },
    }),
    prisma.sale.groupBy({
      by: ["websiteId"],
      where: { ...keptSales(userId), source: "WEBSITE" },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);

  websites.sort((a, b) => websiteLabel(a).localeCompare(websiteLabel(b)));
  return { websites, byWebsite: new Map(sales.map((row) => [row.websiteId, row])), now: Date.now() };
}

export default async function WebsitesPage() {
  const user = await requireUser();
  const t = await getT();
  const { websites, byWebsite, now } = await loadWebsites(user.id);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("WEBSITES")}
        title={t("Sell from your own site")}
        description={t("Register a domain, create checkout buttons and paste one snippet into your page.")}
        actions={
          websites.length > 0 && (
            <Link href="/dash/websites/new" className={primaryLinkClass}>
              {t("Add website")}
            </Link>
          )
        }
      />

      {websites.length === 0 ? (
        <Empty
          title={t("No websites yet")}
          icon={
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="10" cy="10" r="7" />
              <path d="M3 10h14M10 3c2 2.2 2.8 4.5 2.8 7S12 14.8 10 17M10 3C8 5.2 7.2 7.5 7.2 10S8 14.8 10 17" />
            </svg>
          }
          action={
            <Link href="/dash/websites/new" className={primaryLinkClass}>
              {t("Add your first website")}
            </Link>
          }
        >
          {t("Add a domain, create a checkout button, then paste one snippet into your page.")}
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {websites.map((website, index) => {
            const stats = byWebsite.get(website.id);
            const sold = stats?._count._all ?? 0;
            const last = stats?._max.createdAt ?? null;
            const live = website._count.buttons > 0;
            return (
              <li key={website.id} className="qp-rise" style={{ "--i": Math.min(index, 6) }}>
                <Link
                  href={`/dash/websites/${website.id}`}
                  className={`${panelClass} group flex h-full flex-col gap-4 p-5 outline-none transition-colors duration-200 hover:border-white/20 focus-visible:border-[#b66dff]/60 focus-visible:ring-2 focus-visible:ring-[#b66dff]/40`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-white" title={websiteLabel(website, t)}>
                        {websiteLabel(website, t)}
                      </p>
                      {website.linkOnly ? (
                        <p className="mt-0.5 truncate text-[11px] font-medium text-white/40">{t("Product pages only")}</p>
                      ) : (
                        website.name && (
                          <p className="mt-0.5 truncate font-mono text-[11px] text-white/40" title={website.domain}>
                            {website.domain}
                          </p>
                        )
                      )}
                    </div>
                    <Badge tone={live ? "success" : "neutral"} dot>
                      {live ? t("website::Live") : t("Needs a button")}
                    </Badge>
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <dt className="font-medium text-white/45">{t("Buttons")}</dt>
                      <dd className="mt-1 text-base font-bold tabular-nums text-white">{website._count.buttons}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-white/45">{t("Sales")}</dt>
                      <dd className="mt-1 text-base font-bold tabular-nums text-white">{sold}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-white/45">{t("Last sale")}</dt>
                      <dd className="mt-1 truncate text-sm font-bold text-white/80">{last ? t.relative(last, now) : t("None yet")}</dd>
                    </div>
                  </dl>
                  <div className="mt-auto flex items-center justify-between border-t border-white/5 pt-3 text-xs font-medium">
                    <span className={website.webhookUrl ? "text-white/55" : "text-white/40"}>
                      {website.webhookUrl ? t("Webhook on") : t("No webhook")}
                    </span>
                    <span className="font-bold text-white/55 transition-colors duration-200 group-hover:text-white">
                      {t("Manage")}
                      <span aria-hidden="true" className="ml-1 inline-block transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none">
                        &rarr;
                      </span>
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
