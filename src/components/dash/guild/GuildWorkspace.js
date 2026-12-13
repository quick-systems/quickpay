"use client";

import Link from "next/link";

import { Badge, Notice } from "@/components/ui/controls";
import { buttonClass, labelClass, surfaceClass } from "@/components/ui/styles";
import { BackLink } from "@/components/dash/ui";
import { TabList, TabPanel, useTabState } from "@/components/dash/Tabs";
import { formatMoney } from "@/lib/currencies";
import ProductsPanel from "@/components/dash/guild/ProductsPanel";
import OrdersPanel from "@/components/dash/guild/OrdersPanel";
import DiscountsPanel from "@/components/dash/guild/DiscountsPanel";
import SubscriptionsPanel from "@/components/dash/guild/SubscriptionsPanel";
import PaymentsCard from "@/components/dash/guild/PaymentsCard";
import GuildNotifications from "@/components/dash/GuildNotifications";
import GuildRegion from "@/components/dash/guild/GuildRegion";
import BotThemeEditor from "@/components/personalise/BotThemeEditor";
import { GuildAvatar } from "@/components/dash/GuildCard";
import CountUp from "@/components/CountUp";

const TABS = [
  { key: "products", label: "Products" },
  { key: "subscriptions", label: "Subscriptions" },
  { key: "orders", label: "Orders" },
  { key: "discounts", label: "Discounts" },
  { key: "design", label: "Bot design" },
  { key: "settings", label: "Settings" },
];

const ATTENTION = new Set(["failed", "waiting_code", "retrying", "over_limit"]);

function PaymentStatus({ payments }) {
  const map = {
    ready: { tone: "success", label: "Taking payments" },
    no_owner: { tone: "warning", label: "No payout account" },
    no_stripe: { tone: "warning", label: "Stripe not connected" },
    stripe_incomplete: { tone: "warning", label: "Stripe setup unfinished" },
  };
  const item = map[payments.state] ?? map.no_owner;
  return (
    <Badge tone={item.tone} dot>
      {item.label}
    </Badge>
  );
}

function SettingsButton({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className={buttonClass("secondary")}>
      {children}
    </button>
  );
}

function PaymentBanner({ payments, onOpenSettings }) {
  if (payments.canAccept) {
    return (
      <Notice
        tone="accent"
        title="You were offered this server's payouts"
        action={<SettingsButton onClick={onOpenSettings}>Review handover</SettingsButton>}
      >
        Nothing changes until you accept.
      </Notice>
    );
  }

  if (payments.state === "ready") return null;

  if (payments.isOwner) {
    const finishing = payments.state === "stripe_incomplete";
    return (
      <Notice
        tone="warning"
        title={finishing ? "Finish Stripe setup to start selling" : "Connect Stripe to start selling"}
        action={
          <Link href="/dash/payouts" className={buttonClass("primary")}>
            {finishing ? "Finish setup" : "Connect Stripe"}
          </Link>
        }
      >
        {finishing
          ? "Stripe still needs a few details before it can accept card payments. Until then /buy tells members the shop is not ready."
          : "Products stay listed here, but /buy cannot take payments until Stripe is connected."}
      </Notice>
    );
  }

  if (payments.state === "no_owner") {
    return payments.canClaim ? (
      <Notice
        tone="warning"
        title="Choose who receives payments"
        action={<SettingsButton onClick={onOpenSettings}>Set up payouts</SettingsButton>}
      >
        No account receives payments for this server yet, so /buy is blocked. As the Discord server owner you can link
        your Stripe account.
      </Notice>
    ) : (
      <Notice tone="warning" title="Payouts are not set up">
        Only the Discord server owner can choose which account receives payments. Until then /buy is blocked. You can
        still prepare products.
      </Notice>
    );
  }

  return (
    <Notice
      tone="warning"
      title="The payout account cannot take payments yet"
      action={payments.canClaim ? <SettingsButton onClick={onOpenSettings}>Review payouts</SettingsButton> : null}
    >
      {payments.owner?.name ? `${payments.owner.name}'s` : "That"} Stripe account is not ready, so /buy is blocked. Only
      that account{payments.canClaim ? " or you, as the Discord server owner," : ""} can change this.
    </Notice>
  );
}

