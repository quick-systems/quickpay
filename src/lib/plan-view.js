import { englishT } from "@/lib/i18n";
import { planCatalog, planName, planOf, redundantSubscription } from "@/lib/plans";
import { quickpayLimits } from "@/lib/plan-features";

export const PLAN_ORDER = ["BASIC", "PRO", "NETWORK"];

const shopsLine = (plan, t) =>
  plan.maxShops == null ? t("unlimited shops") : t.n(plan.maxShops, "up to {count} shops", "up to {count} shops");

const listText = (items, t) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${t("and")} ${items[items.length - 1]}`);

/** What each plan gives, in quickpay first and then in quickshop, where the same plan applies. */
export function planCards(catalog = planCatalog(), t = englishT) {
  return PLAN_ORDER.map((id) => {
    const plan = catalog[id];
    // Charts only: sales, orders and exports are kept and shown in full on every plan.
    const charts = t.n(plan.analyticsDays, "{count} days of sales charts", "{count} days of sales charts");
    // quickpay-only limits (plan-features.js), the same values the server checks.
    const qp = quickpayLimits(id);
    const places =
      qp.discordServers == null
        ? t("unlimited Discord servers and websites")
        : t("{servers} and {websites}", {
            servers: t.n(qp.discordServers, "{count} Discord server", "{count} Discord servers"),
            websites: t.n(qp.websites, "{count} website", "{count} websites"),
          });
    const products =
      qp.activeProducts == null ? t("unlimited active products") : t.n(qp.activeProducts, "{count} active product", "{count} active products");
    const quickpay = [places, products, charts];
    if (qp.teamMembers) quickpay.push(t.n(qp.teamMembers, "{count} team member", "{count} team members"));
    if (qp.exportSchedules) quickpay.push(t.n(qp.exportSchedules, "{count} scheduled export", "{count} scheduled exports"));
    if (qp.checkoutIdentity) quickpay.push(t("a checkout name and logo per website"));
    if (qp.features.affiliates) quickpay.push(t("affiliates, scheduled promotions and automations"));
    if (qp.features.apiAccess) quickpay.push(t("API keys and several webhook endpoints per website"));
    quickpay.push(t.n(qp.webhookHistoryDays, "{count} days of webhook history", "{count} days of webhook history"));
    const quickshop = [shopsLine(plan, t), charts];
    if (plan.proThemes) quickshop.push(t("Pro themes"));
    if (plan.customDomain) quickshop.push(t("a custom domain"));
    return {
      id,
      key: plan.key,
      name: plan.name,
      feePercent: plan.feePercent,
      feeLabel: plan.feePercent === 0 ? t("No platform fee") : t("{percent} platform fee per sale", { percent: t.percent(plan.feePercent) }),
      prices: plan.prices,
      quickpay: t("In quickpay: {list}", { list: listText(quickpay, t) }),
      quickshop: t("In quickshop: {list}", { list: listText(quickshop, t) }),
      prioritySupport: plan.prioritySupport,
      limits: {
        shops: plan.maxShops,
        historyDays: plan.analyticsDays,
        proThemes: plan.proThemes,
        customDomain: plan.customDomain,
        teamMembers: qp.teamMembers,
        exportSchedules: qp.exportSchedules,
        exportRetentionDays: qp.exportRetentionDays,
        webhookHistoryDays: qp.webhookHistoryDays,
        checkoutIdentity: qp.checkoutIdentity,
        discordServers: qp.discordServers,
        websites: qp.websites,
        activeProducts: qp.activeProducts,
        webhookEndpoints: qp.webhookEndpoints,
        apiKeys: qp.apiKeys,
        features: { ...plan.features },
      },
    };
  });
}

const planDate = (value, t) => t.date(value, { dateStyle: "long", timeZone: "UTC" });

/** "Network, granted", or "Network, granted until 31 December 2026" when the grant ends. */
export function grantLabelText(grant, t = englishT) {
  if (!grant) return null;
  const plan = planName(grant.plan);
  return grant.until ? t("{plan}, granted until {date}", { plan, date: planDate(grant.until, t) }) : t("{plan}, granted", { plan });
}

/** "Network", or "Network, granted, no end date" (or "until" a day) when a grant covers the plan. */
export function planLabelText({ plan, granted, grant }, t = englishT) {
  if (!granted) return planName(plan);
  if (!grant) return t("{plan}, granted", { plan: planName(plan) });
  return grant.until
    ? t("{plan}, granted until {date}", { plan: planName(plan), date: planDate(grant.until, t) })
    : t("{plan}, granted, no end date", { plan: planName(plan) });
}

/** One notice for the account page about a grant, or null without one. Takes planStatus() and cancelAt when the subscription is set to end. */
export function grantNoticeText({ subscribed, grant, granted, cancelAt = null }, t = englishT) {
  if (!grant) return null;
  const plan = planName(grant.plan);
  const date = grant.until ? planDate(grant.until, t) : null;
  if (!granted) {
    return date
      ? t("{plan} is also granted to your account until {date}, so you keep it if the subscription ends.", { plan, date })
      : t("{plan} is also granted to your account, so you keep it if the subscription ends.", { plan });
  }
  const base = date
    ? t("{plan} is granted to your account until {date}.", { plan, date })
    : t("{plan} is granted to your account with no end date.", { plan });
  const paid = planOf(subscribed);
  if (paid === "BASIC") return base;
  const sub = planName(paid);
  if (redundantSubscription({ subscribed, grant })) {
    return cancelAt
      ? `${base} ${t("Your {plan} subscription ends on {date} and is not billed again.", { plan: sub, date: planDate(cancelAt, t) })}`
      : `${base} ${t("Your {plan} subscription is still billed every month, although the grant already covers it. Cancel it to stop paying.", { plan: sub })}`;
  }
  return paid === planOf(grant.plan)
    ? `${base} ${t("Your {plan} subscription keeps it after the grant ends.", { plan: sub })}`
    : `${base} ${t("You also pay for {plan}, which applies again when the grant ends.", { plan: sub })}`;
}
