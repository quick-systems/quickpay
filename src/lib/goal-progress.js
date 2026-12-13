import { ZERO_DECIMAL, isCurrency } from "@/lib/currencies";

export const GOAL_TITLE_MAX = 80;
export const GOAL_TARGET_MAX = 10000000;
export const GOAL_PRODUCTS_MAX = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

const roundFor = (value, currency) => (ZERO_DECIMAL.has(currency) ? Math.round(value) : Math.round(value * 100) / 100);

// Paid sales of the goal's products, in its currency, between its start and deadline. Full refunds and
// lost disputes drop out, partial refunds are subtracted from the sum.
export function goalSalesWhere(goal) {
  const products = [];
  if (goal?.buttonIds?.length) products.push({ source: "WEBSITE", buttonId: { in: [...goal.buttonIds] } });
  if (goal?.guildProductIds?.length) products.push({ source: "GUILD", productId: { in: [...goal.guildProductIds] } });
  if (!products.length) return null;
  return {
    sellerId: goal.ownerId,
    currency: goal.currency,
    refundedAt: null,
    createdAt: { gte: new Date(goal.startsAt), ...(goal.deadline ? { lte: new Date(goal.deadline) } : {}) },
    AND: [{ OR: products }, { OR: [{ disputeOutcome: null }, { disputeOutcome: { not: "lost" } }] }],
  };
}

export function goalProgress(goal, totals = {}, now = Date.now()) {
  const currency = goal.currency;
  const paid = Number(totals.amount ?? 0);
  const refunded = Number(totals.refunded ?? 0);
  const raised = Math.max(0, roundFor(paid - refunded, currency));
  const target = Number(goal.targetAmount);
  const deadline = goal.deadline ? new Date(goal.deadline) : null;
  return {
    raised,
    target,
    currency,
    percent: target > 0 ? Math.min(100, Math.floor((raised / target) * 1000) / 10) : 0,
    reached: target > 0 && raised >= target,
    ended: Boolean(deadline && deadline.getTime() < now),
    supporters: Number(totals.count ?? 0),
    deadline: deadline ? deadline.toISOString() : null,
  };
}

function readAmount(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const text = value.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

const plain = (value) =>
  typeof value === "string"
    ? value
        .normalize("NFKC")
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

// "2026-12-31" means until the end of that day in UTC.
export function parseDeadline(value, now = Date.now()) {
  if (value === null || value === undefined || value === "") return { value: null };
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: "Pick a valid end date" };
  const end = new Date(`${value}T23:59:59.999Z`);
  if (Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== value) return { error: "Pick a valid end date" };
  if (end.getTime() < now) return { error: "The end date has already passed" };
  if (end.getTime() > now + 3 * 366 * DAY_MS) return { error: "The end date can be at most three years away" };
  return { value: end };
}

// owned: { buttons: [{ id, currency }], guildProducts: [{ id, currency }] } the seller may link.
export function parseGoalInput(body, owned, { current = null, now = Date.now() } = {}) {
  const has = (key) => !current || Object.prototype.hasOwnProperty.call(body ?? {}, key);
  const data = {};

  if (has("title")) {
    const title = plain(body?.title);
    if (!title) return { error: "Give the goal a title" };
    if ([...title].length > GOAL_TITLE_MAX) return { error: `The title can be at most ${GOAL_TITLE_MAX} characters` };
    data.title = title;
  }

  if (has("currency")) {
    if (!isCurrency(body?.currency)) return { error: "Pick a supported currency" };
    data.currency = String(body.currency).toUpperCase();
  }
  const currency = data.currency ?? current?.currency;

  if (has("targetAmount") || data.currency) {
    const target = readAmount(has("targetAmount") ? body?.targetAmount : Number(current?.targetAmount));
    const whole = ZERO_DECIMAL.has(currency);
    if (!Number.isFinite(target) || target <= 0) return { error: "Set a target above zero" };
    if (whole && !Number.isInteger(target)) return { error: `The target in ${currency} must be a whole number` };
    if (target > GOAL_TARGET_MAX) return { error: `The target can be at most ${GOAL_TARGET_MAX}` };
    data.targetAmount = whole ? target : Math.round(target * 100) / 100;
  }

  if (has("deadline")) {
    const previous = current?.deadline ? new Date(current.deadline).toISOString().slice(0, 10) : null;
    if (body?.deadline !== previous) {
      const deadline = parseDeadline(body?.deadline, now);
      if (deadline.error) return deadline;
      data.deadline = deadline.value;
    }
  }

  if (has("buttonIds") || has("guildProductIds") || data.currency) {
    const pick = (key, list, label) => {
      const ids = has(key) ? body?.[key] : current?.[key];
      if (ids !== undefined && ids !== null && !Array.isArray(ids)) return { error: "Products must be a list" };
      const unique = [...new Set((ids ?? []).filter((id) => typeof id === "string"))];
      for (const id of unique) {
        const product = list.find((candidate) => candidate.id === id);
        if (!product) return { error: `One of the ${label} is not yours or no longer exists` };
        if (product.currency !== currency) return { error: `Every linked product must be priced in ${currency}` };
      }
      return { value: unique };
    };
    const buttons = pick("buttonIds", owned?.buttons ?? [], "checkout buttons");
    if (buttons.error) return buttons;
    const products = pick("guildProductIds", owned?.guildProducts ?? [], "Discord products");
    if (products.error) return products;
    if (!buttons.value.length && !products.value.length) return { error: "Link at least one product to the goal" };
    if (buttons.value.length + products.value.length > GOAL_PRODUCTS_MAX) return { error: `Link at most ${GOAL_PRODUCTS_MAX} products` };
    data.buttonIds = buttons.value;
    data.guildProductIds = products.value;
  }

  return { data };
}
