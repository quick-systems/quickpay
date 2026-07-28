/**
 * Currencies both apps accept. Kept in one place so every picker, validator and
 * formatter agrees. All are currencies Stripe settles in and Checkout supports.
 *
 * symbolBefore controls where the symbol sits when formatting.
 */
export const CURRENCIES = [
  { code: "PLN", label: "Polish zloty", symbol: "zl", symbolBefore: false },
  { code: "EUR", label: "Euro", symbol: "€", symbolBefore: false },
  { code: "USD", label: "US dollar", symbol: "$", symbolBefore: true },
  { code: "GBP", label: "British pound", symbol: "£", symbolBefore: true },
  { code: "CAD", label: "Canadian dollar", symbol: "$", symbolBefore: true },
  { code: "AUD", label: "Australian dollar", symbol: "$", symbolBefore: true },
  { code: "CHF", label: "Swiss franc", symbol: "CHF", symbolBefore: true },
  { code: "SEK", label: "Swedish krona", symbol: "kr", symbolBefore: false },
  { code: "NOK", label: "Norwegian krone", symbol: "kr", symbolBefore: false },
  { code: "DKK", label: "Danish krone", symbol: "kr", symbolBefore: false },
  { code: "CZK", label: "Czech koruna", symbol: "Kc", symbolBefore: false },
  { code: "BRL", label: "Brazilian real", symbol: "R$", symbolBefore: true },
  { code: "JPY", label: "Japanese yen", symbol: "¥", symbolBefore: true },
];

export const CURRENCY_CODES = CURRENCIES.map((c) => c.code);

export const isCurrency = (code) => CURRENCY_CODES.includes(String(code).toUpperCase());

/** Zero-decimal currencies Stripe expects as whole units (no cents). */
export const ZERO_DECIMAL = new Set(["JPY"]);

/**
 * How many minor units make one whole unit. Stripe takes every amount as an
 * integer in the currency's smallest unit, and for zero-decimal currencies that
 * unit *is* the whole one - sending yen multiplied by 100 charges 100x.
 */
export function minorUnitFactor(code) {
  return ZERO_DECIMAL.has(String(code).toUpperCase()) ? 1 : 100;
}

/** A stored/display price to the integer Stripe wants. */
export function toMinorUnits(amount, code) {
  return Math.round(Number(amount) * minorUnitFactor(code));
}

/** A Stripe integer back to a display amount. */
export function fromMinorUnits(minor, code) {
  return Number(minor ?? 0) / minorUnitFactor(code);
}

/**
 * Smallest order quickpay accepts, in minor units. Deliberately expressed in
 * minor units so it means 2.00 in decimal currencies and 200 yen in JPY - both
 * sit comfortably above Stripe's own per-currency floor.
 */
export const MIN_CHARGE_MINOR = 200;

export function formatMoney(amount, code = "PLN") {
  const meta = CURRENCIES.find((c) => c.code === code) ?? { symbol: code, symbolBefore: false };
  const decimals = ZERO_DECIMAL.has(code) ? 0 : 2;
  const value = Number(amount).toFixed(decimals);
  return meta.symbolBefore ? `${meta.symbol}${value}` : `${value} ${meta.symbol}`;
}