export default function GuildWorkspace({ initialTab, guild, payments, revenue, products, roles, orders, codes, notifications, subscriptions = { products: [], subscribers: [], mrr: [] }, region = { locale: "en", currency: "PLN" } }) {
  const [tab, select] = useTabState(TABS, initialTab);

  const attention = orders.filter((o) => ATTENTION.has(o.status)).length;
  const onSale = products.filter((p) => p.active).length;
  const counts = { products: products.length, subscriptions: subscriptions.products.length, orders: orders.length, discounts: codes.length };
  const sortedRevenue = [...revenue].sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
          <div className="min-w-0">
            <BackLink href="/dash" label="OVERVIEW" />
            <h1 className="mt-2 truncate text-2xl font-black text-white sm:text-3xl">{guild.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <PaymentStatus payments={payments} />
              <Badge>
                {onSale} of {products.length} on sale
              </Badge>
            </div>
          </div>
        </div>
      </div>

      <PaymentBanner payments={payments} onOpenSettings={() => select("settings")} />

      <section
        aria-label="Server numbers"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 md:grid-cols-4"
      >
        <Stat label="REVENUE">
          {sortedRevenue.length === 0
            ? formatMoney(0, region.currency)
            : sortedRevenue.map((r, index) => (
                <span key={r.currency} className={`block ${index > 0 ? "mt-0.5 text-base font-bold text-white/60" : ""}`}>
                  {index === 0 ? <CountUp value={r.amount} currency={r.currency} /> : formatMoney(r.amount, r.currency)}
                </span>
              ))}
        </Stat>
        <Stat label="ORDERS">
          <CountUp value={revenue.reduce((sum, r) => sum + r.count, 0)} />
        </Stat>
        <Stat label="ON SALE">{onSale}</Stat>
        <Stat label="NEEDS ATTENTION" highlight={attention > 0}>
          {attention}
        </Stat>
      </section>

      <div>
        <TabList
          label="Server sections"
          value={tab}
          onSelect={select}
          tabs={TABS.map((item) => ({
            ...item,
            count: counts[item.key],
            alert: item.key === "orders" && attention > 0 ? `${attention} need attention` : null,
          }))}
        />

        <TabPanel key={tab} value={tab} tabKey={tab}>
          {tab === "products" && (
            <ProductsPanel guildId={guild.id} guildName={guild.name} products={products} roles={roles} rolesSynced={guild.rolesSynced} defaultCurrency={region.currency} />
          )}
          {tab === "subscriptions" && (
            <SubscriptionsPanel guildId={guild.id} guildName={guild.name} data={subscriptions} roles={roles} rolesSynced={guild.rolesSynced} defaultCurrency={region.currency} />
          )}
          {tab === "orders" && <OrdersPanel orders={orders} />}
          {tab === "discounts" && <DiscountsPanel guildId={guild.id} initialCodes={codes} />}
          {tab === "design" && <BotThemeEditor guildId={guild.id} />}
          {tab === "settings" && (
            <div className="flex flex-col gap-6">
              <PaymentsCard guildId={guild.id} payments={payments} />
              <GuildRegion guildId={guild.id} locale={region.locale} currency={region.currency} />
              <GuildNotifications
                guildId={guild.id}
                notifyOnSale={notifications.notifyOnSale}
                webhookUrl={notifications.webhookUrl}
                notifications={notifications.notifications}
              />
            </div>
          )}
        </TabPanel>
      </div>
    </div>
  );
}

function Stat({ label, children, highlight = false }) {
  return (
    <div className={`min-w-0 ${surfaceClass} px-5 py-5 sm:px-6`}>
      <p className={labelClass}>{label}</p>
      <div className={`mt-2 break-words text-2xl font-black tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{children}</div>
    </div>
  );
}
