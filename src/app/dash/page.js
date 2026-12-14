import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getGuildsWithBotState, botInviteUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { sellerChecklist } from "@/lib/onboarding";
import { websiteLabel } from "@/lib/website-name";
import { getT } from "@/lib/i18n-server";
import { isLegacyAccount } from "@/lib/fees";
import { keptSales } from "@/lib/sales";
import { comparePeriods, dailyTotals, moneyByCurrency, periodWindows, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import GuildList from "@/components/dash/GuildList";
import ReconnectButton from "@/components/dash/ReconnectButton";
import SetupChecklist from "@/components/dash/SetupChecklist";
import GuidedSetup from "@/components/dash/GuidedSetup";
import { setupHref } from "@/lib/setup-links";
import { productPageUrl } from "@/lib/product-pages";
import MigrationNotice from "@/components/dash/MigrationNotice";
import CountUp from "@/components/CountUp";
import { Badge, Notice } from "@/components/ui/controls";
import { SALE_STATUS, attentionWhere, saleStatus } from "@/components/dash/sales/status";
import {
  Empty,
  MoneyLines,
  PageHeader,
  Section,
  DailyBars,
  StatCard,
  StatGrid,
  TrendPill,
  labelClass,
  linkButtonClass,
  panelClass,
  primaryLinkClass,
  textLinkClass,
} from "@/components/dash/ui";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Dashboard") };
}

const SERIES_CAP = 5000;

const RECENT_SELECT = {
  id: true,
  source: true,
  itemName: true,
  amount: true,
  currency: true,
  discordUserId: true,
  delivered: true,
  deliveryCode: true,
  deliveryError: true,
  deliveryAttempts: true,
  refundedAt: true,
  disputeId: true,
  disputeClosedAt: true,
  disputeOutcome: true,
  createdAt: true,
  website: { select: { name: true, domain: true } },
  guild: { select: { name: true } },
};

