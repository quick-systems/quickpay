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
