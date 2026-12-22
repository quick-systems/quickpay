"use client";

import Link from "next/link";

import { Badge, Notice } from "@/components/ui/controls";
import { buttonClass, labelClass, surfaceClass } from "@/components/ui/styles";
import { BackLink } from "@/components/dash/ui";
import { TabList, TabPanel, useTabState } from "@/components/dash/Tabs";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";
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
import SubscriptionSetup from "@/components/dash/setup/SubscriptionSetup";
import DiscountSetup from "@/components/dash/setup/DiscountSetup";
import { useSetup } from "@/components/dash/setup/useSetup";

const TABS = [
  { key: "products", label: msg("Products") },
  { key: "subscriptions", label: msg("Subscriptions") },
  { key: "orders", label: msg("Orders") },
  { key: "discounts", label: msg("Discounts") },
  { key: "design", label: msg("Bot design") },
  { key: "settings", label: msg("Settings") },
];

const ATTENTION = new Set(["failed", "waiting_code", "retrying", "over_limit"]);

const PAYMENT_STATUS = {
  ready: { tone: "success", label: msg("Taking payments") },
  no_owner: { tone: "warning", label: msg("No payout account") },
  no_stripe: { tone: "warning", label: msg("Stripe not connected") },
  stripe_incomplete: { tone: "warning", label: msg("Stripe setup unfinished") },
};

