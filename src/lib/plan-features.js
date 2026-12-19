import { PLAN_FIELDS, PLAN_IDS, planCatalog, planOf } from "@/lib/plans";

// What each shared plan (plans.js) gives in quickpay beyond the fee and sales charts. plans.js must stay
// byte-identical with quickshop's copy, so the quickpay-only limits live here, keyed by the same plan ids.
// The server reads these for every check; the pricing page, plan cards and docs render them too.
const LIMITS = Object.freeze({
  BASIC: Object.freeze({
    teamMembers: 0,
    exportSchedules: 0,
    exportRetentionDays: 0,
    webhookHistoryDays: 7,
    checkoutIdentity: false,
  }),
  PRO: Object.freeze({
    teamMembers: 3,
    exportSchedules: 3,
    exportRetentionDays: 30,
    webhookHistoryDays: 30,
    checkoutIdentity: true,
  }),
  NETWORK: Object.freeze({
    teamMembers: 15,
    exportSchedules: 10,
    exportRetentionDays: 90,
    webhookHistoryDays: 90,
    checkoutIdentity: true,
  }),
});

/** The quickpay limits for a plan id, key or user row (a row gives the plan the seller has now, grant included). */
export const quickpayLimits = (value) => LIMITS[planOf(value)];

/** Every plan with its quickpay limits, in plan order, for the pricing page and docs. */
export function quickpayPlanTable(vars) {
  const catalog = planCatalog(vars);
  return PLAN_IDS.map((id) => ({ id, name: catalog[id].name, analyticsDays: catalog[id].analyticsDays, ...LIMITS[id] }));
}

/** The first plan that allows a feature, so an upgrade prompt can name it. */
export function firstPlanWith(test, vars) {
  const catalog = planCatalog(vars);
  const id = PLAN_IDS.find((plan) => test(LIMITS[plan], catalog[plan]));
  return id ? { id, name: catalog[id].name } : null;
}

export { PLAN_FIELDS };
