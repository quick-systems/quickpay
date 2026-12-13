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

export function planCatalog(vars = PLAN_ENV) {
  return {
    BASIC: {
      id: "BASIC",
      key: "free",
      name: "Free",
      feePercent: setting(vars.PLAN_FEE_PERCENT_FREE, 5),
      maxShops: 10,
      analyticsDays: 30,
      proThemes: false,
      customDomain: false,
      prioritySupport: false,
      prices: { PLN: 0, EUR: 0, USD: 0 },
    },
    PRO: {
      id: "PRO",
      key: "pro",
      name: "Pro",
      feePercent: setting(vars.PLAN_FEE_PERCENT_PRO, 1.5),
      maxShops: 10,
      analyticsDays: 90,
      proThemes: true,
      customDomain: true,
      prioritySupport: false,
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
      maxShops: null,
      analyticsDays: 365,
      proThemes: true,
      customDomain: true,
      prioritySupport: true,
      prices: {
        PLN: setting(vars.PLAN_PRICE_NETWORK_PLN, 119),
        EUR: setting(vars.PLAN_PRICE_NETWORK_EUR, 29),
        USD: setting(vars.PLAN_PRICE_NETWORK_USD, 29),
      },
    },
  };
}

/** Accepts a user row, an accountType or a plan key ("free", "pro", "network"). */
export function planOf(value) {
  const raw = typeof value === "string" ? value : value?.accountType;
  const id = String(raw ?? "").toUpperCase();
  if (id === "PRO" || id === "NETWORK") return id;
  return "BASIC";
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

/** The cut that applies to a seller; a per-seller override always wins. */
export function feePercentForUser(user, vars = PLAN_ENV) {
  const seller = typeof user === "string" ? { accountType: user } : user;
  if (seller?.feePercentOverride != null && String(seller.feePercentOverride).trim() !== "") {
    const override = Number(seller.feePercentOverride);
    if (Number.isFinite(override) && override >= 0) return override;
  }
  return planCatalog(vars)[planOf(seller)].feePercent;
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
