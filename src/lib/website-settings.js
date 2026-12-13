import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { websiteName } from "@/lib/website-name";

export { WEBSITE_NAME_MAX, websiteLabel, websiteName } from "@/lib/website-name";

export const WEBSITE_URL_ERROR = "Enter a valid website URL, for example https://shop.example.com";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function websiteFormErrors({ domain, redirectUrl, name }) {
  const nameError = websiteName(name).error ?? null;
  const origin = normaliseOrigin(domain);
  if (!origin) return { origin: null, domain: WEBSITE_URL_ERROR, redirectUrl: null, name: nameError };
  const redirect = returnAddress(redirectUrl, origin);
  return { origin, domain: null, redirectUrl: redirect.error ?? null, name: nameError };
}

// A new origin resends the return page so the API checks it against that origin.
export function websiteChanges(saved, draft) {
  const errors = websiteFormErrors(draft);
  if (!errors.origin) return {};
  const body = {};
  const domainChanged = errors.origin !== normaliseOrigin(saved.domain);
  if (domainChanged) body.domain = errors.origin;
  const redirect = returnAddress(draft.redirectUrl, errors.origin);
  const nextRedirect = redirect.error ? String(draft.redirectUrl ?? "").trim() : redirect.value;
  if (domainChanged || nextRedirect !== (saved.redirectUrl ?? null)) body.redirectUrl = nextRedirect ?? "";
  if ("name" in draft) {
    const name = websiteName(draft.name);
    if (!name.error && name.value !== (saved.name ?? null)) body.name = name.value;
  }
  return body;
}

export function webhookUrlError(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return "Enter a valid https webhook URL";
  }
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)) return null;
  return "Enter a valid https webhook URL";
}

export function currencySummary(buttons) {
  const counts = new Map();
  for (const button of buttons ?? []) {
    if (!button?.currency) continue;
    counts.set(button.currency, (counts.get(button.currency) ?? 0) + 1);
  }
  return [...counts.entries()].map(([currency, count]) => ({ currency, count })).sort((a, b) => b.count - a.count);
}

export function dominantCurrency(buttons, fallback = "PLN") {
  return currencySummary(buttons)[0]?.currency ?? fallback;
}

export function returnPath(url, origin) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== origin) return url;
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
  } catch {
    return url;
  }
}
