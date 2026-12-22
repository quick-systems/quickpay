import { msg } from "@/lib/i18n";
import { PLAN_FIELDS, PLAN_IDS, canAddResource, planAllows, planCatalog, planForFeature, planForLimit, planLimit, planOf } from "@/lib/plans";

// What each shared plan (plans.js) gives in quickpay. plans.js holds the contract both apps share (resource
// limits and feature switches) and must stay byte-identical with quickshop's copy; the quickpay-only numbers
// live here, keyed by the same plan ids. The server reads these for every check, and the pricing page, plan
// cards, usage page and docs render them, so nothing is advertised that the server does not enforce.
const EXTRA = Object.freeze({
  BASIC: Object.freeze({
    exportSchedules: 0,
    exportRetentionDays: 0,
    webhookHistoryDays: 7,
    // Signed webhook endpoints per website. Free and Pro have the one endpoint every website gets.
    webhookEndpoints: 1,
    apiKeys: 0,
  }),
  PRO: Object.freeze({
    exportSchedules: 3,
    exportRetentionDays: 30,
    webhookHistoryDays: 30,
    webhookEndpoints: 1,
    apiKeys: 0,
  }),
  NETWORK: Object.freeze({
    exportSchedules: 10,
    exportRetentionDays: 90,
    webhookHistoryDays: 90,
    webhookEndpoints: 5,
    apiKeys: 10,
  }),
});

function limitsFor(id) {
  const plan = planCatalog()[id];
  return Object.freeze({
    ...EXTRA[id],
    teamMembers: planLimit(id, "teamMembers"),
    discordServers: planLimit(id, "discordServers"),
    websites: planLimit(id, "websites"),
    activeProducts: planLimit(id, "activeProducts"),
    // A name, logo and note on the website's Stripe checkout: the shared "branding" feature.
    checkoutIdentity: plan.features.branding,
    features: plan.features,
  });
}

const LIMITS = Object.freeze(Object.fromEntries(PLAN_IDS.map((id) => [id, limitsFor(id)])));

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

const planRef = (id) => (id ? { id, key: planCatalog()[id].key, name: planCatalog()[id].name } : null);

/** Thrown by the gate helpers; routes turn it into a 403 with an upgrade hint. */
export class PlanLimitError extends Error {
  constructor(message, { code, upgrade = null, limit = null, used = null } = {}) {
    super(message);
    this.name = "PlanLimitError";
    this.code = code;
    this.upgrade = upgrade;
    this.limit = limit;
    this.used = used;
  }
}

// Messages are whole sentences with {placeholders} so the dashboard can translate them by pattern
// (src/content/i18n/pl/api.js); the resource and feature names are translated as their own entries.
const RESOURCE_NAMES = Object.freeze({
  shops: "Shops",
  discordServers: "Discord servers",
  websites: "Websites",
  activeProducts: "Active products",
  teamMembers: "Team members",
});

/**
 * Whether the seller may add one more of a shared resource, given how many exist now. Never looks at what
 * exists above the limit: those are kept and keep working, only the next one is refused.
 */
export function resourceCheck(seller, key, used) {
  const check = canAddResource(seller, key, used);
  if (check.allowed) return { ...check, upgrade: null, message: null };
  const resource = RESOURCE_NAMES[key] ?? key;
  const upgrade = check.fairUse ? null : planRef(planForLimit(key, check.used));
  const message = check.fairUse
    ? `${resource}: this account reached the fair-use limit of ${check.limit}. Contact support to raise it.`
    : upgrade
      ? `${resource}: your plan allows ${check.limit}. Upgrade to ${upgrade.name} to add more.`
      : `${resource}: your plan allows ${check.limit}.`;
  return { ...check, upgrade, message };
}

