import { MIN_CHARGE_MINOR, ZERO_DECIMAL, isCurrency, toMinorUnits } from "@/lib/currencies";

export const CODE_PATTERN = /^[A-Z0-9_-]{2,32}$/;
export const AMOUNT_OFF_MAX = 100000;
export const MAX_SCOPED_PRODUCTS = 200;
// Stripe's shortest checkout lifetime; limited codes hold a use for this long.
export const HOLD_SECONDS = 31 * 60;
export const HOLD_GRACE_MS = 10 * 60 * 1000;

export const CODE_REASONS = ["invalid", "not_started", "expired", "used_up", "product", "currency", "minimum"];

export const normaliseCode = (value) => (typeof value === "string" ? value.trim().toUpperCase().slice(0, 64) : "");

function readAmount(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const text = value.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

function readDate(value, error = "Enter a valid end date") {
  if (value === null || value === undefined || value === "") return { value: null };
  const date = new Date(value);
  if (typeof value !== "string" || Number.isNaN(date.getTime())) return { error };
  return { value: date };
}

// Validates a discount code from the dashboard, for a website or a Discord server (the same rules for both).
// `productIds` are the products of that website or server, `current` is the stored code when editing.
export function codeInput(body, { productIds = [], current = null, now = new Date() } = {}) {
  const data = {};
  const editing = Boolean(current);

  if (!editing) {
    const code = normaliseCode(body?.code);
    if (!CODE_PATTERN.test(code)) return { error: "Code must be 2-32 letters, numbers, - or _" };
    data.code = code;
  }

  const kind = body?.kind === undefined && editing ? current.kind : body?.kind ?? "percent";
  if (kind !== "percent" && kind !== "amount") return { error: "Choose percent or a fixed amount" };

  if (kind === "percent" && (body?.percentOff !== undefined || !editing || current.kind !== "percent")) {
    const percent = Number(body?.percentOff);
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) return { error: "Discount must be a whole number from 1 to 100 percent" };
    Object.assign(data, { kind, percentOff: percent, amountOff: null, currency: null });
  }

  if (kind === "amount" && (body?.amountOff !== undefined || body?.currency !== undefined || !editing || current.kind !== "amount")) {
    const currency = String(body?.currency ?? current?.currency ?? "").toUpperCase();
    if (!isCurrency(currency)) return { error: "Choose the currency of the amount" };
    const amount = readAmount(body?.amountOff);
    if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter the amount to take off" };
    if (ZERO_DECIMAL.has(currency) && !Number.isInteger(amount)) return { error: `Amounts in ${currency} must be whole numbers` };
    if (amount > AMOUNT_OFF_MAX) return { error: `The amount can be at most ${AMOUNT_OFF_MAX}` };
    Object.assign(data, { kind, percentOff: 0, amountOff: ZERO_DECIMAL.has(currency) ? amount : Math.round(amount * 100) / 100, currency });
  }

  if (body?.maxUses !== undefined || !editing) {
    if (body?.maxUses === null || body?.maxUses === undefined || body?.maxUses === "") {
      data.maxUses = null;
    } else {
      const maxUses = Number(body.maxUses);
      if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000) return { error: "Max uses must be a whole number above 0" };
      if (editing && maxUses < current.usedCount) return { error: `This code was already used ${current.usedCount} times` };
      data.maxUses = maxUses;
    }
  }

  if (body?.expiresAt !== undefined || !editing) {
    const date = readDate(body?.expiresAt);
    if (date.error) return { error: date.error };
    if (date.value && !editing && date.value <= now) return { error: "The end date must be in the future" };
    data.expiresAt = date.value;
  }

  if (body?.startsAt !== undefined) {
    const date = readDate(body?.startsAt, "Enter a valid start date");
    if (date.error) return { error: date.error };
    // A start that already passed changes nothing, so a new code does not store one.
    data.startsAt = date.value && !editing && date.value <= now ? null : date.value;
  }
  const startsAt = data.startsAt !== undefined ? data.startsAt : current?.startsAt ?? null;
  const expiresAt = data.expiresAt !== undefined ? data.expiresAt : current?.expiresAt ?? null;
  if (startsAt && expiresAt && new Date(startsAt) >= new Date(expiresAt)) return { error: "The start must be before the last day" };

  if (body?.productIds !== undefined || !editing) {
    const list = body?.productIds ?? [];
    if (!Array.isArray(list) || list.length > MAX_SCOPED_PRODUCTS || list.some((id) => typeof id !== "string")) {
      return { error: "Choose the products this code works for" };
    }
    const unique = [...new Set(list)];
    if (unique.some((id) => !productIds.includes(id))) return { error: "One of the chosen products is not on this website" };
    data.productIds = unique;
  }

  if (editing && body?.active !== undefined) {
    if (typeof body.active !== "boolean") return { error: "active must be true or false" };
    data.active = body.active;
  }

  if (Object.keys(data).length === 0) return { error: "Nothing to update" };
  return { data };
}

// Older name, from when only websites had these rules.
export const websiteCodeInput = codeInput;

// off, scheduled (starts later), expired, used_up or live, for the dashboard's badges.
export function codeState(code, now = new Date()) {
  if (!code.active) return "off";
  if (code.startsAt && new Date(code.startsAt) > now) return "scheduled";
  if (code.expiresAt && new Date(code.expiresAt) <= now) return "expired";
  if (code.maxUses !== null && code.maxUses !== undefined && code.usedCount >= code.maxUses) return "used_up";
  return "live";
}

// What a code takes off one product. `held` counts unpaid checkouts holding a use right now.
export function applyCode(code, { productId, amountMinor, currency, held = 0, now = new Date() }) {
  if (!code || !code.active) return { ok: false, reason: "invalid" };
  if (code.startsAt && new Date(code.startsAt) > now) return { ok: false, reason: "not_started" };
  if (code.expiresAt && new Date(code.expiresAt) <= now) return { ok: false, reason: "expired" };
  if (Array.isArray(code.productIds) && code.productIds.length > 0 && !code.productIds.includes(productId)) {
    return { ok: false, reason: "product" };
  }
  if (code.maxUses !== null && code.maxUses !== undefined && code.usedCount + held >= code.maxUses) {
    return { ok: false, reason: "used_up" };
  }

  let off;
  if (code.kind === "amount") {
    if (String(code.currency).toUpperCase() !== String(currency).toUpperCase()) return { ok: false, reason: "currency" };
    off = toMinorUnits(code.amountOff, currency);
  } else {
    off = Math.round((amountMinor * Number(code.percentOff)) / 100);
  }

  const totalMinor = Math.max(amountMinor - off, Math.min(amountMinor, MIN_CHARGE_MINOR));
  const discountMinor = amountMinor - totalMinor;
  if (discountMinor <= 0) return { ok: false, reason: "minimum" };
  return { ok: true, discountMinor, totalMinor };
}

// One Stripe coupon per code and exact amount, reused by every checkout with that discount.
export function couponId(codeId, currency, discountMinor) {
  return `qp_${codeId}_${String(currency).toLowerCase()}_${discountMinor}`;
}

export function codeLabel(code) {
  if (code.kind === "amount") return { kind: "amount", amount: Number(code.amountOff), currency: code.currency };
  return { kind: "percent", percent: Number(code.percentOff) };
}
