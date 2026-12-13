import { MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, isCurrency, toMinorUnits } from "@/lib/currencies";
import { roleProblem } from "@/lib/roles";
import { parseTipSettings, tipSettingsOf } from "@/lib/tip-input";

export const ROLES_NOT_SYNCED =
  "quickpay has not seen this server's roles yet. Make sure the bot is in the server and online, then try again in a minute.";

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function optionalInt(value, { min, max, label }) {
  if (value === undefined || value === null || value === "") return { value: null };
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    return { error: `${label} must be a whole number between ${min} and ${max}` };
  }
  return { value: number };
}

export function parseProductInput(body, guild, { partial = false, current = null } = {}) {
  const data = {};
  const has = (key) => !partial || Object.prototype.hasOwnProperty.call(body ?? {}, key);

  if (has("name")) {
    const name = text(body?.name, 80);
    if (!name) return { error: "Give the product a name" };
    data.name = name;
  }

  if (has("description")) data.description = text(body?.description, 300) || null;

  if (has("currency")) {
    if (!isCurrency(body?.currency)) return { error: "Pick a supported currency" };
    data.currency = String(body.currency).toUpperCase();
  }

  if (has("tip") || (has("currency") && current?.tipSettings)) {
    const currency = data.currency ?? current?.currency ?? "PLN";
    const tip = parseTipSettings(has("tip") ? body?.tip ?? null : current.tipSettings, currency);
    if (tip.error) return { error: tip.error };
    data.tipSettings = tip.value;
    if (tip.value) data.price = tip.value.suggested[0] ?? tip.value.min;
  }

  if ((has("price") || has("currency")) && !data.tipSettings) {
    const currency = data.currency ?? current?.currency ?? "PLN";
    const price = Number(has("price") ? body?.price : current?.price);
    const wholeUnits = ZERO_DECIMAL.has(currency);
    const floor = fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(wholeUnits ? 0 : 2);
    if (!Number.isFinite(price) || toMinorUnits(price, currency) < MIN_CHARGE_MINOR) {
      return { error: `Price must be at least ${floor} ${currency}` };
    }
    if (wholeUnits && !Number.isInteger(price)) return { error: `Price in ${currency} must be a whole number` };
    if (price > 100000) return { error: "Price can be at most 100000" };
    data.price = wholeUnits ? price : Math.round(price * 100) / 100;
  }

  if (has("active")) data.active = body?.active !== false;

  if (has("grantRoleId")) {
    const roleId = text(body?.grantRoleId, 25) || null;
    if (roleId) {
      if (!/^\d{5,25}$/.test(roleId)) return { error: "That is not a valid role" };
      if (!Array.isArray(guild?.roles)) return { error: ROLES_NOT_SYNCED };
      const role = guild.roles.find((candidate) => candidate.id === roleId);
      const problem = roleProblem(role, {
        guildId: guild.id,
        botPosition: typeof guild.botRolePosition === "number" ? guild.botRolePosition : undefined,
      });
      if (problem) return { error: problem };
    }
    data.grantRoleId = roleId;
  }

  if (has("roleDurationDays")) {
    const parsed = optionalInt(body?.roleDurationDays, { min: 1, max: 3650, label: "Role duration" });
    if (parsed.error) return parsed;
    data.roleDurationDays = parsed.value;
  }

  if (has("perUserLimit")) {
    const parsed = optionalInt(body?.perUserLimit, { min: 1, max: 1000, label: "Limit per buyer" });
    if (parsed.error) return parsed;
    data.perUserLimit = parsed.value;
  }

  if (has("deliveryMessage")) data.deliveryMessage = text(body?.deliveryMessage, 1500) || null;
  if (has("useCodes")) data.useCodes = body?.useCodes === true;

  const merged = { ...(current ?? {}), ...data };
  if (!merged.grantRoleId) data.roleDurationDays = null;
  if (!merged.grantRoleId && !merged.deliveryMessage && !merged.useCodes && !merged.tipSettings) {
    return { error: "Choose what the buyer gets: a role, a message, a unique code, or a mix" };
  }

  return { data };
}

export const PRODUCT_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  currency: true,
  active: true,
  grantRoleId: true,
  roleDurationDays: true,
  deliveryMessage: true,
  useCodes: true,
  perUserLimit: true,
  tipSettings: true,
  createdAt: true,
};

export const serialiseProduct = ({ tipSettings, ...product }) => ({
  ...product,
  tip: tipSettingsOf(tipSettings, product.currency),
  price: Number(product.price),
  createdAt: product.createdAt instanceof Date ? product.createdAt.toISOString() : product.createdAt,
});
