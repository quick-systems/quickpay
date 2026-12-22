import { featureCheck } from "@/lib/plan-features";

/** What the website product list may offer this seller, with the plan that unlocks what it may not. */
export function productFeaturesFor(seller) {
  const products = featureCheck(seller, "advancedProducts");
  const analytics = featureCheck(seller, "advancedAnalytics");
  return {
    advancedProducts: products.allowed,
    advancedAnalytics: analytics.allowed,
    upgrade: products.upgrade?.name ?? null,
    analyticsUpgrade: analytics.upgrade?.name ?? null,
  };
}
