import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { currentWorkspace } from "@/lib/workspace";
import { PLAN_FIELDS } from "@/lib/plan-features";
import { getGuildsWithBotState } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { chargesEnabled } from "@/lib/guilds";
import { sellerChecklist } from "@/lib/onboarding";
import { websiteLabel } from "@/lib/website-name";
import { getT } from "@/lib/i18n-server";
import { isLegacyAccount } from "@/lib/fees";
import { keptSales } from "@/lib/sales";
import { comparePeriods, moneyByCurrency, periodWindows, totalCount, trendBuckets, trendRange } from "@/lib/dash-stats";
import { planCatalog, planOf } from "@/lib/plans";
import GuildRows from "@/components/dash/GuildRows";
import ReconnectButton from "@/components/dash/ReconnectButton";
import RangeSwitch from "@/components/dash/RangeSwitch";
import SetupChecklist from "@/components/dash/SetupChecklist";
import GuidedSetup from "@/components/dash/GuidedSetup";
import { setupHref } from "@/lib/setup-links";
import { productPageUrl } from "@/lib/product-pages";
import MigrationNotice from "@/components/dash/MigrationNotice";
import { Badge, Notice } from "@/components/ui/controls";
import { SALE_STATUS, attentionWhere, saleStatus } from "@/components/dash/sales/status";
import { DailyBars, MoneyLines, PageHeader, Section, TrendPill, buttonClass, labelClass, linkButtonClass, loneLinkClass, panelClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Dashboard") };
}

// Enough rows for a year of a busy seller; past it the chart is left out rather than drawn from part of the data.
const SERIES_CAP = 20000;
const PLACES_SHOWN = 5;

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

