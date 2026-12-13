// Payment methods come from the connected account's own settings (dynamic payment methods), so checkouts never
// list payment_method_types.

const STRIPE_CALL = { timeout: 4_000, maxNetworkRetries: 0 };
const REGISTERED_TTL_MS = 12 * 60 * 60 * 1000;
const FAILED_TTL_MS = 10 * 60 * 1000;
const MAX_REMEMBERED = 5_000;

const domains = new Map();

// Apple Pay, Google Pay, Link and Klarna only show in the embedded checkout on a domain registered on the
// account that takes the payment. Local and IP addresses cannot be registered.
export function walletDomain(origin) {
  if (typeof origin !== "string" || !origin) return null;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !host.includes(".") || host.endsWith(".localhost")) return null;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  return host;
}

export async function ensurePaymentMethodDomain(stripe, account, origin, now = Date.now()) {
  const domain = walletDomain(origin);
  if (!domain || !account || typeof stripe?.paymentMethodDomains?.list !== "function") return null;
  const key = `${account}:${domain}`;
  const known = domains.get(key);
  if (known && known.until > now) return known.ok ? domain : null;
  if (domains.size >= MAX_REMEMBERED) domains.clear();

  const options = { stripeAccount: account, ...STRIPE_CALL };
  try {
    const existing = await stripe.paymentMethodDomains.list({ domain_name: domain, limit: 1 }, options);
    if (!existing?.data?.length) {
      await stripe.paymentMethodDomains.create({ domain_name: domain }, { ...options, idempotencyKey: `pm-domain:${account}:${domain}` });
    }
    domains.set(key, { ok: true, until: now + REGISTERED_TTL_MS });
    return domain;
  } catch (error) {
    domains.set(key, { ok: false, until: now + FAILED_TTL_MS });
    console.error(`payment method domain ${domain} could not be registered:`, error?.code ?? error?.message ?? error);
    return null;
  }
}

const NAMES = {
  card: "Cards",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  link: "Link",
  blik: "BLIK",
  p24: "Przelewy24",
  ideal: "iDEAL | Wero",
  bancontact: "Bancontact",
  eps: "EPS",
  klarna: "Klarna",
  sepa_debit: "SEPA Direct Debit",
  revolut_pay: "Revolut Pay",
  amazon_pay: "Amazon Pay",
  mobilepay: "MobilePay",
  twint: "TWINT",
  swish: "Swish",
  multibanco: "Multibanco",
  mb_way: "MB WAY",
  cartes_bancaires: "Cartes Bancaires",
  cashapp: "Cash App Pay",
  us_bank_account: "ACH Direct Debit",
  bacs_debit: "Bacs Direct Debit",
  au_becs_debit: "BECS Direct Debit",
  acss_debit: "Pre-authorized debits",
  afterpay_clearpay: "Afterpay / Clearpay",
  affirm: "Affirm",
  alipay: "Alipay",
  wechat_pay: "WeChat Pay",
  pay_by_bank: "Pay by Bank",
  satispay: "Satispay",
  kakao_pay: "Kakao Pay",
  naver_pay: "Naver Pay",
  jcb: "JCB",
};

const ORDER = ["card", "apple_pay", "google_pay", "link", "blik", "p24", "ideal", "bancontact", "eps", "klarna", "revolut_pay"];

// https://docs.stripe.com/payments/payment-methods/payment-method-connect-support (PayPal has no direct charges)
const NOT_ON_DIRECT_CHARGES = new Set(["paypal"]);

export function paymentMethodName(type) {
  if (NAMES[type]) return NAMES[type];
  const words = String(type).split("_").filter(Boolean);
  return words.map((word, index) => (index === 0 ? word[0].toUpperCase() + word.slice(1) : word)).join(" ");
}

const rank = (type) => {
  const index = ORDER.indexOf(type);
  return index === -1 ? ORDER.length : index;
};

// The configuration Stripe uses when a checkout names none: the account's default child of the platform's
// configuration, or the account's own default.
export function defaultConfiguration(configs, application) {
  const list = (Array.isArray(configs) ? configs : []).filter((config) => config?.active && config.is_default);
  return list.find((config) => application && config.application === application) ?? list.find((config) => !config.parent) ?? list[0] ?? null;
}

export function paymentMethodSummary(config) {
  const on = [];
  const waiting = [];
  if (!config || typeof config !== "object") return { on, waiting };
  for (const [type, value] of Object.entries(config)) {
    if (!value || typeof value !== "object" || typeof value.available !== "boolean" || NOT_ON_DIRECT_CHARGES.has(type)) continue;
    const entry = { type, name: paymentMethodName(type) };
    if (value.available) on.push(entry);
    else if (value.display_preference?.value === "on") waiting.push(entry);
  }
  const sort = (list) => list.sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name));
  return { on: sort(on), waiting: sort(waiting) };
}

export async function accountPaymentMethods(stripe, account, application) {
  const list = await stripe.paymentMethodConfigurations.list({ limit: 100 }, { stripeAccount: account, ...STRIPE_CALL });
  return paymentMethodSummary(defaultConfiguration(list?.data, application));
}
