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
  { key: "buyers", offset: 100 },
  { key: "salesVolume", offset: 14000, currency: "EUR" },
];

// Fixed rates for the sales total, in EUR per unit. Update by hand now and then.
export const EUR_RATES = {
  EUR: 1,
  PLN: 0.235,
  USD: 0.86,
  GBP: 1.15,
  CAD: 0.62,
  AUD: 0.56,
  CHF: 1.07,
  SEK: 0.09,
  NOK: 0.085,
  DKK: 0.134,
  CZK: 0.041,
  BRL: 0.16,
  JPY: 0.0057,
};

export function toEur(sums, rates = EUR_RATES) {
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