async function loadOverview(userId, range) {
  const { previousStart, start } = periodWindows(Date.now(), range);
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
  const days = primary && series.length <= SERIES_CAP ? trendBuckets(series, { days: range, currency: primary.currency }) : [];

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

function PaymentsTable({ sales, now, t }) {
  return (
    <div className={`${panelClass} overflow-hidden`}>
      <table className="w-full text-sm sm:table-fixed">
        <caption className="sr-only">{t("Latest payments")}</caption>
        <thead className="hidden border-b border-qp-line sm:table-header-group">
          <tr className="text-left">
            <th scope="col" className="qp-label px-5 py-2.5">{t("Item")}</th>
            <th scope="col" className="qp-label w-36 px-3 py-2.5">{t("Status")}</th>
            <th scope="col" className="qp-label w-32 px-3 py-2.5">{t("When")}</th>
            <th scope="col" className="qp-label w-32 px-5 py-2.5 text-right">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {sales.map((sale) => {
            const status = saleStatus(sale);
            const meta = SALE_STATUS[status] ?? SALE_STATUS.paid;
            const source = sale.source === "WEBSITE" ? websiteLabel(sale.website, t) || t("Website") : sale.guild?.name ?? t("Discord server");
            const href = `/dash/sales?q=${encodeURIComponent(sale.id)}`;
            return (
              <tr key={sale.id} className="group relative transition-colors duration-150 hover:bg-white/[0.025]">
                <td className="px-4 py-3 sm:px-5">
                  <Link href={href} className="block min-w-0 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-qp-accent/50">
                    <span className="line-clamp-2 font-medium leading-snug text-qp-text [overflow-wrap:anywhere] sm:line-clamp-1">{sale.itemName}</span>
                    <span className="block text-qp-hint text-qp-text-3 [overflow-wrap:anywhere] sm:truncate">
                      {source}
                      <span className="sm:hidden">
                        <span aria-hidden="true"> · </span>
                        <time dateTime={sale.createdAt.toISOString()}>{t.relative(sale.createdAt, now)}</time>
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="hidden px-3 py-3 sm:table-cell">
                  <Badge tone={meta.tone}>{t(meta.label)}</Badge>
                </td>
                <td className="hidden px-3 py-3 text-sm text-qp-text-3 sm:table-cell">
                  <time dateTime={sale.createdAt.toISOString()}>{t.relative(sale.createdAt, now)}</time>
                </td>
                <td className="px-4 py-3 text-right sm:px-5">
                  <span className={`text-sm font-semibold tabular-nums ${sale.refundedAt ? "text-qp-text-3 line-through" : "text-qp-text"}`}>
                    {t.money(Number(sale.amount), sale.currency)}
                  </span>
                  <span className="mt-1 block sm:hidden">
                    <Badge tone={meta.tone}>{t(meta.label)}</Badge>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MoneyPanel({ data, range, ranges, t }) {
  const { primary, days, period, allTime } = data;
  const totalSales = totalCount(allTime);
  const weekly = days.some((day) => day.span > 1);
  const best = days.reduce((top, day) => (day.amount > (top?.amount ?? 0) ? day : top), null);
  const others = period.slice(1).filter((line) => line.amount > 0 || line.previousAmount > 0);
  const quiet = data.countNow === 0;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="money-title" className="text-base font-semibold text-qp-text">
        {t("Earned in the last {days} days", { days: range })}
      </h2>
      <RangeSwitch range={range} ranges={ranges} hrefFor={(days) => (days === 30 ? "/dash" : `/dash?range=${days}`)} t={t} />
    </div>
  );

  // Nothing sold in the period: one line and the all-time numbers, instead of an empty chart over a row of zeros.
  if (quiet) {
    return (
      <section aria-labelledby="money-title" className={`qp-dash-enter ${panelClass} p-4 sm:p-6`}>
        {header}
        <p className="mt-3 text-sm text-qp-text-2">
          {totalSales > 0
            ? t("No sales in the last {days} days.", { days: range })
            : data.recent.length > 0
              ? t("Nothing earned in the last {days} days. Refunded payments do not count.", { days: range })
              : t("No sales yet. Your first payment shows up here the moment Stripe confirms it.")}
        </p>
        {totalSales > 0 && (
          <div className="mt-4 border-t border-qp-line pt-4">
            <p className={labelClass}>{t("All time")}</p>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-qp-text">
              <MoneyLines lines={allTime} t={t} />
            </div>
            <p className="mt-1 text-qp-hint text-qp-text-3">{t.n(totalSales, "{count} payment kept", "{count} payments kept")}</p>
          </div>
        )}
      </section>
    );
  }

  const facts = [
    { label: t("Payments"), value: t.number(data.countNow), hint: t.n(data.countBefore, "{count} in the {days} days before", "{count} in the {days} days before", { days: range }) },
    { label: t("Average sale"), value: primary?.count > 0 ? t.money(primary.amount / primary.count, primary.currency) : "-" },
    best && {
      label: weekly ? t("Best week") : t("Best day"),
      value: t.money(best.amount, primary.currency),
      hint: t.date(`${best.date}T00:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" }),
    },
    { label: t("All time"), value: <MoneyLines lines={allTime} t={t} />, hint: t.n(totalSales, "{count} payment kept", "{count} payments kept") },
  ].filter(Boolean);

  return (
    <section aria-labelledby="money-title" className={`qp-dash-enter ${panelClass}`}>
      <div className="p-4 sm:p-6">
        {header}
        <p className="mt-3 break-words text-4xl font-semibold tracking-tight tabular-nums text-qp-text">
          {t.money(primary.amount, primary.currency)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
          <TrendPill trend={primary.trend} period={range === 30 ? undefined : t("vs previous {days} days", { days: range })} t={t} />
          {others.map((line) => (
            <span key={line.currency} className="text-sm tabular-nums text-qp-text-2">
              + {t.money(line.amount, line.currency)}
            </span>
          ))}
        </div>
        {days.some((day) => day.count > 0) && (
          <div className="mt-6">
            <DailyBars
              days={days}
              currency={primary.currency}
              label={
                weekly
                  ? t("Weekly revenue in {currency} over the last {days} days", { currency: primary.currency, days: range })
                  : t("Daily revenue in {currency} over the last {days} days", { currency: primary.currency, days: range })
              }
              t={t}
            />
            <div className="mt-1.5 flex justify-between text-xs text-qp-text-3">
              <span>{t("{days} days ago", { days: range })}</span>
              <span>{t("Today")}</span>
            </div>
          </div>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 border-t border-qp-line p-4 sm:px-6 sm:py-5 md:grid-cols-4">
        {facts.map((fact) => (
          <div key={fact.label} className="min-w-0">
            <dt className={labelClass}>{fact.label}</dt>
            <dd className="mt-1 break-words text-base font-semibold tabular-nums text-qp-text">{fact.value}</dd>
            {fact.hint && <dd className="mt-0.5 text-qp-hint text-qp-text-3">{fact.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

function LatestPayments({ data, t }) {
  if (data.recent.length === 0) return null;
  return (
    <Section
      id="recent"
      title={t("Latest payments")}
      action={
        <Link href="/dash/sales" className={loneLinkClass}>
          {t("View all")}
        </Link>
      }
    >
      <PaymentsTable sales={data.recent} now={data.now} t={t} />
    </Section>
  );
}

function WebsiteRows({ websites, sales, t }) {
  return (
    <ul className={`${panelClass} divide-y divide-white/[0.06] overflow-hidden`}>
      {websites.map((website) => {
        const live = website._count.buttons > 0;
        return (
          <li key={website.id}>
            <Link
              href={`/dash/websites/${website.id}`}
              className="flex min-h-[3.75rem] items-center justify-between gap-3 px-4 py-3 outline-none transition-colors duration-150 hover:bg-white/[0.03] focus-visible:bg-white/[0.06]"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-qp-text">{websiteLabel(website, t)}</span>
                <span className="block truncate text-qp-hint text-qp-text-3">
                  {t.n(website._count.buttons, "{count} button", "{count} buttons")}
                  <span aria-hidden="true">, </span>
                  {t.n(sales.get(website.id) ?? 0, "{count} sale", "{count} sales")}
                </span>
              </span>
              <Badge tone={live ? "success" : "neutral"} dot>
                {live ? t("website::Live") : t("Needs a button")}
              </Badge>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** One of the two lists under "Where you sell": the first few places and the way to all of them. */
function Places({ id, title, href, more, empty, action, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={id} className="text-sm text-qp-text-2">
          {title}
        </h3>
        {children && (
          <Link href={href} className={loneLinkClass}>
            {more}
          </Link>
        )}
      </div>
      {children ?? (
        <div className={`${panelClass} flex flex-1 flex-wrap items-center justify-between gap-3 p-4`}>
          <p className="min-w-0 flex-1 basis-48 text-sm text-qp-text-2">{empty}</p>
          <Link href={action.href} className={buttonClass("secondary", "sm")}>
            {action.label}
          </Link>
        </div>
      )}
    </div>
  );
}

/** The overview a team member sees inside someone else's account: their numbers, nothing about the owner's setup. */
function AccessNotice({ notice, paused, t }) {
  if (paused) {
    return (
      <Notice tone="warning" title={t("Your team seat is paused")}>
        {t("The owner's plan has fewer seats than members, so you are back in your own account until they make room.")}
      </Notice>
    );
  }
  if (notice === "role") return <Notice tone="warning" title={t("Not available with your role")}>{t("Ask the account owner to change your role if you need that page.")}</Notice>;
  if (notice === "owner") return <Notice tone="warning" title={t("Only the account owner can open that")}>{t("Switch back to your own account to see your own payouts, billing and settings.")}</Notice>;
  return null;
}

async function TeamOverview({ workspace, requested, blocked, t }) {
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId }, select: PLAN_FIELDS });
  const { days: range, ranges } = trendRange(requested, planCatalog()[planOf(seller)].analyticsDays);
  const data = await loadOverview(workspace.sellerId, range);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Overview")}
        description={t("Payouts, billing and the owner's settings stay with the owner.")}
        actions={
          workspace.permissions.includes("sales.export") && (
            <Link href="/dash/exports" className={linkButtonClass}>
              {t("Scheduled exports")}
            </Link>
          )
        }
      />
      {blocked}
      <MoneyPanel data={data} range={range} ranges={ranges} t={t} />
      <LatestPayments data={data} t={t} />
    </div>
  );
}

export default async function DashOverview({ searchParams }) {
  const workspace = await currentWorkspace();
  const t = await getT();
  const { range: requested, notice } = (await searchParams) ?? {};
  const blocked = <AccessNotice notice={notice} paused={workspace.paused} t={t} />;
  if (!workspace.own) return <TeamOverview workspace={workspace} requested={requested} blocked={blocked} t={t} />;
  const { user } = workspace;
  // How far back the chart reaches is the plan's analyticsDays, the same entitlement quickshop uses for its charts.
  const { days: range, ranges } = trendRange(requested, planCatalog()[planOf(user)].analyticsDays);

  const [{ guilds, reauthorise }, websites, data, stripeReady, livePage] = await Promise.all([
    getGuildsWithBotState(user.id),
    prisma.website.findMany({
      where: { ownerId: user.id },
      orderBy: { domain: "asc" },
      select: { id: true, name: true, domain: true, linkOnly: true, _count: { select: { buttons: true } } },
    }),
    loadOverview(user.id, range),
    chargesEnabled(user.stripeAccountId),
    prisma.checkoutButton.findFirst({
      where: { pageEnabled: true, pageSlug: { not: null }, website: { ownerId: user.id } },
      orderBy: { createdAt: "asc" },
      select: { pageSlug: true },
    }),
  ]);

  websites.sort((a, b) => websiteLabel(a, t).localeCompare(websiteLabel(b, t)));
  const liveGuilds = guilds.filter((guild) => guild.botAdded);
  const totalSales = totalCount(data.allTime);
  const single = data.attentionCount === 1;

  const liveGuild = liveGuilds[0];
  const buttonCount = websites.reduce((sum, website) => sum + website._count.buttons, 0);
  const productCount = guilds.reduce((sum, guild) => sum + (guild.botAdded ? guild.productCount : 0), 0);
  const checklist = sellerChecklist({
    stripeReady,
    stripeConnected: Boolean(user.stripeAccountId),
    places: liveGuilds.length + websites.length,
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
        guilds.length > 0 && { href: "/dash/guilds", label: t("Add the bot") },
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
    <div className="flex flex-col gap-6">
      <PageHeader title={t("Overview")} />

      {blocked}

      {reauthorise && (
        <Notice tone="accent" title={t("Discord needs permission again")} action={<ReconnectButton variant="secondary" />}>
          {t("We could not read your server list. Signing in again restores it.")}
        </Notice>
      )}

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
          {single ? t("The bot could not deliver it yet. Retry, or add codes if the product ran out.") : t("The bot could not deliver them yet. Retry, or add codes if the product ran out.")}
        </Notice>
      )}

      {/* Old accounts add their products again once; with Stripe connected and one of them back, that is done. */}
      {isLegacyAccount(user) && !(stripeReady && productCount + buttonCount > 0) && <MigrationNotice />}

      <SetupChecklist checklist={checklist} items={checklistItems} />

      <MoneyPanel data={data} range={range} ranges={ranges} t={t} />

      <LatestPayments data={data} t={t} />

      <Section id="places" title={t("Where you sell")}>
        <div className="grid grid-cols-1 gap-x-4 gap-y-6 lg:grid-cols-2">
          <Places
            id="places-servers"
            title={t("Discord servers")}
            href="/dash/guilds"
            more={t("All servers")}
            empty={guilds.length > 0 || reauthorise ? t("The bot is not in any of your servers yet.") : t("You need the Manage Server permission in a Discord server to sell there.")}
            action={{ href: "/dash/guilds", label: t("Add the bot") }}
          >
            {liveGuilds.length > 0 ? <GuildRows guilds={liveGuilds.slice(0, PLACES_SHOWN)} t={t} /> : null}
          </Places>
          <Places
            id="places-websites"
            title={t("Websites")}
            href="/dash/websites"
            more={t("All websites")}
            empty={t("Add a checkout button to your own site, or sell from a product page.")}
            action={{ href: setupHref("/dash/websites", "embed"), label: t("Add a website") }}
          >
            {websites.length > 0 ? <WebsiteRows websites={websites.slice(0, PLACES_SHOWN)} sales={data.websiteSales} t={t} /> : null}
          </Places>
        </div>
      </Section>

      <GuidedSetup
        t={t}
        complete={checklist.complete}
        guilds={liveGuilds.map((guild) => ({ id: guild.id, label: guild.name }))}
        websites={websites.map((website) => ({ id: website.id, label: websiteLabel(website, t) }))}
      />
    </div>
  );
}