function PaymentStatus({ payments }) {
  const t = useT();
  const item = PAYMENT_STATUS[payments.state] ?? PAYMENT_STATUS.no_owner;
  return (
    <Badge tone={item.tone} dot>
      {t(item.label)}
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
  const t = useT();
  if (payments.canAccept) {
    return (
      <Notice
        tone="accent"
        title={t("You were offered this server's payouts")}
        action={<SettingsButton onClick={onOpenSettings}>{t("Review handover")}</SettingsButton>}
      >
        {t("Nothing changes until you accept.")}
      </Notice>
    );
  }

  if (payments.state === "ready") return null;

  if (payments.isOwner) {
    const finishing = payments.state === "stripe_incomplete";
    return (
      <Notice
        tone="warning"
        title={finishing ? t("Finish Stripe setup to start selling") : t("Connect Stripe to start selling")}
        action={
          <Link href="/dash/payouts" className={buttonClass("primary")}>
            {finishing ? t("Finish setup") : t("Connect Stripe")}
          </Link>
        }
      >
        {finishing
          ? t("Stripe still needs a few details before it can accept card payments. Until then /buy tells members the shop is not ready.")
          : t("Products stay listed here, but /buy cannot take payments until Stripe is connected.")}
      </Notice>
    );
  }

  if (payments.state === "no_owner") {
    return payments.canClaim ? (
      <Notice
        tone="warning"
        title={t("Choose who receives payments")}
        action={<SettingsButton onClick={onOpenSettings}>{t("Set up payouts")}</SettingsButton>}
      >
        {t("No account receives payments for this server yet, so /buy is blocked. As the Discord server owner you can link your Stripe account.")}
      </Notice>
    ) : (
      <Notice tone="warning" title={t("Payouts are not set up")}>
        {t("Only the Discord server owner can choose which account receives payments. Until then /buy is blocked. You can still prepare products.")}
      </Notice>
    );
  }

  return (
    <Notice
      tone="warning"
      title={t("The payout account cannot take payments yet")}
      action={payments.canClaim ? <SettingsButton onClick={onOpenSettings}>{t("Review payouts")}</SettingsButton> : null}
    >
      {payments.owner?.name
        ? payments.canClaim
          ? t("{name}'s Stripe account is not ready, so /buy is blocked. Only that account or you, as the Discord server owner, can change this.", { name: payments.owner.name })
          : t("{name}'s Stripe account is not ready, so /buy is blocked. Only that account can change this.", { name: payments.owner.name })
        : payments.canClaim
          ? t("That Stripe account is not ready, so /buy is blocked. Only that account or you, as the Discord server owner, can change this.")
          : t("That Stripe account is not ready, so /buy is blocked. Only that account can change this.")}
    </Notice>
  );
}

export default function GuildWorkspace({ initialTab, guild, payments, revenue, products, roles, orders, codes, notifications, subscriptions = { products: [], subscribers: [], mrr: [] }, region = { locale: "en", currency: "PLN" }, promotions = null, automations = false }) {
  const t = useT();
  const [tab, select] = useTabState(TABS, initialTab);
  const subscriptionSetup = useSetup("subscription");
  const discountSetup = useSetup("discount");
  const finishSetup = (setup, key) => (finished) => {
    setup.close();
    if (finished) select(key);
  };

  const attention = orders.filter((o) => ATTENTION.has(o.status)).length;
  const onSale = products.filter((p) => p.active).length;
  const counts = { products: products.length, subscriptions: subscriptions.products.length, orders: orders.length, discounts: codes.length };
  // The products a discount code can be limited to, in the shape the code forms share with websites.
  const codeProducts = products.map((product) => ({ id: product.id, name: product.name, price: Number(product.price), currency: product.currency }));
  const sortedRevenue = [...revenue].sort((a, b) => b.count - a.count || b.amount - a.amount || a.currency.localeCompare(b.currency));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <GuildAvatar name={guild.name} icon={guild.icon} size="lg" />
          <div className="min-w-0">
            <BackLink href="/dash" label={t("OVERVIEW")} />
            <h1 className="mt-2 truncate text-2xl font-semibold text-white sm:text-3xl">{guild.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <PaymentStatus payments={payments} />
              <Badge>{t("{onSale} of {total} on sale", { onSale, total: products.length })}</Badge>
            </div>
          </div>
        </div>
      </div>

      <PaymentBanner payments={payments} onOpenSettings={() => select("settings")} />

      <section
        aria-label={t("Server numbers")}
        className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4"
      >
        <Stat label={t("REVENUE")}>
          {sortedRevenue.length === 0
            ? t.money(0, region.currency)
            : sortedRevenue.map((r, index) => (
                <span key={r.currency} className={`block ${index > 0 ? "mt-0.5 text-base font-semibold text-white/60" : ""}`}>
                  {index === 0 ? <CountUp value={r.amount} currency={r.currency} /> : t.money(r.amount, r.currency)}
                </span>
              ))}
        </Stat>
        <Stat label={t("ORDERS")}>
          <CountUp value={revenue.reduce((sum, r) => sum + r.count, 0)} />
        </Stat>
        <Stat label={t("ON SALE")}>{onSale}</Stat>
        <Stat label={t("NEEDS ATTENTION")} highlight={attention > 0}>
          {attention}
        </Stat>
      </section>

      <div>
        <TabList
          label={t("Server sections")}
          value={tab}
          onSelect={select}
          tabs={TABS.map((item) => ({
            ...item,
            label: t(item.label),
            count: counts[item.key],
            alert: item.key === "orders" && attention > 0 ? t.n(attention, "{count} need attention", "{count} need attention") : null,
          }))}
        />

        <TabPanel key={tab} value={tab} tabKey={tab}>
          {tab === "products" && (
            <ProductsPanel guildId={guild.id} guildName={guild.name} products={products} roles={roles} rolesSynced={guild.rolesSynced} defaultCurrency={region.currency} locale={region.locale} />
          )}
          {tab === "subscriptions" && (
            <SubscriptionsPanel guildId={guild.id} guildName={guild.name} data={subscriptions} roles={roles} rolesSynced={guild.rolesSynced} defaultCurrency={region.currency} />
          )}
          {tab === "orders" && <OrdersPanel orders={orders} />}
          {tab === "discounts" && <DiscountsPanel initialCodes={codes} products={codeProducts} promotions={promotions} defaultCurrency={region.currency} />}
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
                automations={automations}
              />
            </div>
          )}
        </TabPanel>
      </div>

      {subscriptionSetup.open && (
        <SubscriptionSetup
          guild={guild}
          roles={roles}
          rolesSynced={guild.rolesSynced}
          defaultCurrency={region.currency}
          paymentsReady={payments.state === "ready"}
          onClose={finishSetup(subscriptionSetup, "subscriptions")}
        />
      )}
      {discountSetup.open && !subscriptionSetup.open && (
        <DiscountSetup
          place={{ kind: "discord", id: guild.id, name: guild.name, currency: region.currency, buttons: codeProducts, promotions }}
          onClose={finishSetup(discountSetup, "discounts")}
        />
      )}
    </div>
  );
}

function Stat({ label, children, highlight = false }) {
  return (
    <div className={`min-w-0 rounded-qp-panel ${surfaceClass} px-4 py-4 sm:px-5`}>
      <p className={labelClass}>{label}</p>
      <div className={`mt-2 break-words text-2xl font-semibold tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{children}</div>
    </div>
  );
}