async function loadOverview(userId) {
  const { previousStart, start } = periodWindows(Date.now(), TREND_DAYS);
  const kept = keptSales(userId);

  const [current, previous, allTime, attentionCount, recent, series, websiteSales] = await Promise.all([
    prisma.sale.groupBy({
      by: ["currency"],
      where: { ...kept, createdAt: { gte: start } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.sale.groupBy({
      by: ["currency"],
      where: { ...kept, createdAt: { gte: previousStart, lt: start } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.sale.groupBy({ by: ["currency"], where: kept, _sum: { amount: true }, _count: { _all: true } }),
    prisma.sale.count({ where: attentionWhere(userId) }),
    prisma.sale.findMany({
      where: { sellerId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 6,
      select: RECENT_SELECT,
    }),
    prisma.sale.findMany({
      where: { ...kept, createdAt: { gte: start } },
      orderBy: { createdAt: "asc" },
      take: SERIES_CAP + 1,
      select: { createdAt: true, amount: true, currency: true },
    }),
    prisma.sale.groupBy({ by: ["websiteId"], where: { ...kept, source: "WEBSITE" }, _count: { _all: true } }),
  ]);

  const period = comparePeriods(current, previous);
  const primary = period[0] ?? null;
  const days = primary && series.length <= SERIES_CAP ? dailyTotals(series, { currency: primary.currency }) : [];

  return {
    period,
    primary,
    countNow: totalCount(moneyByCurrency(current)),
    countBefore: totalCount(moneyByCurrency(previous)),
    allTime: moneyByCurrency(allTime),
    attentionCount,
    recent,
    days,
    websiteSales: new Map(websiteSales.map((row) => [row.websiteId, row._count._all])),
    now: Date.now(),
  };
}

function RecentSales({ sales, now, t }) {
  if (sales.length === 0) {
    return (
      <Empty
        title={t("No sales yet")}
        icon={
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 5h14l-1.5 8.5a2 2 0 0 1-2 1.5h-7a2 2 0 0 1-2-1.5L3 5Zm4 0V4a3 3 0 0 1 6 0v1" strokeLinejoin="round" />
          </svg>
        }
      >
        {t("Your latest payments appear here the moment Stripe confirms them.")}
      </Empty>
    );
  }

  return (
    <ul className={`${panelClass} divide-y divide-white/5 overflow-hidden`}>
      {sales.map((sale) => {
        const status = saleStatus(sale);
        const meta = SALE_STATUS[status] ?? SALE_STATUS.paid;
        const source = sale.source === "WEBSITE" ? websiteLabel(sale.website, t) || t("Website") : sale.guild?.name ?? t("Discord server");
        return (
          <li key={sale.id}>
            <Link
              href={`/dash/sales?q=${encodeURIComponent(sale.id)}`}
              className="flex items-center justify-between gap-4 px-4 py-3.5 outline-none transition-colors duration-200 hover:bg-white/[0.03] focus-visible:bg-white/[0.04] sm:px-5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{sale.itemName}</p>
                <p className="mt-0.5 truncate text-xs font-medium text-white/45">
                  {source} <span aria-hidden="true">·</span>{" "}
                  <time dateTime={sale.createdAt.toISOString()}>{t.relative(sale.createdAt, now)}</time>
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={`text-sm font-bold tabular-nums ${sale.refundedAt ? "text-white/40 line-through" : "text-white"}`}>
                  {t.money(Number(sale.amount), sale.currency)}
                </span>
                <Badge tone={meta.tone}>{t(meta.label)}</Badge>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RevenueChart({ primary, days, period, t }) {
  const best = days.reduce((top, day) => (day.amount > (top?.amount ?? 0) ? day : top), null);
  const others = period.slice(1).filter((line) => line.amount > 0 || line.previousAmount > 0);

  return (
    <div className={`${panelClass} flex h-full flex-col gap-4 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={labelClass}>{t("REVENUE, LAST {days} DAYS", { days: TREND_DAYS })}</p>
          <p className="mt-2 text-3xl font-black text-white">
            {primary ? <CountUp value={primary.amount} currency={primary.currency} /> : t.money(0, "PLN")}
          </p>
          {primary && (
            <div className="mt-2">
              <TrendPill trend={primary.trend} t={t} />
            </div>
          )}
        </div>
        {best && (
          <div className="text-right">
            <p className={labelClass}>{t("BEST DAY")}</p>
            <p className="mt-2 text-sm font-bold tabular-nums text-white">{t.money(best.amount, primary.currency)}</p>
            <p className="text-xs font-medium text-white/40">
              {t.date(`${best.date}T00:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" })}
            </p>
          </div>
        )}
      </div>

      {days.some((day) => day.count > 0) ? (
        <div className="mt-auto">
          <DailyBars
            days={days}
            currency={primary.currency}
            label={t("Daily revenue in {currency} over the last {days} days", { currency: primary.currency, days: TREND_DAYS })}
            t={t}
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-white/30">
            <span>{t("{days} days ago", { days: TREND_DAYS })}</span>
            <span>{t("Today")}</span>
          </div>
        </div>
      ) : (
        <p className="mt-auto rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm font-medium text-white/40">
          {t("No sales in the last {days} days yet. The chart fills in as payments arrive.", { days: TREND_DAYS })}
        </p>
      )}

      {others.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/5 pt-4">
          {others.map((line) => (
            <li key={line.currency} className="text-sm">
              <span className="font-bold tabular-nums text-white">{t.money(line.amount, line.currency)}</span>{" "}
              <span className="text-xs font-medium text-white/40">{t("in {currency}", { currency: line.currency })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function DashOverview() {
  const user = await requireUser();
  const t = await getT();

  const [{ guilds, reauthorise }, websites, data, stripeReady, livePage] = await Promise.all([
    getGuildsWithBotState(user.id),
    prisma.website.findMany({
      where: { ownerId: user.id },
      orderBy: { domain: "asc" },
      select: { id: true, name: true, domain: true, linkOnly: true, _count: { select: { buttons: true } } },
    }),
    loadOverview(user.id),
    chargesEnabled(user.stripeAccountId),
    prisma.checkoutButton.findFirst({
      where: { pageEnabled: true, pageSlug: { not: null }, website: { ownerId: user.id } },
      orderBy: { createdAt: "asc" },
      select: { pageSlug: true },
    }),
  ]);

  websites.sort((a, b) => websiteLabel(a, t).localeCompare(websiteLabel(b, t)));
  const withBot = guilds.filter((guild) => guild.botAdded).length;
  const returnUrl = `${getBaseUrl()}/dash/guilds/added`;
  const guildsWithInvites = guilds.map((guild) => ({ ...guild, inviteUrl: botInviteUrl(guild.id, returnUrl) }));
  const totalSales = totalCount(data.allTime);
  const firstName = String(user.name ?? "").trim().split(/\s+/)[0];
  const single = data.attentionCount === 1;

  const liveGuild = guilds.find((guild) => guild.botAdded);
  const buttonCount = websites.reduce((sum, website) => sum + website._count.buttons, 0);
  const productCount = guilds.reduce((sum, guild) => sum + (guild.botAdded ? guild.productCount : 0), 0);
  const checklist = sellerChecklist({
    stripeReady,
    stripeConnected: Boolean(user.stripeAccountId),
    places: withBot + websites.length,
    products: productCount + buttonCount,
    sales: totalSales,
  });
  const snippetSite = websites.find((website) => !website.linkOnly && website._count.buttons > 0);
  const share = livePage
    ? { url: productPageUrl(getBaseUrl(), livePage.pageSlug) }
    : liveGuild && productCount > 0
      ? { text: t("Tell members in {server} to type /buy.", { server: liveGuild.name }) }
      : null;
  const checklistItems = {
    stripe: {
      title: user.stripeAccountId ? t("Finish Stripe setup") : t("Connect Stripe"),
      hint: t("Buyers pay into your own Stripe account, and Stripe pays out to your bank."),
      actions: [{ href: "/dash/payouts", label: user.stripeAccountId ? t("Finish setup") : t("Connect Stripe") }],
      docs: { href: "/docs#connect-stripe", label: t("How connecting Stripe works") },
    },
    place: {
      title: t("Add a Discord server or a website"),
      hint: t("Add the bot to a server you manage, add your website, or start with a product page that needs neither."),
      actions: [
        guilds.length > 0 && { href: "#servers-title", label: t("Add the bot") },
        { href: setupHref("/dash/websites", "embed"), label: t("Add a website") },
        { href: setupHref("/dash/websites", "page"), label: t("Product page") },
      ].filter(Boolean),
    },
    product: {
      title: t("Create your first product"),
      hint: t("A product in your server, a checkout button, a product page or a tip jar."),
      actions: [
        liveGuild && { href: `/dash/guilds/${liveGuild.id}?tab=products`, label: t("Discord product") },
        { href: setupHref("/dash/websites", "page"), label: t("Product page") },
        websites.some((website) => !website.linkOnly) && { href: setupHref("/dash/websites", "embed"), label: t("Website button") },
        { href: setupHref("/dash/tips", "tips"), label: t("Tips") },
      ].filter(Boolean),
    },
    share: {
      title: t("Share your link"),
      hint: t("Post it where your buyers are. Your first sale ticks this off."),
      share,
      actions: [
        !livePage && snippetSite && { href: setupHref(`/dash/websites/${snippetSite.id}`, "embed"), label: t("Copy the snippet") },
        !livePage && productCount + buttonCount > 0 && { href: setupHref("/dash/websites", "page"), label: t("Publish a page") },
      ].filter(Boolean),
    },
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={t("OVERVIEW")}
        title={firstName ? t("Welcome back, {name}", { name: firstName }) : t("Welcome back")}
        description={
          totalSales > 0
            ? t("Your numbers for the last {days} days, compared with the {days} days before.", { days: TREND_DAYS })
            : t("Set up payouts and a place to sell, and your numbers show up here.")
        }
        actions={
          totalSales > 0 ? (
            <Link href="/dash/sales" className={linkButtonClass}>
              {t("All sales")}
            </Link>
          ) : !user.stripeAccountId ? (
            <Link href="/dash/payouts" className={primaryLinkClass}>
              {t("Connect Stripe")}
            </Link>
          ) : null
        }
      />

      {isLegacyAccount(user) && <MigrationNotice />}

      {data.attentionCount > 0 && (
        <Notice
          tone="warning"
          title={t.n(data.attentionCount, "{count} Discord order needs attention", "{count} Discord orders need attention")}
          action={
            <Link href="/dash/sales?status=attention" className={linkButtonClass}>
              {single ? t("Review it") : t("Review them")}
            </Link>
          }
        >
          {single
            ? t("The bot could not deliver it yet. Retry, or add codes if a product ran out.")
            : t("The bot could not deliver them yet. Retry, or add codes if a product ran out.")}
        </Notice>
      )}

      <SetupChecklist checklist={checklist} items={checklistItems} />

      <StatGrid label={t("Key numbers")}>
        <StatCard label={t("SALES, {days} DAYS", { days: TREND_DAYS })} trend={trend(data.countNow, data.countBefore)} t={t}>
          <CountUp value={data.countNow} />
        </StatCard>
        <StatCard label={t("EARNED, ALL TIME")} hint={t.n(totalSales, "{count} payment kept", "{count} payments kept")} t={t}>
          <MoneyLines lines={data.allTime} t={t} />
        </StatCard>
        <StatCard label={t("LIVE SERVERS")} hint={t("{count} you can manage", { count: guilds.length })} t={t}>
          <CountUp value={withBot} />
        </StatCard>
        <StatCard
          label={t("NEEDS ATTENTION")}
          tone={data.attentionCount > 0 ? "warning" : "default"}
          hint={data.attentionCount > 0 ? t("Undelivered Discord orders") : t("Every order is on track")}
          t={t}
        >
          {data.attentionCount}
        </StatCard>
      </StatGrid>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Section className="lg:col-span-3" id="revenue" title={t("Revenue")}>
          <RevenueChart primary={data.primary} days={data.days} period={data.period} t={t} />
        </Section>
        <Section
          className="lg:col-span-2"
          id="recent"
          title={t("Latest sales")}
          action={
            data.recent.length > 0 && (
              <Link href="/dash/sales" className={`text-sm ${textLinkClass}`}>
                {t("View all")}
              </Link>
            )
          }
        >
          <RecentSales sales={data.recent} now={data.now} t={t} />
        </Section>
      </div>

      <GuidedSetup
        t={t}
        complete={checklist.complete}
        guilds={guilds.filter((guild) => guild.botAdded).map((guild) => ({ id: guild.id, label: guild.name }))}
        websites={websites.map((website) => ({ id: website.id, label: websiteLabel(website, t) }))}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section
          id="servers"
          title={t("Your servers")}
          description={t("Servers you can manage. Add the bot to start selling in one.")}
          action={
            guilds.length > 0 && (
              <span className="font-mono text-xs text-white/40">
                {t("{live}/{total} with bot", { live: withBot, total: guilds.length })}
              </span>
            )
          }
        >
          {reauthorise ? (
            <Notice tone="accent" title={t("Discord needs permission again")} action={<ReconnectButton />}>
              {t("We could not read your server list. Signing in again restores it.")}
            </Notice>
          ) : guilds.length === 0 ? (
            <Empty title={t("No servers to manage")}>
              {t("You need the Manage Server permission in a Discord server to sell there.")}
            </Empty>
          ) : (
            <GuildList guilds={guildsWithInvites} />
          )}
        </Section>

        <Section
          id="websites"
          title={t("Your websites")}
          description={t("Sell from your own site with embedded checkout buttons.")}
          action={
            <Link href="/dash/websites/new" className={linkButtonClass}>
              {t("Add website")}
            </Link>
          }
        >
          {websites.length === 0 ? (
            <Empty
              title={t("No websites yet")}
              action={
                <Link href="/dash/websites/new" className={primaryLinkClass}>
                  {t("Add your first website")}
                </Link>
              }
            >
              {t("Add a domain, create a checkout button, then paste one snippet into your page.")}
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-2">
              {websites.map((website) => {
                const live = website._count.buttons > 0;
                const sold = data.websiteSales.get(website.id) ?? 0;
                return (
                  <li key={website.id}>
                    <Link
                      href={`/dash/websites/${website.id}`}
                      className={`${panelClass} flex items-center justify-between gap-4 p-4 outline-none transition-colors duration-200 hover:border-white/20 focus-visible:border-[#b66dff]/60 focus-visible:ring-2 focus-visible:ring-[#b66dff]/40 sm:p-5`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white" title={website.linkOnly ? websiteLabel(website, t) : website.domain}>
                          {websiteLabel(website, t)}
                        </p>
                        <p className="mt-1 truncate text-xs font-medium text-white/45">
                          {(website.name || website.linkOnly) && (
                            <>
                              {website.linkOnly ? t("Product pages") : website.domain}
                              <span aria-hidden="true"> · </span>
                            </>
                          )}
                          {t.n(website._count.buttons, "{count} button", "{count} buttons")}
                          <span aria-hidden="true"> · </span>
                          {t.n(sold, "{count} sale", "{count} sales")}
                        </p>
                      </div>
                      <Badge tone={live ? "success" : "neutral"} dot>
                        {live ? t("website::Live") : t("Needs a button")}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
