import { CURRENCY_CODES } from "@/lib/currencies";
import { msg } from "@/lib/i18n";

// The customer list's filters, read from the page's query string or a saved segment, and written back. Pure, so
// the page, the CSV export, the segment routes and the tests all read a filter the same way. Every value is
// checked here: a hand-made URL or a stored segment can never put anything else into the database query.

export const CUSTOMER_PAGE_SIZE = 50;
export const MAX_QUERY = 100;
export const MAX_SPEND = 1_000_000;
export const CUSTOMER_CURRENCIES = Object.freeze([...CURRENCY_CODES]);
export const CUSTOMER_SORTS = Object.freeze(["last", "first", "orders", "spend", "refunds"]);
export const SORT_LABELS = Object.freeze({
  last: msg("Last purchase, newest first"),
  first: msg("First purchase, newest first"),
  orders: msg("Most orders"),
  spend: msg("Most spent"),
  refunds: msg("Most refunds"),
});
export const MAX_SEGMENTS = 20;
export const SEGMENT_NAME_MAX = 60;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const first = (value) => (Array.isArray(value) ? value[0] : value);
const flag = (value) => value === true || value === "1" || value === "true" || value === "on";

function day(value) {
  const text = String(first(value) ?? "").trim();
  if (!DAY.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
}

/** The filters from a query string object (Next's searchParams) or a stored segment. */
export function readCustomerFilters(params = {}) {
  const get = (name) => first(params?.[name]);
  const sort = String(get("sort") ?? "");
  const currency = String(get("currency") ?? "").toUpperCase();
  const min = Number.parseFloat(String(get("min") ?? "").replace(",", "."));
  const page = Number.parseInt(String(get("page") ?? ""), 10);
  let from = day(get("from"));
  let to = day(get("to"));
  if (from && to && from > to) [from, to] = [to, from];
  return {
    q: String(get("q") ?? "").trim().slice(0, MAX_QUERY),
    refunded: flag(get("refunded")),
    subscribed: flag(get("subscribed")),
    min: Number.isFinite(min) && min > 0 ? Math.min(Math.round(min * 100) / 100, MAX_SPEND) : null,
    currency: CUSTOMER_CURRENCIES.includes(currency) ? currency : "PLN",
    from,
    to,
    sort: CUSTOMER_SORTS.includes(sort) ? sort : "last",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 100_000) : 1,
  };
}

/** The filters worth keeping in a segment or a link: only what differs from the defaults. */
export function filterParams(filters, { page = true } = {}) {
  const out = {};
  if (filters.q) out.q = filters.q;
  if (filters.refunded) out.refunded = "1";
  if (filters.subscribed) out.subscribed = "1";
  if (filters.min != null) out.min = String(filters.min);
  if (filters.currency !== "PLN" && (filters.min != null || filters.sort === "spend")) out.currency = filters.currency;
  if (filters.from) out.from = filters.from;
  if (filters.to) out.to = filters.to;
  if (filters.sort !== "last") out.sort = filters.sort;
  if (page && filters.page > 1) out.page = String(filters.page);
  return out;
}

export function customersHref(filters, page = filters.page) {
  const query = new URLSearchParams(filterParams({ ...filters, page })).toString();
  return query ? `/dash/customers?${query}` : "/dash/customers";
}

export const hasFilters = (filters) => Object.keys(filterParams(filters, { page: false })).some((key) => key !== "sort");

/** How many of the filters behind the "Filters" button are on. The two dates count as one. */
export const panelFilters = (filters) => [filters.min != null, filters.from || filters.to, filters.refunded, filters.subscribed].filter(Boolean).length;

/** The search text as the query compares it: lowercase, or null for no search. */
export const searchNeedle = (filters) => (filters.q ? filters.q.toLowerCase() : null);

/** The last purchase window as UTC instants: from the start of `from` to the end of `to`. */
export function purchaseWindow(filters) {
  return {
    from: filters.from ? new Date(`${filters.from}T00:00:00Z`) : null,
    until: filters.to ? new Date(Date.parse(`${filters.to}T00:00:00Z`) + 86_400_000) : null,
  };
}

/** A segment as the owner or a member saves it: a name and the filters, checked. */
export function segmentInput(body) {
  const name = String(body?.name ?? "").trim();
  if (!name) return { error: msg("Give the segment a name") };
  if (name.length > SEGMENT_NAME_MAX) return { error: msg("The segment name can be at most 60 characters") };
  const filters = filterParams(readCustomerFilters(body?.filters ?? {}), { page: false });
  return { data: { name, filters } };
}
