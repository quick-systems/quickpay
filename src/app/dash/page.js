import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getGuildsWithBotState, botInviteUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { sellerChecklist } from "@/lib/onboarding";
import { formatMoney } from "@/lib/currencies";
import { websiteLabel } from "@/lib/website-name";
import { isLegacyAccount } from "@/lib/fees";
import { keptSales } from "@/lib/sales";
import { comparePeriods, dailyTotals, moneyByCurrency, periodWindows, relativeTime, totalCount, trend, TREND_DAYS } from "@/lib/dash-stats";
import GuildList from "@/components/dash/GuildList";
import ReconnectButton from "@/components/dash/ReconnectButton";
import SetupChecklist from "@/components/dash/SetupChecklist";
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
export const metadata = { title: "Dashboard" };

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

function RecentSales({ sales, now }) {
  if (sales.length === 0) {
    return (
      <Empty
        title="No sales yet"
        icon={
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 5h14l-1.5 8.5a2 2 0 0 1-2 1.5h-7a2 2 0 0 1-2-1.5L3 5Zm4 0V4a3 3 0 0 1 6 0v1" strokeLinejoin="round" />
          </svg>
        }
      >
        Your latest payments appear here the moment Stripe confirms them.
      </Empty>
    );
  }

  return (
    <ul className={`${panelClass} divide-y divide-white/5 overflow-hidden`}>
      {sales.map((sale) => {
        const status = saleStatus(sale);
        const meta = SALE_STATUS[status] ?? SALE_STATUS.paid;
        const source = sale.source === "WEBSITE" ? websiteLabel(sale.website) || "Website" : sale.guild?.name ?? "Discord server";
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
                  <time dateTime={sale.createdAt.toISOString()}>{relativeTime(sale.createdAt, now)}</time>
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={`text-sm font-bold tabular-nums ${sale.refundedAt ? "text-white/40 line-through" : "text-white"}`}>
                  {formatMoney(Number(sale.amount), sale.currency)}
                </span>
                <Badge tone={meta.tone}>{meta.label}</Badge>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RevenueChart({ primary, days, period }) {
  const best = days.reduce((top, day) => (day.amount > (top?.amount ?? 0) ? day : top), null);
  const others = period.slice(1).filter((line) => line.amount > 0 || line.previousAmount > 0);

  return (
    <div className={`${panelClass} flex h-full flex-col gap-4 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={labelClass}>REVENUE, LAST {TREND_DAYS} DAYS</p>
          <p className="mt-2 text-3xl font-black text-white">
            {primary ? <CountUp value={primary.amount} currency={primary.currency} /> : formatMoney(0, "PLN")}
          </p>
          {primary && (
            <div className="mt-2">
              <TrendPill trend={primary.trend} />
            </div>
          )}
        </div>
        {best && (
          <div className="text-right">
            <p className={labelClass}>BEST DAY</p>
            <p className="mt-2 text-sm font-bold tabular-nums text-white">{formatMoney(best.amount, primary.currency)}</p>
            <p className="text-xs font-medium text-white/40">
              {new Date(`${best.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
            </p>
          </div>
        )}
      </div>

      {days.some((day) => day.count > 0) ? (
        <div className="mt-auto">
          <DailyBars days={days} currency={primary.currency} label={`Daily revenue in ${primary.currency} over the last ${TREND_DAYS} days`} />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-white/30">
            <span>{TREND_DAYS} days ago</span>
            <span>Today</span>
          </div>
        </div>
      ) : (
        <p className="mt-auto rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm font-medium text-white/40">
          No sales in the last {TREND_DAYS} days yet. The chart fills in as payments arrive.
        </p>
      )}

      {others.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/5 pt-4">
          {others.map((line) => (
            <li key={line.currency} className="text-sm">
              <span className="font-bold tabular-nums text-white">{formatMoney(line.amount, line.currency)}</span>{" "}
              <span className="text-xs font-medium text-white/40">in {line.currency}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function DashOverview() {
  const user = await requireUser();

  const [{ guilds, reauthorise }, websites, data, stripeReady] = await Promise.all([
    getGuildsWithBotState(user.id),
    prisma.website.findMany({
      where: { ownerId: user.id },
      orderBy: { domain: "asc" },
      select: { id: true, name: true, domain: true, linkOnly: true, _count: { select: { buttons: true } } },
    }),
    loadOverview(user.id),
    chargesEnabled(user.stripeAccountId),
  ]);

  websites.sort((a, b) => websiteLabel(a).localeCompare(websiteLabel(b)));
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
    listings: productCount + buttonCount,
    sales: totalSales,
  });
  const listingActions = [
    liveGuild && { href: `/dash/guilds/${liveGuild.id}`, label: "Add a product" },
    websites[0] && { href: `/dash/websites/${websites[0].id}`, label: "Add a button" },
  ].filter(Boolean);
  const checklistItems = {
    stripe: {
      title: user.stripeAccountId ? "Finish Stripe setup" : "Connect Stripe",
      hint: "Buyers pay into your own Stripe account, and Stripe pays out to your bank.",
      actions: [
        { href: "/dash/payouts", label: user.stripeAccountId ? "Finish setup" : "Connect Stripe" },
        { href: "/docs#seller-account", label: "Seller guide" },
      ],
    },
    place: {
      title: "Add a place to sell",
      hint: "Add the bot to a Discord server, or register your website.",
      actions: [
        guilds.length > 0 && { href: "#servers-title", label: "Pick a server" },
        { href: "/dash/websites/new", label: "Add a website" },
      ].filter(Boolean),
    },
    listing: {
      title: "List something to sell",
      hint: "Create a product in your server, or a checkout button for your website.",
      actions: listingActions,
    },
    sale: {
      title: "Make your first sale",
      hint: "Share /buy in your server, or paste a button snippet into your page.",
      actions: [],
    },
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="OVERVIEW"
        title={firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        description={
          totalSales > 0
            ? `Your numbers for the last ${TREND_DAYS} days, compared with the ${TREND_DAYS} days before.`
            : "Set up payouts and a place to sell, and your numbers show up here."
        }
        actions={
          totalSales > 0 ? (
            <Link href="/dash/sales" className={linkButtonClass}>
              All sales
            </Link>
          ) : !user.stripeAccountId ? (
            <Link href="/dash/payouts" className={primaryLinkClass}>
              Connect Stripe
            </Link>
          ) : null
        }
      />

      {isLegacyAccount(user) && <MigrationNotice />}

      {data.attentionCount > 0 && (
        <Notice
          tone="warning"
          title={`${data.attentionCount} Discord order${single ? " needs" : "s need"} attention`}
          action={
            <Link href="/dash/sales?status=attention" className={linkButtonClass}>
              Review {single ? "it" : "them"}
            </Link>
          }
        >
          The bot could not deliver {single ? "it" : "them"} yet. Retry, or add codes if a product ran out.
        </Notice>
      )}

      {!checklist.complete && <SetupChecklist checklist={checklist} items={checklistItems} />}

      <StatGrid label="Key numbers">
        <StatCard label={`SALES, ${TREND_DAYS} DAYS`} trend={trend(data.countNow, data.countBefore)}>
          <CountUp value={data.countNow} />
        </StatCard>
        <StatCard label="EARNED, ALL TIME" hint={`${totalSales} payment${totalSales === 1 ? "" : "s"} kept`}>
          <MoneyLines lines={data.allTime} />
        </StatCard>
        <StatCard label="LIVE SERVERS" hint={`${guilds.length} you can manage`}>
          <CountUp value={withBot} />
        </StatCard>
        <StatCard
          label="NEEDS ATTENTION"
          tone={data.attentionCount > 0 ? "warning" : "default"}
          hint={data.attentionCount > 0 ? "Undelivered Discord orders" : "Every order is on track"}
        >
          {data.attentionCount}
        </StatCard>
      </StatGrid>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Section className="lg:col-span-3" id="revenue" title="Revenue">
          <RevenueChart primary={data.primary} days={data.days} period={data.period} />
        </Section>
        <Section
          className="lg:col-span-2"
          id="recent"
          title="Latest sales"
          action={
            data.recent.length > 0 && (
              <Link href="/dash/sales" className={`text-sm ${textLinkClass}`}>
                View all
              </Link>
            )
          }
        >
          <RecentSales sales={data.recent} now={data.now} />
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section
          id="servers"
          title="Your servers"
          description="Servers you can manage. Add the bot to start selling in one."
          action={
            guilds.length > 0 && (
              <span className="font-mono text-xs text-white/40">
                {withBot}/{guilds.length} with bot
              </span>
            )
          }
        >
          {reauthorise ? (
            <Notice tone="accent" title="Discord needs permission again" action={<ReconnectButton />}>
              We could not read your server list. Signing in again restores it.
            </Notice>
          ) : guilds.length === 0 ? (
            <Empty title="No servers to manage">
              You need the Manage Server permission in a Discord server to sell there.
            </Empty>
          ) : (
            <GuildList guilds={guildsWithInvites} />
          )}
        </Section>

        <Section
          id="websites"
          title="Your websites"
          description="Sell from your own site with embedded checkout buttons."
          action={
            <Link href="/dash/websites/new" className={linkButtonClass}>
              Add website
            </Link>
          }
        >
          {websites.length === 0 ? (
            <Empty
              title="No websites yet"
              action={
                <Link href="/dash/websites/new" className={primaryLinkClass}>
                  Add your first website
                </Link>
              }
            >
              Add a domain, create a checkout button, then paste one snippet into your page.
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
                        <p className="truncate font-bold text-white" title={website.linkOnly ? websiteLabel(website) : website.domain}>
                          {websiteLabel(website)}
                        </p>
                        <p className="mt-1 truncate text-xs font-medium text-white/45">
                          {(website.name || website.linkOnly) && (
                            <>
                              {website.linkOnly ? "Product pages" : website.domain}
                              <span aria-hidden="true"> · </span>
                            </>
                          )}
                          {website._count.buttons} button{website._count.buttons === 1 ? "" : "s"}
                          <span aria-hidden="true"> · </span>
                          {sold} sale{sold === 1 ? "" : "s"}
                        </p>
                      </div>
                      <Badge tone={live ? "success" : "neutral"} dot>
                        {live ? "Live" : "Needs a button"}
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
