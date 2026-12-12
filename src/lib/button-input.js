import { MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, isCurrency, toMinorUnits } from "@/lib/currencies";

export const BUTTON_NAME_MAX = 120;
export const BUTTON_PRICE_MAX = 100000;

export function buttonName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) return { error: "Give the button a name" };
  if (name.length > BUTTON_NAME_MAX) return { error: `The name can be at most ${BUTTON_NAME_MAX} characters` };
  return { value: name };
}

export function buttonCurrency(value) {
  if (!isCurrency(value)) return { error: "Unsupported currency" };
  return { value: String(value).toUpperCase() };
}

function readPrice(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const text = value.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

// Same rules as Discord products: at least the Stripe minimum in the button's currency,
// whole units for zero decimal currencies, and at most 100000.
export function buttonPrice(value, currency) {
  const price = readPrice(value);
  const wholeUnits = ZERO_DECIMAL.has(currency);
  const floor = fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(wholeUnits ? 0 : 2);
  if (!Number.isFinite(price) || toMinorUnits(price, currency) < MIN_CHARGE_MINOR) {
    return { error: `Price must be at least ${floor} ${currency}` };
  }
  if (wholeUnits && !Number.isInteger(price)) return { error: `Price in ${currency} must be a whole number` };
  if (price > BUTTON_PRICE_MAX) return { error: `Price can be at most ${BUTTON_PRICE_MAX}` };
  return { value: wholeUnits ? price : Math.round(price * 100) / 100 };
}
