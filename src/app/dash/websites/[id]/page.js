import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { keptSales } from "@/lib/sales";
import { feePercentForUser } from "@/lib/fees";
import { comparePeriods, moneyByCurrency, periodWindows, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import { formatMoney } from "@/lib/currencies";
import { normaliseOrigin } from "@/lib/origin";
import { tipSettingsOf } from "@/lib/tip-input";
import { currencySummary, dominantCurrency, websiteLabel } from "@/lib/website-settings";
import WebsiteButtons from "@/components/dash/WebsiteButtons";
import WebsiteDiscounts from "@/components/dash/WebsiteDiscounts";
import LinkOnlySettings from "@/components/dash/LinkOnlySettings";
import WebsiteSettings from "@/components/dash/WebsiteSettings";
import WebsiteWebhook from "@/components/dash/WebsiteWebhook";
import WebsiteLanguage from "@/components/dash/WebsiteLanguage";
import WebsitePayments from "@/components/dash/WebsitePayments";
import DeleteWebsite from "@/components/dash/DeleteWebsite";
import Tabs from "@/components/dash/Tabs";
import { Badge, Notice } from "@/components/ui/controls";
import { MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export const metadata = { title: "Website" };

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

export default async function WebsitePage({ params, searchParams }) {
  const user = await requireUser();
  const { id } = await params;
  const { tab } = await searchParams;

  const website = await prisma.website.findFirst({
    where: { id, ownerId: user.id },
    select: {
      id: true,
      name: true,
      domain: true,
      redirectUrl: true,
      locale: true,
      webhookUrl: true,
      webhookSecret: true,
      linkOnly: true,
      buttons: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          price: true,
          currency: true,
          redirectUrl: true,
          tipSettings: true,
          pageEnabled: true,
          pageSlug: true,
          description: true,
          imageUrl: true,
        },
      },
      discountCodes: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          code: true,
          kind: true,
          percentOff: true,
          amountOff: true,
          currency: true,
          expiresAt: true,
          productIds: true,
          maxUses: true,
          usedCount: true,
          active: true,
        },
      },
    },
  });

  if (!website) redirect("/dash/websites");

  const [[allTime, current, previous], canSell] = await Promise.all([
    loadWebsiteSales(user.id, website.id),
    chargesEnabled(user.stripeAccountId),
  ]);

  const period = comparePeriods(current, previous);
  const primary = period[0] ?? null;
  const earned = moneyByCurrency(allTime);
  const sold = totalCount(earned);
  const buttons = website.buttons.map(({ tipSettings, ...button }) => ({
    ...button,
    price: Number(button.price),
    tip: tipSettingsOf(tipSettings, button.currency),
  }));
  const codes = website.discountCodes.map((code) => ({
    ...code,
    amountOff: code.amountOff === null ? null : Number(code.amountOff),
    expiresAt: code.expiresAt ? code.expiresAt.toISOString() : null,
  }));
  const linkOnly = website.linkOnly;
  const livePages = buttons.filter((button) => button.pageEnabled && button.pageSlug).length;
  const currencies = currencySummary(buttons);
  const mainCurrency = dominantCurrency(buttons);
  const stripeState = canSell ? "ready" : user.stripeAccountId ? "incomplete" : "disconnected";
  const siteOrigin = normaliseOrigin(website.domain) ?? website.domain;
  const status = !canSell
    ? { tone: "warning", label: "Payments off" }
    : linkOnly
      ? livePages > 0
        ? { tone: "success", label: "Live" }
        : { tone: "neutral", label: buttons.length > 0 ? "No page published" : "Needs a product" }
      : buttons.length > 0
        ? { tone: "success", label: "Live" }
        : { tone: "neutral", label: "Needs a button" };

  const tabs = [
    { key: "buttons", label: linkOnly ? "Products" : "Buttons", count: buttons.length },
    { key: "discounts", label: "Discounts", count: codes.length },
    { key: "settings", label: "Settings", alert: canSell ? null : "Stripe needs attention" },
    { key: "webhook", label: "Webhook" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: "/dash/websites", label: "WEBSITES" }}
        title={<span className="break-all">{websiteLabel(website)}</span>}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
            {linkOnly ? (
              <span className="text-xs font-bold text-white/55">Product pages only</span>
            ) : (
              website.name && <span className="break-all font-mono text-xs text-white/55">{website.domain}</span>
            )}
            <span>
              {linkOnly ? `${buttons.length} product${buttons.length === 1 ? "" : "s"}` : `${buttons.length} checkout button${buttons.length === 1 ? "" : "s"}`}
              {livePages > 0 && !linkOnly ? `, ${livePages} page${livePages === 1 ? "" : "s"} live` : ""}
              {sold > 0 ? `, ${sold} sale${sold === 1 ? "" : "s"}` : ""}
            </span>
          </span>
        }
        actions={
          <>
            <Link href={`/dash/websites/${website.id}/popup`} className={linkButtonClass}>
              {linkOnly ? "Page and popup design" : "Popup design"}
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
          tone="warning"
          title={user.stripeAccountId ? "Finish Stripe setup before you embed" : "Connect Stripe before you embed"}
          action={
            <Link href="/dash/payouts" className={primaryLinkClass}>
              {user.stripeAccountId ? "Finish setup" : "Connect Stripe"}
            </Link>
          }
        >
          Buttons show as unavailable until Stripe accepts payments for your account.
        </Notice>
      )}

      <StatGrid label="Website numbers" columns={3}>
        <StatCard label={`REVENUE, ${TREND_DAYS} DAYS`} trend={primary?.trend}>
          {formatMoney(primary?.amount ?? 0, primary?.currency ?? mainCurrency)}
        </StatCard>
        <StatCard label={`SALES, ${TREND_DAYS} DAYS`} trend={trend(totalCount(moneyByCurrency(current)), totalCount(moneyByCurrency(previous)))}>
          {totalCount(moneyByCurrency(current))}
        </StatCard>
        <StatCard label="EARNED, ALL TIME" hint={`${sold} payment${sold === 1 ? "" : "s"} kept`}>
          <MoneyLines lines={earned} empty={mainCurrency} />
        </StatCard>
      </StatGrid>

      <Tabs
        label="Website sections"
        idPrefix="website-tab"
        initial={typeof tab === "string" ? tab : "buttons"}
        tabs={tabs}
        panels={{
          buttons: (
            <WebsiteButtons
              websiteId={website.id}
              buttons={buttons}
              origin={getBaseUrl()}
              siteOrigin={siteOrigin}
              websiteReturn={website.redirectUrl}
              defaultCurrency={mainCurrency}
              linkOnly={linkOnly}
            />
          ),
          discounts: <WebsiteDiscounts websiteId={website.id} codes={codes} buttons={buttons} defaultCurrency={mainCurrency} />,
          settings: (
            <div className="flex flex-col gap-6">
              {linkOnly ? (
                <LinkOnlySettings websiteId={website.id} initialName={website.name} />
              ) : (
                <WebsiteSettings
                  websiteId={website.id}
                  initialDomain={website.domain}
                  initialRedirectUrl={website.redirectUrl}
                  initialName={website.name}
                />
              )}
              <WebsitePayments state={stripeState} feePercent={feePercentForUser(user)} currencies={currencies} />
              <WebsiteLanguage websiteId={website.id} initialLocale={website.locale ?? "en"} />
              <DeleteWebsite websiteId={website.id} domain={linkOnly ? websiteLabel(website) : website.domain} label={websiteLabel(website)} buttonCount={buttons.length} />
            </div>
          ),
          webhook: <WebsiteWebhook websiteId={website.id} initialUrl={website.webhookUrl || ""} secret={website.webhookSecret || ""} />,
        }}
      />
    </div>
  );
}