/** Throws PlanLimitError when one more of a resource does not fit. */
export function assertCanAdd(seller, key, used) {
  const check = resourceCheck(seller, key, used);
  if (!check.allowed) throw new PlanLimitError(check.message, { code: "plan_limit", upgrade: check.upgrade, limit: check.limit, used: check.used });
  return check;
}

const FEATURE_NAMES = Object.freeze({
  branding: "Custom checkout branding",
  advancedProducts: "Advanced product options",
  scheduledPromotions: "Scheduled promotions",
  advancedCoupons: "Advanced discount rules",
  advancedAnalytics: "Advanced analytics",
  exports: "Scheduled exports",
  affiliates: "Affiliates",
  automations: "Automations",
  apiAccess: "API keys",
  advancedRoles: "Custom team permissions",
  webhookEndpoints: "Multiple webhook endpoints",
  prioritySupport: "Priority support",
});

/**
 * What each shared feature switches on in quickpay, in the order the pricing page and the usage page show them.
 * Only features quickpay actually enforces are listed: the pricing page renders exactly this list.
 */
export const QUICKPAY_FEATURES = Object.freeze([
  { key: "branding", title: msg("Custom checkout branding"), detail: msg("Your name, logo and note on each website's Stripe checkout, and custom stream alert layouts, colors and sounds.") },
  { key: "advancedProducts", title: msg("Advanced product options"), detail: msg("A quantity selector and scheduled publishing and expiry for website products.") },
  { key: "scheduledPromotions", title: msg("Scheduled promotions"), detail: msg("Discount codes that start on a date you choose and end on their own.") },
  { key: "advancedCoupons", title: msg("Advanced discount rules"), detail: msg("Codes limited to chosen products, fixed amount codes, also for Discord products.") },
  { key: "affiliates", title: msg("Affiliates"), detail: msg("Partner links and codes, attribution windows, self-referral checks and a commission ledger you settle yourself.") },
  { key: "advancedAnalytics", title: msg("Advanced analytics"), detail: msg("Per-product charts, customer notes and saved customer segments.") },
  { key: "exports", title: msg("Scheduled exports"), detail: msg("Sales exports on a schedule, and customer lists as CSV.") },
  { key: "automations", title: msg("Automations"), detail: msg("Opt-in Discord notifications for website sales, refunds, disputes, low stock and sales milestones.") },
  { key: "webhookEndpoints", title: msg("Multiple webhook endpoints"), detail: msg("Several signed endpoints per website, each with its own secret and event filter.") },
  { key: "apiAccess", title: msg("API keys"), detail: msg("Scoped REST API keys for sales, products, subscriptions and usage, with rotation and usage reports.") },
  { key: "advancedRoles", title: msg("Custom team permissions"), detail: msg("Pick exactly what each team member may do, beyond the four standard roles.") },
  { key: "prioritySupport", title: msg("Priority support"), detail: msg("Your questions are answered first.") },
]);

/** Whether the seller's plan includes a feature; the upgrade names the cheapest plan that does. */
export function featureCheck(seller, feature) {
  const allowed = planAllows(seller, feature);
  if (allowed) return { allowed, upgrade: null, message: null };
  const upgrade = planRef(planForFeature(feature));
  const name = FEATURE_NAMES[feature] ?? feature;
  return { allowed, upgrade, message: upgrade ? `${name}: available on the ${upgrade.name} plan.` : `${name}: not available.` };
}

/** Throws PlanLimitError when the seller's plan lacks a feature. */
export function assertFeature(seller, feature) {
  const check = featureCheck(seller, feature);
  if (!check.allowed) throw new PlanLimitError(check.message, { code: "plan_feature", upgrade: check.upgrade });
  return check;
}

/** The JSON body and status a route answers with when a plan check refuses. */
export function planErrorResponse(error, headers) {
  return Response.json(
    { error: true, message: error.message, code: error.code, upgrade: error.upgrade, limit: error.limit, used: error.used },
    { status: 403, headers },
  );
}

export { PLAN_FIELDS };
