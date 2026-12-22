import { featureCheck } from "@/lib/plan-features";

// Which plan features a discount code needs, for websites and Discord servers alike. A basic code (percent off,
// with an optional last day and an optional use limit) is on every plan. Taking a fixed amount off and limiting a
// code to chosen products are "advancedCoupons"; a start date is "scheduledPromotions".
//
// Only what a request adds counts, never what a code already has: a seller back on Free keeps every code, edits
// or narrows what is there, turns codes off and on, and clears a start date or product list, and buyers keep using
// them. Turning a percent code into an amount code, scoping it to products it did not cover, or giving it a new
// start date is new, so it needs the plan.

const sameTime = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

/** The features `data` (validated by codeInput) needs on top of `current`, the stored code when editing. */
export function promotionFeatures(data, current = null) {
  const needs = [];
  const kind = data.kind ?? current?.kind ?? "percent";
  if (kind === "amount" && current?.kind !== "amount") needs.push("advancedCoupons");

  if (Array.isArray(data.productIds) && data.productIds.length > 0) {
    const before = current?.productIds ?? [];
    const widened = before.length === 0 || data.productIds.some((id) => !before.includes(id));
    if (widened && !needs.includes("advancedCoupons")) needs.push("advancedCoupons");
  }

  if (data.startsAt && !sameTime(data.startsAt, current?.startsAt ?? null)) needs.push("scheduledPromotions");
  return needs;
}

/** The first plan check the change fails, with its message and upgrade, or null when the seller's plan allows it. */
export function promotionPlanCheck(seller, data, current = null) {
  for (const feature of promotionFeatures(data, current)) {
    const check = featureCheck(seller, feature);
    if (!check.allowed) return { ...check, feature };
  }
  return null;
}

/** What the dashboard needs to know to show or lock the advanced fields. */
export function promotionAccess(seller) {
  return {
    advancedCoupons: featureCheck(seller, "advancedCoupons"),
    scheduledPromotions: featureCheck(seller, "scheduledPromotions"),
  };
}
