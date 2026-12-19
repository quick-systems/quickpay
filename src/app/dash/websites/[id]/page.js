import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { quickpayLimits } from "@/lib/plan-features";
import CheckoutIdentity from "@/components/dash/CheckoutIdentity";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { keptSales } from "@/lib/sales";
import { feePercentForUser } from "@/lib/fees";
import { comparePeriods, moneyByCurrency, periodWindows, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import { normaliseOrigin } from "@/lib/origin";
import { tipSettingsOf } from "@/lib/tip-input";
import { currencySummary, dominantCurrency, websiteLabel } from "@/lib/website-settings";
import { getT } from "@/lib/i18n-server";
import { setupPlaces } from "@/lib/setup-places";
import WebsiteSetupHost from "@/components/dash/setup/WebsiteSetupHost";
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
import { MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass, primaryLinkClass, textLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Website") };
}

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
  const workspace = await requireWorkspace("websites.manage");
  // The seller whose websites these are: the signed-in user, or the owner of the team they work in.
  const user = await workspaceSeller(workspace);
  const t = await getT();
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
      checkoutDisplayName: true,
      checkoutLogoUrl: true,
      checkoutIconUrl: true,
      checkoutMessage: true,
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

  const [[allTime, current, previous], canSell, places] = await Promise.all([
    loadWebsiteSales(user.id, website.id),
    chargesEnabled(user.stripeAccountId),
    setupPlaces(user.id, t),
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
    ? { tone: "warning", label: t("Payments off") }
    : linkOnly
      ? livePages > 0
        ? { tone: "success", label: t("website::Live") }
        : { tone: "neutral", label: buttons.length > 0 ? t("No page published") : t("Needs a product") }
      : buttons.length > 0
        ? { tone: "success", label: t("website::Live") }
        : { tone: "neutral", label: t("Needs a button") };

  const tabs = [
    { key: "buttons", label: linkOnly ? t("Products") : t("Buttons"), count: buttons.length },
    { key: "discounts", label: t("Discounts"), count: codes.length },
    { key: "settings", label: t("Settings"), alert: canSell ? null : t("Stripe needs attention") },
    { key: "webhook", label: t("Webhook") },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: "/dash/websites", label: t("WEBSITES") }}
        title={<span className="break-all">{websiteLabel(website, t)}</span>}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
            {linkOnly ? (
              <span className="text-xs font-semibold text-white/55">{t("Product pages only")}</span>
            ) : (
              website.name && <span className="break-all font-mono text-xs text-white/55">{website.domain}</span>
            )}
            <span>
              {linkOnly ? t.n(buttons.length, "{count} product", "{count} products") : t.n(buttons.length, "{count} checkout button", "{count} checkout buttons")}
              {livePages > 0 && !linkOnly ? `, ${t.n(livePages, "{count} page live", "{count} pages live")}` : ""}
              {sold > 0 ? `, ${t.n(sold, "{count} sale", "{count} sales")}` : ""}
            </span>
          </span>
        }
        actions={
          <>
            <Link href={`/dash/websites/${website.id}/popup`} className={linkButtonClass}>
              {linkOnly ? t("Page and popup design") : t("Popup design")}
            </Link>
            {sold > 0 && (
              <Link href="/dash/sales?source=website" className={linkButtonClass}>
                {t("Website sales")}
              </Link>
            )}
          </>
        }
      />

      <WebsiteSetupHost
        places={places}
        ownerName={user.name ?? ""}
        origin={getBaseUrl()}
        stripeReady={canSell}
        defaultCurrency={mainCurrency}
        website={{ id: website.id, label: websiteLabel(website, t), linkOnly }}
      />

      {!canSell && (
        <Notice
          tone="warning"
          title={user.stripeAccountId ? t("Finish Stripe setup before you embed") : t("Connect Stripe before you embed")}
          action={
            <Link href="/dash/payouts" className={primaryLinkClass}>
              {user.stripeAccountId ? t("Finish setup") : t("Connect Stripe")}
            </Link>
          }
        >
          {t("Buttons show as unavailable until Stripe accepts payments for your account.")}
        </Notice>
      )}

      <StatGrid label={t("Website numbers")} columns={3}>
        <StatCard label={t("REVENUE, {days} DAYS", { days: TREND_DAYS })} trend={primary?.trend} t={t}>
          {t.money(primary?.amount ?? 0, primary?.currency ?? mainCurrency)}
        </StatCard>
        <StatCard label={t("SALES, {days} DAYS", { days: TREND_DAYS })} trend={trend(totalCount(moneyByCurrency(current)), totalCount(moneyByCurrency(previous)))} t={t}>
          {totalCount(moneyByCurrency(current))}
        </StatCard>
        <StatCard label={t("EARNED, ALL TIME")} hint={t.n(sold, "{count} payment kept", "{count} payments kept")} t={t}>
          <MoneyLines lines={earned} empty={mainCurrency} t={t} />
        </StatCard>
      </StatGrid>

      <Tabs
        label={t("Website sections")}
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
              <WebsitePayments state={stripeState} feePercent={feePercentForUser(user)} currencies={currencies} t={t} />
              <WebsiteLanguage websiteId={website.id} initialLocale={website.locale ?? "en"} />
              <CheckoutIdentity
                  websiteId={website.id}
                  allowed={quickpayLimits(user).checkoutIdentity}
                  initial={{
                    displayName: website.checkoutDisplayName ?? "",
                    logoUrl: website.checkoutLogoUrl ?? "",
                    iconUrl: website.checkoutIconUrl ?? "",
                    message: website.checkoutMessage ?? "",
                  }}
                />
              {workspace.own && (
                <DeleteWebsite websiteId={website.id} domain={linkOnly ? websiteLabel(website, t) : website.domain} label={websiteLabel(website, t)} buttonCount={buttons.length} />
              )}
            </div>
          ),
          webhook: (
            <div className="flex flex-col gap-4">
              <WebsiteWebhook websiteId={website.id} initialUrl={website.webhookUrl || ""} secret={website.webhookSecret || ""} />
              <Link href={`/dash/websites/${website.id}/webhooks`} className={`self-start text-sm ${textLinkClass}`}>
                {t("Delivery history and retries")}
              </Link>
            </div>
          ),
        }}
      />
    </div>
  );
}
