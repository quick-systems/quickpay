import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getGuildsWithBotState, botInviteUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import GuildList from "@/components/dash/GuildList";
import ReconnectButton from "@/components/dash/ReconnectButton";
import CountUp from "@/components/CountUp";
import { CURRENCIES } from "@/lib/currencies";
import { isLegacyAccount } from "@/lib/fees";
import { keptSales } from "@/lib/sales";
import MigrationNotice from "@/components/dash/MigrationNotice";

export default async function DashOverview() {
  const user = await requireUser();

  const [{ guilds, reauthorise }, websites, salesAgg, latestKept, latestSale] = await Promise.all([
    getGuildsWithBotState(user.id),
    prisma.website.findMany({
      where: { ownerId: user.id },
      orderBy: { domain: "asc" },
      select: { id: true, domain: true, _count: { select: { buttons: true } } },
    }),
    // Refunded sales are excluded: the seller handed that money back, so it is
    // neither earned nor a sale that stood.
    prisma.sale.aggregate({ where: keptSales(user.id), _sum: { amount: true }, _count: true }),
    prisma.sale.findFirst({
      where: keptSales(user.id),
      orderBy: { createdAt: "desc" },
      select: { currency: true },
    }),
    // Only consulted when every sale has been refunded, so the zero total is
    // still labelled in the seller's own currency rather than the fallback.
    prisma.sale.findFirst({
      where: { sellerId: user.id },
      orderBy: { createdAt: "desc" },
      select: { currency: true },
    }),
  ]);

  const earned = Number(salesAgg._sum.amount ?? 0);
  const salesCount = salesAgg._count ?? 0;
  // Most sellers use one currency, so the latest kept sale's currency labels the
  // total. The per-currency breakdown lives on the Sales page.
  const currency = (latestKept?.currency || latestSale?.currency || "USD").toUpperCase();
  const currencyMeta = CURRENCIES.find((c) => c.code === currency) ?? { symbol: currency, symbolBefore: true };
  const withBotCount = guilds.filter((g) => g.botAdded).length;

  const STATS = [
    { label: "EARNED", value: earned, money: true },
    { label: "SALES", value: salesCount },
    { label: "SERVERS", value: withBotCount },
    { label: "WEBSITES", value: websites.length },
  ];

  // Discord sends the user back here after the bot is added, and the guild page
  // is where they actually wanted to end up.
  const returnUrl = `${getBaseUrl()}/dash/guilds/added`;
  const withBot = guilds.filter((guild) => guild.botAdded).length;
  // Invite links are built here so the list can stay a client component.
  const guildsWithInvites = guilds.map((guild) => ({
    ...guild,
    inviteUrl: botInviteUrl(guild.id, returnUrl),
  }));

  return (
    <div className="flex flex-col gap-10">
      {isLegacyAccount(user) && <MigrationNotice />}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">OVERVIEW</p>
          <h1 className="mt-3 text-3xl font-black text-white">Welcome, {user.name}</h1>
        </div>
        {!user.stripeAccountId && (
          <Link
            href="/dash/payouts"
            className="rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
          >
            Connect Stripe
          </Link>
        )}
      </div>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 md:grid-cols-4">
        {STATS.map((stat) => (
          <div key={stat.label} className="bg-[#0d0a12] px-6 py-7 text-center">
            <p className="text-3xl font-black text-white">
              {stat.money && currencyMeta.symbolBefore ? currencyMeta.symbol : null}
              <CountUp value={stat.value} decimals={stat.money ? 2 : 0} />
              {stat.money && !currencyMeta.symbolBefore ? ` ${currencyMeta.symbol}` : null}
            </p>
            <p className="mt-2 font-mono text-[10px] tracking-[0.25em] text-white/40">{stat.label}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Your servers</h2>
            <p className="mt-1 text-sm font-medium text-white/40">
              Servers you can manage. Add the bot to start selling in one.
            </p>
          </div>
          <span className="font-mono text-xs text-white/30">
            {withBot}/{guilds.length} with bot
          </span>
        </div>

        {reauthorise ? (
          <div className="mt-5 rounded-2xl border border-[#b66dff]/40 bg-[#0d0a12] p-6">
            <p className="font-bold text-white">Discord needs permission again</p>
            <p className="mt-2 text-sm font-medium text-white/50">
              We could not read your server list. Signing in again restores it.
            </p>
            <div className="mt-5">
              <ReconnectButton />
            </div>
          </div>
        ) : guilds.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
            <p className="text-sm font-medium text-white/40">
              You do not manage any Discord servers yet.
            </p>
          </div>
        ) : (
          <GuildList guilds={guildsWithInvites} />
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Your websites</h2>
            <p className="mt-1 text-sm font-medium text-white/40">
              Sell from your own site with embedded checkout buttons.
            </p>
          </div>
          <Link
            href="/dash/websites/new"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
          >
            Add website
          </Link>
        </div>

        <div className="mt-5 grid gap-2">
          {websites.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
              <p className="text-sm font-medium text-white/40">No websites yet.</p>
            </div>
          ) : (
            websites.map((website) => (
              <Link
                key={website.id}
                href={`/dash/websites/${website.id}`}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-5 duration-200 hover:border-[#b66dff]/40"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-white">{website.domain}</p>
                  <p className="mt-1 text-xs font-medium text-white/30">
                    {website._count.buttons} checkout button{website._count.buttons === 1 ? "" : "s"}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${
                    website._count.buttons > 0 ? "border-[#b66dff]/40 text-[#b66dff]" : "border-white/10 text-white/40"
                  }`}
                >
                  {website._count.buttons > 0 ? "Live" : "Setup"}
                </span>
              </Link>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
