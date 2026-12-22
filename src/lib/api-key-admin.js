import { featureCheck, quickpayLimits } from "@/lib/plan-features";
import { lockSeller } from "@/lib/plan-usage";
import { ROTATION_OVERLAP_MS, liveKeyWhere, newApiKey, publicKey, usageDay } from "@/lib/api-keys";

// Managing a seller's API keys from the dashboard (owner only). Creating a key needs the plan's API access and a free
// place under its key limit; keys that exist are never deleted when the plan changes, they only stop authenticating
// until the plan allows API access again.

export const USAGE_DAYS = 14;

const KEY_SELECT = Object.freeze({ id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true, expiresAt: true, revokedAt: true });

/**
 * Marks keys whose rotation overlap has ended as revoked, so the plan count (revokedAt null) only counts keys that
 * still work. Run before keys are listed or counted.
 */
export async function retireExpiredKeys(db, sellerId, now = new Date()) {
  await db.apiKey.updateMany({ where: { sellerId, revokedAt: null, expiresAt: { lte: now } }, data: { revokedAt: now } });
}

/** Whether one more key fits: the plan has API access and the live keys are under its limit. */
export function keyCheck(seller, used) {
  const feature = featureCheck(seller, "apiAccess");
  if (!feature.allowed) return { allowed: false, code: "plan_feature", message: feature.message, upgrade: feature.upgrade };
  const limit = quickpayLimits(seller).apiKeys;
  if (used >= limit) return { allowed: false, code: "plan_limit", message: `Your plan includes ${limit} API keys. Revoke one to make another.`, upgrade: null, limit, used };
  return { allowed: true, limit, used };
}

async function makeKey(tx, { sellerId, createdById, name, scopes, now }) {
  const made = newApiKey();
  const row = await tx.apiKey.create({
    data: { sellerId, createdById, name, scopes, prefix: made.prefix, keyHash: made.keyHash, createdAt: now },
    select: KEY_SELECT,
  });
  return { key: publicKey(row, now), secret: made.key };
}

/**
 * Makes a key. The seller row is locked while the keys are counted, so two requests at once cannot both take the last
 * place. Returns { key, secret } (the only time the key is given out), { refused } or { closed }.
 */
export async function createApiKey(db, { sellerId, createdById, name, scopes, now = new Date() }) {
  return db.$transaction(async (tx) => {
    const seller = await lockSeller(tx, sellerId);
    if (!seller) return { closed: true };
    await retireExpiredKeys(tx, sellerId, now);
    const used = await tx.apiKey.count({ where: liveKeyWhere(sellerId, now) });
    const check = keyCheck(seller, used);
    if (!check.allowed) return { refused: check };
    return makeKey(tx, { sellerId, createdById, name, scopes, now });
  });
}

/**
 * Replaces a key with a new one with the same name and scopes. With overlap, the old key keeps working for
 * ROTATION_OVERLAP_MS; without it, it stops at once. The replacement takes the old key's place under the limit, so
 * rotating works with every place taken.
 */
export async function rotateApiKey(db, { sellerId, createdById, keyId, overlap = true, now = new Date() }) {
  return db.$transaction(async (tx) => {
    const seller = await lockSeller(tx, sellerId);
    if (!seller) return { closed: true };
    const current = await tx.apiKey.findFirst({ where: { id: keyId, sellerId }, select: { ...KEY_SELECT } });
    if (!current) return { missing: true };
    if (current.revokedAt || (current.expiresAt && current.expiresAt <= now)) return { inactive: true };
    await retireExpiredKeys(tx, sellerId, now);
    const used = await tx.apiKey.count({ where: { ...liveKeyWhere(sellerId, now), NOT: { id: keyId } } });
    const check = keyCheck(seller, used);
    if (!check.allowed) return { refused: check };
    const until = overlap ? new Date(now.getTime() + ROTATION_OVERLAP_MS) : now;
    await tx.apiKey.update({ where: { id: keyId }, data: overlap ? { expiresAt: until } : { expiresAt: now, revokedAt: now } });
    const made = await makeKey(tx, { sellerId, createdById, name: current.name, scopes: current.scopes, now });
    return { ...made, previous: { id: keyId, expiresAt: until } };
  });
}

/** Revokes a key at once. A revoked key never works again, whatever the plan. */
export async function revokeApiKey(db, { sellerId, keyId, now = new Date() }) {
  const revoked = await db.apiKey.updateMany({ where: { id: keyId, sellerId, revokedAt: null }, data: { revokedAt: now } });
  if (revoked.count) return { revoked: true };
  const exists = await db.apiKey.findFirst({ where: { id: keyId, sellerId }, select: { id: true } });
  return exists ? { revoked: true } : { missing: true };
}

/** Every key of the seller, newest first, as the dashboard shows them. */
export async function listApiKeys(db, { sellerId, now = new Date() }) {
  await retireExpiredKeys(db, sellerId, now);
  const keys = await db.apiKey.findMany({ where: { sellerId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: KEY_SELECT });
  return keys.map((key) => publicKey(key, now));
}

/** Requests per key per UTC day over the last USAGE_DAYS days, oldest day first, with every day present. */
export async function keyUsage(db, { sellerId, keyIds = null, days = USAGE_DAYS, now = new Date() }) {
  const today = usageDay(now);
  const since = new Date(today.getTime() - (days - 1) * 86_400_000);
  const rows = await db.apiKeyUsage.findMany({
    where: { day: { gte: since }, key: { sellerId }, ...(keyIds ? { keyId: { in: keyIds } } : {}) },
    select: { keyId: true, day: true, requests: true },
  });
  return usageSeries(rows, { since, days });
}

/** Pure: rows of { keyId, day, requests } into per-day totals and per-key series. */
export function usageSeries(rows, { since, days }) {
  const dates = Array.from({ length: days }, (_, index) => new Date(since.getTime() + index * 86_400_000).toISOString().slice(0, 10));
  const totals = Object.fromEntries(dates.map((date) => [date, 0]));
  const perKey = {};
  for (const row of rows ?? []) {
    const date = new Date(row.day).toISOString().slice(0, 10);
    if (!(date in totals)) continue;
    totals[date] += Number(row.requests ?? 0);
    perKey[row.keyId] ??= Object.fromEntries(dates.map((day) => [day, 0]));
    perKey[row.keyId][date] += Number(row.requests ?? 0);
  }
  return { days: dates.map((date) => ({ date, requests: totals[date] })), perKey };
}
