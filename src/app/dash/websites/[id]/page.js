import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { keptSales } from "@/lib/sales";
import { comparePeriods, moneyByCurrency, periodWindows, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import { formatMoney } from "@/lib/currencies";
import WebsiteButtons from "@/components/dash/WebsiteButtons";
import WebsiteSettings from "@/components/dash/WebsiteSettings";
import WebsiteWebhook from "@/components/dash/WebsiteWebhook";
import { Notice } from "@/components/ui/controls";
import { MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";
import WebsiteLanguage from "@/components/dash/WebsiteLanguage";
import DeleteWebsite from "@/components/dash/DeleteWebsite";

export const dynamic = "force-dynamic";

async function loadWebsiteSales(userId, websiteId) {
  const { previousStart, start } = periodWindows(Date.now(), TREND_DAYS);
  const where = { ...keptSales(userId), websiteId, source: "WEBSITE" };
  const group = (extra) =>
    prisma.sale.groupBy({ by: ["currency"], where: { ...where, ...extra }, _sum: { amount: true }, _count: { _all: true } });
  return Promise.all([
    group({}),
    group({ createdAt: { gte: start } }),
    group({ createdAt: { gte: previousStart, lt: start } }),
  ]);
}

export default async function WebsitePage({ params }) {
  const user = await requireUser();
  const { id } = await params;

  const website = await prisma.website.findFirst({
    where: { id, ownerId: user.id },
    select: {
      id: true,
      domain: true,
      locale: true,
      webhookUrl: true,
      webhookSecret: true,
      buttons: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, price: true, currency: true },
      },
    },
  });

  if (!website) redirect("/dash/websites");

  const [allTime, current, previous] = await loadWebsiteSales(user.id, website.id);
  const canSell = await chargesEnabled(user.stripeAccountId);

  const period = comparePeriods(current, previous);
  const primary = period[0] ?? null;
  const earned = moneyByCurrency(allTime);
  const sold = totalCount(earned);
  const buttons = website.buttons.map((button) => ({ ...button, price: Number(button.price) }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: "/dash/websites", label: "WEBSITES" }}
        title={website.domain}
        description={`${buttons.length} checkout button${buttons.length === 1 ? "" : "s"}`}
        actions={
          <>
            <Link href={`/dash/websites/${website.id}/popup`} className={linkButtonClass}>
              Popup design
            </Link>
            {sold > 0 && (
              <Link href="/dash/sales?source=website" className={linkButtonClass}>
                Website sales
              </Link>
            )}
          </>
        }
      />

      {!canSell && (
        <Notice
          tone="accent"
          title={user.stripeAccountId ? "Finish Stripe setup before you embed" : "Connect Stripe before you embed"}
          action={
            <Link href="/dash/payouts" className={primaryLinkClass}>
              {user.stripeAccountId ? "Finish setup" : "Set up payouts"}
            </Link>
          }
        >
          Buttons show as unavailable until Stripe accepts payments for your account.
        </Notice>
      )}

      <StatGrid label="Website numbers" columns={3}>
        <StatCard label={`REVENUE, ${TREND_DAYS} DAYS`} trend={primary?.trend}>
          {formatMoney(primary?.amount ?? 0, primary?.currency ?? buttons[0]?.currency ?? "PLN")}
        </StatCard>
        <StatCard label={`SALES, ${TREND_DAYS} DAYS`} trend={trend(totalCount(moneyByCurrency(current)), totalCount(moneyByCurrency(previous)))}>
          {totalCount(moneyByCurrency(current))}
        </StatCard>
        <StatCard label="EARNED, ALL TIME" hint={`${sold} payment${sold === 1 ? "" : "s"} kept`}>
          <MoneyLines lines={earned} empty={buttons[0]?.currency ?? "PLN"} />
        </StatCard>
      </StatGrid>

      <WebsiteButtons websiteId={website.id} buttons={buttons} origin={getBaseUrl()} />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <WebsiteSettings websiteId={website.id} initialDomain={website.domain} />
        <WebsiteLanguage websiteId={website.id} initialLocale={website.locale ?? "en"} />
        <WebsiteWebhook websiteId={website.id} initialUrl={website.webhookUrl || ""} secret={website.webhookSecret || ""} />
      </div>

      <DeleteWebsite websiteId={website.id} domain={website.domain} buttonCount={buttons.length} />
    </div>
  );
}
