"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { Badge, Notice } from "@/components/ui/controls";
import { formatMoney } from "@/lib/currencies";
import ProductsPanel from "@/components/dash/guild/ProductsPanel";
import OrdersPanel from "@/components/dash/guild/OrdersPanel";
import DiscountsPanel from "@/components/dash/guild/DiscountsPanel";
import PaymentsCard from "@/components/dash/guild/PaymentsCard";
import GuildNotifications from "@/components/dash/GuildNotifications";
import GuildRegion from "@/components/dash/guild/GuildRegion";
import BotThemeEditor from "@/components/personalise/BotThemeEditor";
import { GuildAvatar } from "@/components/dash/GuildCard";
import CountUp from "@/components/CountUp";

const TABS = [
  { key: "products", label: "Products" },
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
    <Badge tone={item.tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${item.tone === "success" ? "bg-emerald-300" : "bg-amber-300"}`} />
      {item.label}
    </Badge>
  );
}

function SettingsButton({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex cursor-pointer rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-bold text-white/80 transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white"
    >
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
          <Link
            href="/dash/payouts"
            className="inline-flex rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white transition-colors duration-200 hover:bg-[#7a2bcc]"
          >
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

export default function GuildWorkspace({ initialTab, guild, payments, revenue, products, roles, orders, codes, notifications, region = { locale: "en", currency: "PLN" } }) {
  const [tab, setTab] = useState(TABS.some((t) => t.key === initialTab) ? initialTab : "products");

  const select = useCallback((key) => {
    setTab(key);
    const url = new URL(window.location.href);
    if (key === "products") url.searchParams.delete("tab");
    else url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url);
  }, []);

  const attention = orders.filter((o) => ATTENTION.has(o.status)).length;
  const onSale = products.filter((p) => p.active).length;
  const counts = { products: products.length, orders: orders.length, discounts: codes.length };
  const sortedRevenue = [...revenue].sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));

  const onKeyDown = (event) => {
    const index = TABS.findIndex((t) => t.key === tab);
    let next = null;
    if (event.key === "ArrowRight") next = TABS[(index + 1) % TABS.length].key;
    if (event.key === "ArrowLeft") next = TABS[(index - 1 + TABS.length) % TABS.length].key;
    if (event.key === "Home") next = TABS[0].key;
    if (event.key === "End") next = TABS[TABS.length - 1].key;
    if (!next) return;
    event.preventDefault();
    select(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
          <div className="min-w-0">
            <Link
              href="/dash"
              className="inline-flex items-center gap-1.5 rounded font-mono text-xs tracking-[0.2em] text-[#b66dff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
            >
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              SERVERS
            </Link>
            <h1 className="mt-1 truncate text-2xl font-black text-white">{guild.name}</h1>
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
        <div
          role="tablist"
          aria-label="Server sections"
          onKeyDown={onKeyDown}
          className="qp-scroll flex gap-1 overflow-x-auto border-b border-white/10"
        >
          {TABS.map((item) => {
            const active = tab === item.key;
            const count = counts[item.key];
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={`tab-${item.key}`}
                aria-selected={active}
                aria-controls={`panel-${item.key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => select(item.key)}
                className={`relative -mb-px flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-t-lg border-b-2 px-4 py-3 text-sm font-bold outline-none transition-colors duration-200 focus-visible:bg-white/5 focus-visible:text-white ${
                  active ? "border-[#b66dff] text-white" : "border-transparent text-white/45 hover:text-white/80"
                }`}
              >
                {item.label}
                {typeof count === "number" && count > 0 && (
                  <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/50">{count}</span>
                )}
                {item.key === "orders" && attention > 0 && (
                  <span className="h-2 w-2 rounded-full bg-amber-300" aria-label={`${attention} need attention`} />
                )}
              </button>
            );
          })}
        </div>

        <div key={tab} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="qp-dash-enter pt-6">
          {tab === "products" && (
            <ProductsPanel guildId={guild.id} guildName={guild.name} products={products} roles={roles} rolesSynced={guild.rolesSynced} defaultCurrency={region.currency} />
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
        </div>
      </div>
    </div>
  );
}

function Stat({ label, children, highlight = false }) {
  return (
    <div className="min-w-0 bg-[#0d0a12] px-5 py-5">
      <p className="font-mono text-[10px] tracking-[0.25em] text-white/45">{label}</p>
      <div className={`mt-2 break-words text-2xl font-black tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{children}</div>
    </div>
  );
}
