import { DEFAULT_LOCALE, isLocale, normaliseLocale } from "@/lib/locales";
import { normaliseSiteLang } from "@/lib/site-lang";

// Which language buyers read. A website product speaks its own language when the seller gave it one, else its
// website's. On quickpay's own pages the buyer can pick another one: it travels in the address as ?lang= and goes
// before the seller's choice for that visit.

/** The language named in a page's search params (?lang=), or null when it names none that quickpay speaks. */
export function askedLocale(query) {
  const value = typeof query?.get === "function" ? query.get("lang") : query?.lang;
  return normaliseSiteLang(Array.isArray(value) ? value[0] : value);
}

/** `product` is a checkout button with its own locale and its website's: { locale, website: { locale } }. */
export function buyerLocale(product, asked = null) {
  if (asked && isLocale(asked)) return asked;
  return isLocale(product?.locale) ? product.locale : normaliseLocale(product?.website?.locale);
}

// A goal can count sales from several websites and servers, so without a language of its own it follows the page or
// the link it is shown on (`shown`). A seller who names one on the goal's own tag means that place (`tag`).
export function goalLocale(goal, { shown = null, tag = null } = {}) {
  return normaliseSiteLang(tag) ?? (isLocale(goal?.locale) ? goal.locale : null) ?? normaliseSiteLang(shown) ?? DEFAULT_LOCALE;
}

/** A language sent by the dashboard: null for "no language of its own", or one quickpay speaks. */
export function localeInput(value) {
  if (value === null || isLocale(value)) return { value };
  return { error: "Unsupported language" };
}

/** The same address with the buyer's language in it, when they picked one. */
export function withLocale(address, asked) {
  if (!asked) return address;
  const url = new URL(address);
  url.searchParams.set("lang", asked);
  return url.toString();
}
