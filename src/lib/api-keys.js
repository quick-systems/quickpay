import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// API keys for the public REST API (/api/v1). A key looks like qpk_live_<48 hex characters>. Only its SHA-256 hash
// is stored, with a short prefix (qpk_live_ab12) so the seller can tell keys apart; the key itself is shown once,
// when it is made. A key carries scopes and is checked for each request; it never grants more than the scopes it has.

export const API_KEY_PREFIX = "qpk_live_";
const SECRET_BYTES = 24;
const KEY_PATTERN = /^qpk_live_[0-9a-f]{48}$/;
const DISPLAY_CHARS = 4;

export const API_SCOPES = Object.freeze(["sales:read", "products:read", "subscriptions:read", "usage:read"]);
export const API_KEY_NAME_MAX = 60;
// A rotated key keeps working this long next to its replacement, so a deploy can switch over without downtime.
export const ROTATION_OVERLAP_MS = 24 * 3_600_000;
// Requests per key per minute.
export const API_RATE_LIMIT = 120;
export const API_RATE_WINDOW_MS = 60_000;

export const hashApiKey = (key) => createHash("sha256").update(String(key ?? ""), "utf8").digest("hex");

export const looksLikeApiKey = (value) => typeof value === "string" && KEY_PATTERN.test(value);

/** A new key: the key itself (shown once), its hash (stored) and its prefix (shown in the list). */
export function newApiKey() {
  const key = `${API_KEY_PREFIX}${randomBytes(SECRET_BYTES).toString("hex")}`;
  return { key, keyHash: hashApiKey(key), prefix: key.slice(0, API_KEY_PREFIX.length + DISPLAY_CHARS) };
}

/**
 * Whether a presented key matches a stored hash, compared in constant time so the comparison itself says nothing about
 * how much of a hash matched.
 */
export function keyMatches(key, storedHash) {
  if (typeof storedHash !== "string" || storedHash.length !== 64) return false;
  const presented = Buffer.from(hashApiKey(key), "hex");
  const stored = Buffer.from(storedHash, "hex");
  if (presented.length !== stored.length) return false;
  return timingSafeEqual(presented, stored);
}

/** The key from an Authorization: Bearer header, or null. */
export function bearerKey(header) {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(String(header ?? ""));
  return match ? match[1] : null;
}

/** Checked scopes: known ones only, each once, in catalogue order, at least one. */
export function apiScopes(value) {
  if (!Array.isArray(value) || value.length === 0) return { error: "Choose at least one scope" };
  const asked = new Set();
  for (const scope of value) {
    if (!API_SCOPES.includes(scope)) return { error: "Unknown API scope" };
    asked.add(scope);
  }
  return { value: API_SCOPES.filter((scope) => asked.has(scope)) };
}

/** A checked key name. */
export function apiKeyName(value) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: "Name the key" };
  if (name.length > API_KEY_NAME_MAX) return { error: `The name can be at most ${API_KEY_NAME_MAX} characters` };
  return { value: name };
}

/** active, expired or revoked. */
export function keyState(key, now = new Date()) {
  if (key.revokedAt) return "revoked";
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= new Date(now).getTime()) return "expired";
  return "active";
}

/** The filter for keys that still authenticate (or will until their overlap ends): they count toward the plan limit. */
export const liveKeyWhere = (sellerId, now = new Date()) => ({
  sellerId,
  revokedAt: null,
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

/** What the dashboard shows of a key. Never its hash. */
export function publicKey(key, now = new Date()) {
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    scopes: key.scopes ?? [],
    state: keyState(key, now),
    createdAt: key.createdAt,
    lastUsedAt: key.lastUsedAt ?? null,
    expiresAt: key.expiresAt ?? null,
    revokedAt: key.revokedAt ?? null,
  };
}

/** The UTC day a request is counted on, as the date column stores it. */
export const usageDay = (now = new Date()) => new Date(`${new Date(now).toISOString().slice(0, 10)}T00:00:00.000Z`);
