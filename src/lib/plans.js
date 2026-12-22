// One seller plan is shared by quickpay and quickshop. Keep this file identical in both apps,
// apart from where PLAN_ENV reads its variables.
const env = typeof process === "undefined" ? {} : process.env;
const PLAN_ENV = {
  PLAN_FEE_PERCENT_FREE: env.PLAN_FEE_PERCENT_FREE,
  PLAN_FEE_PERCENT_PRO: env.PLAN_FEE_PERCENT_PRO,
  PLAN_FEE_PERCENT_NETWORK: env.PLAN_FEE_PERCENT_NETWORK,
  PLAN_PRICE_PRO_PLN: env.PLAN_PRICE_PRO_PLN,
  PLAN_PRICE_PRO_EUR: env.PLAN_PRICE_PRO_EUR,
  PLAN_PRICE_PRO_USD: env.PLAN_PRICE_PRO_USD,
  PLAN_PRICE_NETWORK_PLN: env.PLAN_PRICE_NETWORK_PLN,
  PLAN_PRICE_NETWORK_EUR: env.PLAN_PRICE_NETWORK_EUR,
  PLAN_PRICE_NETWORK_USD: env.PLAN_PRICE_NETWORK_USD,
};

export const PLAN_IDS = ["BASIC", "PRO", "NETWORK"];
export const PAID_PLANS = ["PRO", "NETWORK"];
export const PLAN_CURRENCIES = ["PLN", "EUR", "USD"];
export const DEFAULT_PLAN_CURRENCY = "USD";

const PLAN_KEYS = { BASIC: "free", PRO: "pro", NETWORK: "network" };
const LEGACY_PRO_LOOKUP_KEYS = new Set(["quickpay_pro_monthly", "quickshop_pro_monthly"]);
const LOOKUP_KEY = /^quicksystems_(pro|network)_monthly_(pln|eur|usd)$/;

