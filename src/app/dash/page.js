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
import { DailyBars, Empty, MoneyLines, PageHeader, Section, TrendPill, buttonClass, labelClass, linkButtonClass, panelClass, textLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getT();
  return { title: t("Dashboard") };
}

const SERIES_CAP = 5000;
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

function PaymentsTable({ sales, now, t }) {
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
    <div className={`${panelClass} overflow-hidden`}>
      <table className="w-full table-fixed text-sm">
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
                    <span className="block truncate font-medium text-white">{sale.itemName}</span>
                    <span className="block truncate text-xs text-white/45">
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
                <td className="hidden px-3 py-3 text-xs text-white/50 sm:table-cell">
                  <time dateTime={sale.createdAt.toISOString()}>{t.relative(sale.createdAt, now)}</time>
                </td>
                <td className="w-28 px-4 py-3 text-right sm:w-32 sm:px-5">
                  <span className={`font-mono text-sm font-medium tabular-nums ${sale.refundedAt ? "text-white/40 line-through" : "text-white"}`}>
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

function MoneyPanel({ data, primary, days, period, allTime, totalSales, places, t }) {
  const best = days.reduce((top, day) => (day.amount > (top?.amount ?? 0) ? day : top), null);
  const others = period.slice(1).filter((line) => line.amount > 0 || line.previousAmount > 0);
  const average = primary?.count > 0 ? primary.amount / primary.count : null;
  const facts = [
    { label: t("Payments"), value: <CountUp value={data.countNow} />, hint: t.n(data.countBefore, "{count} in the 30 days before", "{count} in the 30 days before") },
    { label: t("Average sale"), value: average ? t.money(average, primary.currency) : "-" },
    { label: t("All time"), value: <MoneyLines lines={allTime} t={t} />, hint: t.n(totalSales, "{count} payment kept", "{count} payments kept") },
    {
      label: t("Selling in"),
      value: places.total,
      hint: `${t.n(places.servers, "{count} server", "{count} servers")}, ${t.n(places.websites, "{count} website", "{count} websites")}`,
    },
  ];

  return (
    <section aria-labelledby="money-title" className={`qp-dash-enter ${panelClass} flex flex-col`}>
      <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-6">
        <div className="min-w-0">
          <h2 id="money-title" className={labelClass}>
            {t("Earned in the last {days} days", { days: TREND_DAYS })}
          </h2>
          <p className="mt-2 font-mono text-4xl font-medium tracking-tight text-white tabular-nums sm:text-5xl">
            {primary ? <CountUp value={primary.amount} currency={primary.currency} /> : t.money(0, "EUR")}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {primary && <TrendPill trend={primary.trend} t={t} />}
            {others.map((line) => (
              <span key={line.currency} className="font-mono text-xs text-white/55 tabular-nums">
                + {t.money(line.amount, line.currency)}
              </span>
            ))}
          </div>
        </div>
        {best && (
          <div className="text-right">
            <p className={labelClass}>{t("Best day")}</p>
            <p className="mt-1 font-mono text-sm font-medium text-white tabular-nums">{t.money(best.amount, primary.currency)}</p>
            <p className="text-xs text-white/45">{t.date(`${best.date}T00:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" })}</p>
          </div>
        )}
      </div>

      <div className="px-4 sm:px-6">
        {days.some((day) => day.count > 0) ? (
          <>
            <DailyBars days={days} currency={primary.currency} label={t("Daily revenue in {currency} over the last {days} days", { currency: primary.currency, days: TREND_DAYS })} t={t} />
            <div className="mt-1.5 flex justify-between text-[11px] text-white/35">
              <span>{t("{days} days ago", { days: TREND_DAYS })}</span>
              <span>{t("Today")}</span>
            </div>
          </>
        ) : (
          <p className="rounded-qp-control bg-white/[0.03] px-4 py-6 text-center text-sm text-white/45">
            {t("No sales in the last {days} days yet. The chart fills in as payments arrive.", { days: TREND_DAYS })}
          </p>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 border-t border-qp-line sm:grid-cols-4">
        {facts.map((fact, index) => (
          <div key={fact.label} className={`min-w-0 px-4 py-3.5 sm:px-6 ${index % 2 ? "border-l border-qp-line" : ""} ${index > 1 ? "border-t border-qp-line sm:border-t-0" : ""} ${index === 2 ? "sm:border-l" : ""}`}>
            <dt className={labelClass}>{fact.label}</dt>
            <dd className="mt-1 break-words font-mono text-base font-medium text-white tabular-nums">{fact.value}</dd>
            {fact.hint && <dd className="mt-0.5 text-xs text-white/40">{fact.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

function NextUp({ items, t }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="next-title" className={`qp-dash-enter ${panelClass} overflow-hidden`}>
      <h2 id="next-title" className="border-b border-qp-line px-4 py-3 text-sm font-semibold text-white sm:px-5">
        {t("Next up")}
      </h2>
      <ul className="divide-y divide-white/[0.05]">
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-3 px-4 py-4 sm:px-5">
            <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.tone === "warning" ? "bg-amber-300" : "bg-qp-accent"}`} />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
              <div>
                <p className="text-sm font-medium text-white">{item.title}</p>
                <p className="mt-0.5 text-xs text-white/50">{item.text}</p>
              </div>
              <Link href={item.href} className={buttonClass(item.tone === "warning" ? "primary" : "secondary", "sm")}>
                {item.action}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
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
  const [tipButtons, tipProducts, codes, affiliates, subscriptionProducts] = await Promise.all([
    prisma.checkoutButton.count({ where: { website: { ownerId: user.id }, tipSettings: { not: null } } }),
    prisma.guildProduct.count({ where: { guild: { ownerId: user.id }, tipSettings: { not: null } } }),
    prisma.discountCode.count({ where: { OR: [{ website: { ownerId: user.id } }, { guild: { ownerId: user.id } }] } }),
    prisma.affiliate.count({ where: { sellerId: user.id } }),
    prisma.roleSubscriptionProduct.count({ where: { guild: { ownerId: user.id } } }),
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

  const liveGuilds = guilds.filter((guild) => guild.botAdded);
  const places = { servers: withBot, websites: websites.length, total: withBot + websites.length };
  const discountTarget = websites[0] ? `/dash/websites/${websites[0].id}` : liveGuild ? `/dash/guilds/${liveGuild.id}` : null;
  const ideas = [
    tipButtons + tipProducts === 0 && {
      key: "tips",
      title: t("Take tips with a goal bar"),
      text: t("Pay what you want with stream alerts, set up in one go."),
      href: setupHref("/dash/tips", "tips"),
      action: t("Set up"),
    },
    liveGuild && subscriptionProducts === 0 && {
      key: "subscription",
      title: t("Sell a role subscription"),
      text: t("Monthly income from members of {server}.", { server: liveGuild.name }),
      href: setupHref(`/dash/guilds/${liveGuild.id}`, "subscription", { tab: "subscriptions" }),
      action: t("Set up"),
    },
    !livePage && {
      key: "page",
      title: t("Publish a product page"),
      text: t("A link and QR code you can share anywhere."),
      href: setupHref("/dash/websites", "page"),
      action: t("Set up"),
    },
    discountTarget && codes === 0 && {
      key: "discount",
      title: t("Run a launch discount"),
      text: t("A code with a limit and a last day."),
      href: setupHref(discountTarget, "discount", { tab: "discounts" }),
      action: t("Set up"),
    },
    affiliates === 0 && totalSales > 0 && {
      key: "affiliate",
      title: t("Invite an affiliate"),
      text: t("Partners bring buyers with a link and a code."),
      href: setupHref("/dash/affiliates", "affiliate"),
      action: t("Set up"),
    },
  ].filter(Boolean);
  const nextUp = [
    data.attentionCount > 0 && {
      key: "attention",
      tone: "warning",
      title: t.n(data.attentionCount, "{count} Discord order needs attention", "{count} Discord orders need attention"),
      text: single ? t("The bot could not deliver it yet. Retry, or add codes if a product ran out.") : t("The bot could not deliver them yet. Retry, or add codes if a product ran out."),
      href: "/dash/sales?status=attention",
      action: single ? t("Review it") : t("Review them"),
    },
    ...(checklist.complete ? ideas.slice(0, 3) : []),
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={firstName ? t("Welcome back, {name}", { name: firstName }) : t("Welcome back")}
        description={
          totalSales > 0
            ? t("Your numbers for the last {days} days, compared with the {days} days before.", { days: TREND_DAYS })
            : t("Set up payouts and a place to sell, and your numbers show up here.")
        }
        actions={
          <>
            <Link href="/dash/payouts" className={linkButtonClass}>
              {user.stripeAccountId ? t("Payouts") : t("Connect Stripe")}
            </Link>
            {totalSales > 0 && (
              <Link href="/dash/sales" className={linkButtonClass}>
                {t("All sales")}
              </Link>
            )}
          </>
        }
      />

      {isLegacyAccount(user) && <MigrationNotice />}

      <SetupChecklist checklist={checklist} items={checklistItems} />

      <div className={`grid grid-cols-1 gap-4 sm:gap-6 ${nextUp.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <MoneyPanel data={data} primary={data.primary} days={data.days} period={data.period} allTime={data.allTime} totalSales={totalSales} places={places} t={t} />
          <Section
            id="recent"
            title={t("Latest payments")}
            action={
              data.recent.length > 0 && (
                <Link href="/dash/sales" className={`text-sm ${textLinkClass}`}>
                  {t("View all")}
                </Link>
              )
            }
          >
            <PaymentsTable sales={data.recent} now={data.now} t={t} />
          </Section>
        </div>

        {nextUp.length > 0 && (
          <aside aria-label={t("Next actions")} className="min-w-0 lg:self-start">
            <NextUp items={nextUp} t={t} />
          </aside>
        )}
      </div>

      <GuidedSetup
        t={t}
        complete={checklist.complete}
        guilds={liveGuilds.map((guild) => ({ id: guild.id, label: guild.name }))}
        websites={websites.map((website) => ({ id: website.id, label: websiteLabel(website, t) }))}
      />

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-2">
        <Section
          id="servers"
          title={t("Your servers")}
          action={guilds.length > 0 && <span className="text-xs text-white/45">{t("{live}/{total} with bot", { live: withBot, total: guilds.length })}</span>}
        >
          {reauthorise ? (
            <Notice tone="accent" title={t("Discord needs permission again")} action={<ReconnectButton />}>
              {t("We could not read your server list. Signing in again restores it.")}
            </Notice>
          ) : guilds.length === 0 ? (
            <Empty title={t("No servers to manage")}>{t("You need the Manage Server permission in a Discord server to sell there.")}</Empty>
          ) : (
            <GuildList guilds={guildsWithInvites} limit={PLACES_SHOWN} />
          )}
        </Section>
        <Section
          id="websites"
          title={t("Your websites")}
          action={
            <Link href={setupHref("/dash/websites", "embed")} className={`text-sm ${textLinkClass}`}>
              {t("Add website")}
            </Link>
          }
        >
          {websites.length === 0 ? (
            <Empty title={t("No websites yet")}>{t("Add a domain, create a checkout button, then paste one snippet into your page.")}</Empty>
          ) : (
            <div className={`${panelClass} overflow-hidden`}>
              <ul className="divide-y divide-white/[0.05]">
                {websites.slice(0, PLACES_SHOWN).map((website) => {
                  const live = website._count.buttons > 0;
                  const sold = data.websiteSales.get(website.id) ?? 0;
                  return (
                    <li key={website.id}>
                      <Link
                        href={`/dash/websites/${website.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 outline-none transition-colors duration-150 hover:bg-white/[0.025] focus-visible:bg-white/[0.04]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-white">{websiteLabel(website, t)}</span>
                          <span className="block truncate text-xs text-white/45">
                            {t.n(website._count.buttons, "{count} button", "{count} buttons")}
                            <span aria-hidden="true"> · </span>
                            {t.n(sold, "{count} sale", "{count} sales")}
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
              {websites.length > PLACES_SHOWN && (
                <Link
                  href="/dash/websites"
                  className="flex items-center justify-between border-t border-qp-line px-4 py-3 text-sm text-white/60 outline-none transition-colors duration-150 hover:bg-white/[0.025] hover:text-white focus-visible:bg-white/[0.04]"
                >
                  {t("View all {count} websites", { count: websites.length })}
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="m6 4 4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              )}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
