import { formatPercent, planCatalog } from "@/lib/plans";

export const PLAN_ORDER = ["BASIC", "PRO", "NETWORK"];

const shopsLine = (plan) => (plan.maxShops == null ? "unlimited shops" : `up to ${plan.maxShops} shops`);

/** What each plan gives, in quickpay first and then in quickshop, where the same plan applies. */
export function planCards(catalog = planCatalog()) {
  return PLAN_ORDER.map((id) => {
    const plan = catalog[id];
    const quickshop = [shopsLine(plan), `${plan.analyticsDays} days of sales history`];
    if (plan.proThemes) quickshop.push("Pro themes");
    if (plan.customDomain) quickshop.push("a custom domain");
    return {
      id,
      key: plan.key,
      name: plan.name,
      feePercent: plan.feePercent,
      feeLabel: plan.feePercent === 0 ? "No platform fee" : `${formatPercent(plan.feePercent)} platform fee per sale`,
      prices: plan.prices,
      quickshop: `In quickshop: ${quickshop.join(", ").replace(/, ([^,]*)$/, " and $1")}`,
      prioritySupport: plan.prioritySupport,
    };
  });
}
