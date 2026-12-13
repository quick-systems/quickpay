import { MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";

export const TIP_AMOUNT_MAX = 100000;
export const TIP_SUGGESTIONS_MAX = 4;

export const tipAmountText = (amount, currency) => Number(amount).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);

export const tipFloor = (currency) => fromMinorUnits(MIN_CHARGE_MINOR, currency);

function readAmount(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const text = value.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

function sellerAmount(raw, currency, label) {
  const amount = readAmount(raw);
  const whole = ZERO_DECIMAL.has(currency);
  const floor = tipFloor(currency);
  if (!Number.isFinite(amount) || toMinorUnits(amount, currency) < MIN_CHARGE_MINOR) {
    return { error: `${label} must be at least ${tipAmountText(floor, currency)} ${currency}` };
  }
  if (whole && !Number.isInteger(amount)) return { error: `${label} in ${currency} must be a whole number` };
  if (amount > TIP_AMOUNT_MAX) return { error: `${label} can be at most ${TIP_AMOUNT_MAX}` };
  return { value: whole ? amount : Math.round(amount * 100) / 100 };
}

const blank = (value) => value === undefined || value === null || (typeof value === "string" && !value.trim());

// Seller side: the range buyers may pick from and up to four one-tap amounts.
export function parseTipSettings(value, currency) {
  if (value === null || value === undefined || value === false) return { value: null };
  if (typeof value !== "object" || Array.isArray(value)) return { error: "Tip settings are not valid" };

  const min = blank(value.min) ? { value: tipFloor(currency) } : sellerAmount(value.min, currency, "The minimum");
  if (min.error) return min;
  const max = blank(value.max) ? { value: TIP_AMOUNT_MAX } : sellerAmount(value.max, currency, "The maximum");
  if (max.error) return max;
  if (min.value > max.value) return { error: "The minimum cannot be above the maximum" };

  const raw = Array.isArray(value.suggested)
    ? value.suggested
    : typeof value.suggested === "string"
      ? value.suggested.split(/[;\s]+/).filter(Boolean)
      : [];
  const filled = raw.filter((entry) => !blank(entry));
  if (filled.length > TIP_SUGGESTIONS_MAX) return { error: `Pick at most ${TIP_SUGGESTIONS_MAX} suggested amounts` };
  const suggested = [];
  for (const entry of filled) {
    const amount = sellerAmount(entry, currency, "A suggested amount");
    if (amount.error) return amount;
    if (amount.value < min.value || amount.value > max.value) {
      return { error: `Suggested amounts must be between ${tipAmountText(min.value, currency)} and ${tipAmountText(max.value, currency)} ${currency}` };
    }
    if (!suggested.includes(amount.value)) suggested.push(amount.value);
  }
  suggested.sort((a, b) => a - b);
  return { value: { min: min.value, max: max.value, suggested } };
}

// Stored settings are trusted only after the same checks, against the product's current currency.
export function tipSettingsOf(stored, currency) {
  if (!stored || typeof stored !== "object") return null;
  const parsed = parseTipSettings(stored, currency);
  return parsed.error ? null : parsed.value;
}

export const tipRangeError = (settings, currency) =>
  `Enter an amount from ${tipAmountText(settings.min, currency)} ${currency} to ${tipAmountText(settings.max, currency)} ${currency}.`;

// Buyer side: the amount they typed or picked, checked against the product's range.
export function parseTipAmount(value, settings, currency) {
  if (!settings) return { error: "This product has a fixed price" };
  const amount = readAmount(value);
  const whole = ZERO_DECIMAL.has(currency);
  if (!Number.isFinite(amount) || (whole && !Number.isInteger(amount))) return { error: tipRangeError(settings, currency) };
  const minor = toMinorUnits(amount, currency);
  if (Math.abs(minor / (whole ? 1 : 100) - amount) > 1e-9) return { error: tipRangeError(settings, currency) };
  if (minor < Math.max(toMinorUnits(settings.min, currency), MIN_CHARGE_MINOR) || minor > toMinorUnits(settings.max, currency)) {
    return { error: tipRangeError(settings, currency) };
  }
  return { value: fromMinorUnits(minor, currency), minor };
}

export const tipRangeText = (settings, currency) =>
  `${tipAmountText(settings.min, currency)} to ${tipAmountText(settings.max, currency)} ${currency}`;

export function publicTipSettings(settings) {
  if (!settings) return null;
  return { min: settings.min, max: settings.max, suggested: settings.suggested };
}