function setting(value, fallback) {
  if (value == null || String(value).trim() === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

/**
 * What each plan may hold. Quickshop: shops counts the stores a seller owns, serversPerShop the game servers
 * (server modes) one store delivers to, activeProductsPerShop the products a store shows. Quickpay, across the
 * seller's workspace: discordServers, websites and activeProducts. teamMembers is the people besides the owner.
 * null means no plan limit, only the fair-use cap below. A limit only stops adding more: anything a seller
 * already has keeps working after a downgrade.
 */
const PLAN_LIMITS = Object.freeze({
  BASIC: Object.freeze({ shops: 1, serversPerShop: 1, activeProductsPerShop: 25, teamMembers: 0, discordServers: 1, websites: 1, activeProducts: 25 }),
  PRO: Object.freeze({ shops: 5, serversPerShop: 5, activeProductsPerShop: 250, teamMembers: 3, discordServers: 3, websites: 5, activeProducts: 250 }),
  NETWORK: Object.freeze({ shops: null, serversPerShop: null, activeProductsPerShop: null, teamMembers: 15, discordServers: null, websites: null, activeProducts: null }),
});

/** Caps that hold even where a plan sets no limit, against abuse. */
export const FAIR_USE = Object.freeze({
  shops: 100,
  serversPerShop: 100,
  activeProductsPerShop: 5000,
  teamMembers: 15,
  discordServers: 100,
  websites: 100,
  activeProducts: 5000,
});
export const PLAN_LIMIT_KEYS = Object.freeze(Object.keys(FAIR_USE));

/** Everything a plan can switch on. Free has none of them, Network has all. */
export const PLAN_FEATURES = Object.freeze([
  "premiumThemes",
  "customDomain",
  "advancedAppearance",
  "customCss",
  "advancedProducts",
  "scheduledPromotions",
  "advancedCoupons",
  "advancedAnalytics",
  "exports",
  "branding",
  "apiAccess",
  "advancedRoles",
  "networkManagement",
  "prioritySupport",
  "affiliates",
  "automations",
  "webhookEndpoints",
]);

const PRO_FEATURES = Object.freeze([
  "premiumThemes",
  "customDomain",
  "advancedAppearance",
  "advancedProducts",
  "scheduledPromotions",
  "advancedCoupons",
  "advancedAnalytics",
  "exports",
  "branding",
  "affiliates",
  "automations",
]);

const featureSet = (on) => Object.fromEntries(PLAN_FEATURES.map((feature) => [feature, on.includes(feature)]));

export function planCatalog(vars = PLAN_ENV) {
  return {
    BASIC: {
      id: "BASIC",
      key: "free",
      name: "Free",
      feePercent: setting(vars.PLAN_FEE_PERCENT_FREE, 5),
      maxShops: PLAN_LIMITS.BASIC.shops,
      analyticsDays: 30,
      proThemes: false,
      customDomain: false,
      prioritySupport: false,
      limits: { ...PLAN_LIMITS.BASIC },
      features: featureSet([]),
      prices: { PLN: 0, EUR: 0, USD: 0 },
    },
    PRO: {
      id: "PRO",
      key: "pro",
      name: "Pro",
      feePercent: setting(vars.PLAN_FEE_PERCENT_PRO, 1.5),
      maxShops: PLAN_LIMITS.PRO.shops,
      analyticsDays: 90,
      proThemes: true,
      customDomain: true,
      prioritySupport: false,
      limits: { ...PLAN_LIMITS.PRO },
      features: featureSet(PRO_FEATURES),
      prices: {
        PLN: setting(vars.PLAN_PRICE_PRO_PLN, 49),
        EUR: setting(vars.PLAN_PRICE_PRO_EUR, 12),
        USD: setting(vars.PLAN_PRICE_PRO_USD, 12),
      },
    },
    NETWORK: {
      id: "NETWORK",
      key: "network",
      name: "Network",
      feePercent: setting(vars.PLAN_FEE_PERCENT_NETWORK, 0),
      maxShops: PLAN_LIMITS.NETWORK.shops,
      analyticsDays: 365,
      proThemes: true,
      customDomain: true,
      prioritySupport: true,
      limits: { ...PLAN_LIMITS.NETWORK },
      features: featureSet(PLAN_FEATURES),
      prices: {
        PLN: setting(vars.PLAN_PRICE_NETWORK_PLN, 119),
        EUR: setting(vars.PLAN_PRICE_NETWORK_EUR, 29),
        USD: setting(vars.PLAN_PRICE_NETWORK_USD, 29),
      },
    },
  };
}

const PLAN_RANK = { BASIC: 0, PRO: 1, NETWORK: 2 };

const planId = (raw) => {
  const id = String(raw ?? "").toUpperCase();
  return id === "PRO" || id === "NETWORK" ? id : "BASIC";
};

/** The user fields a plan check reads: the subscription plan in accountType and any grant. */
export const PLAN_FIELDS = Object.freeze({ accountType: true, grantedPlan: true, grantedPlanUntil: true });

/** A grant that still runs: Pro or Network, with no end date or one still ahead. */
export function activeGrant(user, now = new Date()) {
  const plan = planId(user?.grantedPlan);
  if (plan === "BASIC") return null;
  if (user.grantedPlanUntil == null) return { plan, until: null };
  const until = new Date(user.grantedPlanUntil);
  return until.getTime() > new Date(now).getTime() ? { plan, until } : null;
}

/**
 * The plan a seller has now: the higher of the subscription plan and an unexpired grant. granted says the
 * grant covers it, which is also true when the subscription is the same plan.
 */
export function planStatus(user, now = new Date()) {
  const subscribed = planId(user?.accountType);
  const grant = activeGrant(user, now);
  const granted = Boolean(grant) && PLAN_RANK[grant.plan] >= PLAN_RANK[subscribed];
  return { plan: granted ? grant.plan : subscribed, subscribed, grant, granted };
}

export const effectivePlan = (user, now) => planStatus(user, now).plan;

/**
 * Accepts a plan id, a plan key ("free", "pro", "network") or a user row. A row gives the plan the
 * seller has now, grant included; pass row.accountType for the subscription plan alone.
 */
export function planOf(value) {
  return value && typeof value === "object" ? effectivePlan(value) : planId(value);
}

/** Whether a grant already gives everything in this plan, so there is nothing to buy. */
export const grantCovers = (grant, plan) => Boolean(grant) && PLAN_RANK[planId(grant.plan)] >= PLAN_RANK[planOf(plan)];

/** Whether a grant with no end date gives this plan for good, so paying for it never helps. */
export const grantCoversForGood = (grant, plan) => Boolean(grant) && grant.until == null && grantCovers(grant, plan);

/** A paid subscription that a grant with no end date already covers, so it only costs money. Takes planStatus(). */
export const redundantSubscription = ({ subscribed, grant }) => planId(subscribed) !== "BASIC" && grantCoversForGood(grant, subscribed);

/**
 * What the plan page offers for one plan. "current" and "included" (a grant with no end date gives it for
 * good) offer nothing, "subscribed" is the plan that applies again when a grant ends, and "checkout",
 * "change" or "cancel" is the Stripe step that gets there, also for a plan a grant gives until a day.
 * Takes planStatus().
 */
export function planOffer({ plan, subscribed, grant }, target) {
  const id = planId(target);
  const paying = planId(subscribed) !== "BASIC";
  if (grantCoversForGood(grant, id)) return id === planId(plan) ? "current" : "included";
  if (id === planId(subscribed)) return id === planId(plan) ? "current" : "subscribed";
  if (id === "BASIC") return "cancel";
  return paying ? "change" : "checkout";
}

/** Prisma filter for users whose subscription or unexpired grant is one of these plans. */
export function planWhere(plans, now = new Date()) {
  const ids = plans.map(planId);
  return {
    OR: [
      { accountType: { in: ids } },
      { grantedPlan: { in: ids.filter((id) => id !== "BASIC") }, OR: [{ grantedPlanUntil: null }, { grantedPlanUntil: { gt: now } }] },
    ],
  };
}

export function planFromKey(key) {
  const id = Object.keys(PLAN_KEYS).find((plan) => PLAN_KEYS[plan] === String(key ?? "").toLowerCase());
  return id ?? null;
}

export const planKey = (value) => PLAN_KEYS[planOf(value)];
export const isPaidPlan = (value) => PAID_PLANS.includes(planOf(value));
export const planName = (value, vars = PLAN_ENV) => planCatalog(vars)[planOf(value)].name;
export const shopLimitFor = (value, vars = PLAN_ENV) => planCatalog(vars)[planOf(value)].maxShops;
export const analyticsDaysFor = (value, vars = PLAN_ENV) => planCatalog(vars)[planOf(value)].analyticsDays;
export const hasProThemes = (value, vars = PLAN_ENV) => planCatalog(vars)[planOf(value)].proThemes;

/** The plan's own limit for one resource (see PLAN_LIMITS), or null when the plan sets none. */
export function planLimit(value, key) {
  if (!PLAN_LIMIT_KEYS.includes(key)) throw new Error(`Unknown plan limit: ${key}`);
  return PLAN_LIMITS[planOf(value)][key];
}

/** The number that is actually enforced: the plan's limit, or the fair-use cap where the plan sets none. */
export function enforcedLimit(value, key) {
  const limit = planLimit(value, key);
  return limit == null ? FAIR_USE[key] : Math.min(limit, FAIR_USE[key]);
}

/** Whether a plan includes a feature from PLAN_FEATURES. Unknown features are never included. */
export function planAllows(value, feature) {
  if (!PLAN_FEATURES.includes(feature)) return false;
  return planCatalog()[planOf(value)].features[feature] === true;
}

/** The cheapest plan that includes a feature, for upgrade messages. */
export function planForFeature(feature) {
  return PLAN_IDS.find((id) => planCatalog()[id].features[feature] === true) ?? null;
}

/** Whether one more of a resource fits: used is what exists now. fairUse says only the fair-use cap applies. */
export function canAddResource(value, key, used) {
  const limit = enforcedLimit(value, key);
  return { allowed: Number(used) < limit, limit, used: Number(used), fairUse: planLimit(value, key) == null };
}

/** The cheapest plan whose catalog entry passes test, for upgrade prompts, or null. */
export function cheapestPlanWith(test, vars = PLAN_ENV) {
  const catalog = planCatalog(vars);
  const id = PLAN_IDS.find((plan) => test(catalog[plan]));
  return id ? { id, key: catalog[id].key, name: catalog[id].name } : null;
}

/** The cheapest plan whose limit allows holding count + 1 of a resource, or null when none does. */
export function planForLimit(key, count) {
  return PLAN_IDS.find((id) => count < enforcedLimit(id, key)) ?? null;
}

/** The cut that applies to a seller; a per-seller override always wins. */
export function feePercentForUser(user, vars = PLAN_ENV) {
  if (user?.feePercentOverride != null && String(user.feePercentOverride).trim() !== "") {
    const override = Number(user.feePercentOverride);
    if (Number.isFinite(override) && override >= 0) return override;
  }
  return planCatalog(vars)[planOf(user)].feePercent;
}

export function planCurrency(value) {
  const code = String(value ?? "").trim().toUpperCase();
  return PLAN_CURRENCIES.includes(code) ? code : null;
}

export function planPrice(plan, currency, vars = PLAN_ENV) {
  const code = planCurrency(currency) ?? DEFAULT_PLAN_CURRENCY;
  return planCatalog(vars)[planOf(plan)].prices[code];
}

const SYMBOL = { USD: "$", EUR: "€" };

export function formatPlanAmount(amount, currency) {
  const code = planCurrency(currency) ?? DEFAULT_PLAN_CURRENCY;
  const value = Number(amount);
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return SYMBOL[code] ? `${SYMBOL[code]}${text}` : `${text} ${code}`;
}

export const formatPlanPrice = (plan, currency, vars = PLAN_ENV) =>
  formatPlanAmount(planPrice(plan, currency, vars), currency);

const PLAN_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
export const formatPlanDate = (value) => PLAN_DATE.format(new Date(value));

/** "Network, granted", or "Network, granted until 31 December 2026" when the grant ends. */
export function grantLabel(grant, vars = PLAN_ENV) {
  if (!grant) return null;
  const name = planCatalog(vars)[planId(grant.plan)].name;
  return grant.until ? `${name}, granted until ${formatPlanDate(grant.until)}` : `${name}, granted`;
}

/** "Network", or "Network, granted, no end date" (or "until" a day) when a grant covers the plan. */
export function planLabel({ plan, granted, grant }, vars = PLAN_ENV) {
  const name = planName(plan, vars);
  if (!granted) return name;
  if (!grant) return `${name}, granted`;
  return grant.until ? `${name}, granted until ${formatPlanDate(grant.until)}` : `${name}, granted, no end date`;
}

/**
 * One notice for the account pages about a grant, or null without one. Takes planStatus(), or the same
 * fields from the API, and cancelAt when the subscription is already set to end.
 */
export function grantNotice({ subscribed, grant, granted, cancelAt = null }, vars = PLAN_ENV) {
  if (!grant) return null;
  const catalog = planCatalog(vars);
  const name = catalog[planId(grant.plan)].name;
  const until = grant.until ? ` until ${formatPlanDate(grant.until)}` : "";
  if (!granted) return `${name} is also granted to your account${until}, so you keep it if the subscription ends.`;
  const base = `${name} is granted to your account${until || " with no end date"}.`;
  const paid = planId(subscribed);
  if (paid === "BASIC") return base;
  const sub = catalog[paid].name;
  if (redundantSubscription({ subscribed, grant })) {
    return cancelAt
      ? `${base} Your ${sub} subscription ends on ${formatPlanDate(cancelAt)} and is not billed again.`
      : `${base} Your ${sub} subscription is still billed every month, although the grant already covers it. Cancel it to stop paying.`;
  }
  return paid === planId(grant.plan)
    ? `${base} Your ${sub} subscription keeps it after the grant ends.`
    : `${base} You also pay for ${sub}, which applies again when the grant ends.`;
}

/** A grant for the browser, with its last moment as an ISO string. */
export const grantJson = (grant) => (grant ? { plan: grant.plan, until: grant.until ? new Date(grant.until).toISOString() : null } : null);

export function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return `${Number(number.toFixed(2))}%`;
}

// Euro area (Bulgaria joined in 2026) and the states that use the euro without being members.
const EURO_REGIONS = new Set([
  "AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK",
  "AD", "MC", "SM", "VA", "ME", "XK",
]);
const EURO_LANGUAGES = new Set(["de", "fr", "es", "it", "nl", "pt", "fi", "sk", "sl", "et", "lv", "lt", "el", "mt", "ga", "hr", "bg", "lb", "ca", "eu", "gl"]);

/** PLN for Poland, EUR for the euro area, USD for everyone else. */
export function currencyForLocale(locale) {
  const tag = String(locale ?? "").trim().replace(/_/g, "-");
  if (!tag) return DEFAULT_PLAN_CURRENCY;
  const [language, ...rest] = tag.toLowerCase().split("-");
  const region = rest.find((part) => /^[a-z]{2}$/.test(part))?.toUpperCase();
  if (region === "PL") return "PLN";
  if (region) return EURO_REGIONS.has(region) ? "EUR" : DEFAULT_PLAN_CURRENCY;
  if (language === "pl") return "PLN";
  return EURO_LANGUAGES.has(language) ? "EUR" : DEFAULT_PLAN_CURRENCY;
}

/** First language of an Accept-Language header, for picking a currency on the server. */
export function currencyForAcceptLanguage(header) {
  const first = String(header ?? "").split(",")[0]?.split(";")[0];
  return currencyForLocale(first);
}

export const planLookupKey = (plan, currency) =>
  `quicksystems_${PLAN_KEYS[planOf(plan)]}_monthly_${(planCurrency(currency) ?? DEFAULT_PLAN_CURRENCY).toLowerCase()}`;

/** Which plan a Stripe price sells: the new plan prices, or the Pro prices sold before Network existed. */
export function pricePlan(price, legacyPriceIds = []) {
  if (!price || typeof price !== "object") return null;
  const tagged = String(price.metadata?.quicksystems_plan ?? "").toUpperCase();
  if (tagged === "PRO" || tagged === "NETWORK") return tagged;
  const match = LOOKUP_KEY.exec(String(price.lookup_key ?? ""));
  if (match) return match[1].toUpperCase();
  if (LEGACY_PRO_LOOKUP_KEYS.has(price.lookup_key)) return "PRO";
  if (price.id && legacyPriceIds.includes(price.id)) return "PRO";
  return null;
}

// Every subscription these apps sold before Network carried our userId and was Pro.
export function subscriptionPlan(subscription, legacyPriceIds = []) {
  const plans = (subscription?.items?.data ?? []).map((item) => pricePlan(item?.price, legacyPriceIds));
  if (plans.includes("NETWORK")) return "NETWORK";
  if (plans.includes("PRO")) return "PRO";
  return subscription?.metadata?.userId ? "PRO" : null;
}
