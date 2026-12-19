import { CURRENCIES } from "@/lib/currencies";
import { planCatalog } from "@/lib/plans";

// Read from the code, so they change with it. Ways to sell: Discord /buy, website checkout buttons,
// product pages, role subscriptions and tips. Checkouts are direct charges on the seller's own Stripe account.
export const facts = [
  { key: "currencies", value: CURRENCIES.length },
  { key: "waysToSell", value: 5 },
  { key: "topPlanFee", value: planCatalog().NETWORK.feePercent, suffix: "%" },
  { key: "heldBalance", value: 0 },
];

// Starting numbers set by hand. The live count from the database is added on top.
// Set an offset to null to hide that item.
export const usage = [
  { key: "servers", offset: 20 },
  { key: "websites", offset: 10 },
  { key: "buyers", offset: 100 },
  { key: "salesVolume", offset: 16000, currency: "USD" },
];

// Fixed rates for the sales total, in USD per unit. Update by hand now and then.
export const USD_RATES = {
  USD: 1,
  EUR: 1.16,
  PLN: 0.27,
  GBP: 1.34,
  CAD: 0.72,
  AUD: 0.65,
  CHF: 1.24,
  SEK: 0.105,
  NOK: 0.099,
  DKK: 0.156,
  CZK: 0.048,
  BRL: 0.186,
  JPY: 0.0066,
};

export function toUsd(sums, rates = USD_RATES) {
  return sums.reduce((total, { currency, amount }) => total + (Number(amount) || 0) * (rates[currency] ?? 0), 0);
}

export function usageTotals(live = {}, items = usage) {
  return items
    .filter((item) => item.offset != null)
    .map((item) => {
      const total = item.offset + Math.max(0, Number(live[item.key]) || 0);
      return item.currency
        ? { key: item.key, value: Math.floor(total / 1000), thousands: true, currency: item.currency }
        : { key: item.key, value: Math.floor(total) };
    });
}
