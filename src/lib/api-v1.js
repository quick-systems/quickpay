import { prisma } from "@/lib/prisma";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { API_RATE_LIMIT, API_RATE_WINDOW_MS, bearerKey, hashApiKey, keyMatches, keyState, looksLikeApiKey, usageDay } from "@/lib/api-keys";

// The front door of the public REST API (/api/v1): every request names a key in Authorization: Bearer, and is answered
// in JSON. In order: the key must exist and be active (401), each key has its own rate limit (429, with X-RateLimit-*
// headers on every answer after that), the seller's plan must include API access (403, saying which plan does), and
// the key must carry the scope the endpoint needs (403). Only then is the request counted for the developers page.

// Wrong keys from one address are limited apart from any key, so guessing costs time and never touches a real key's
// allowance.
const FAILED_AUTH_LIMIT = 30;
const LAST_USED_EVERY_MS = 60_000;

const NO_STORE = { "Cache-Control": "no-store" };

export function apiJson(body, { status = 200, headers = {} } = {}) {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function apiError(status, code, message, { headers = {}, ...extra } = {}) {
  return apiJson({ error: { code, message, ...extra } }, { status, headers });
}

const rateHeaders = (limit) => {
  const headers = { "X-RateLimit-Limit": String(API_RATE_LIMIT) };
  if (limit.remaining != null) headers["X-RateLimit-Remaining"] = String(limit.remaining);
  else if (!limit.ok) headers["X-RateLimit-Remaining"] = "0";
  if (limit.resetAt) headers["X-RateLimit-Reset"] = String(Math.ceil(new Date(limit.resetAt).getTime() / 1000));
  return headers;
};

async function refuseKey(request, limiter, code, message) {
  const failed = await limiter(`api-auth-fail:${clientIp(request)}`, { limit: FAILED_AUTH_LIMIT, windowMs: 60_000 });
  if (!failed.ok) return apiError(429, "rate_limited", "Too many requests with invalid API keys. Wait a minute.", { headers: { "Retry-After": String(failed.retryAfter) } });
  return apiError(401, code, message, { headers: { "WWW-Authenticate": 'Bearer realm="quickpay"' } });
}

// Counting is best effort: a failed counter write never fails the request it counts.
async function countRequest(db, key, now) {
  const day = usageDay(now);
  const writes = [
    db.apiKeyUsage.upsert({
      where: { keyId_day: { keyId: key.id, day } },
      create: { keyId: key.id, day, requests: 1 },
      update: { requests: { increment: 1 } },
    }),
  ];
  if (!key.lastUsedAt || now.getTime() - new Date(key.lastUsedAt).getTime() > LAST_USED_EVERY_MS) {
    writes.push(db.apiKey.updateMany({ where: { id: key.id }, data: { lastUsedAt: now } }));
  }
  const results = await Promise.allSettled(writes);
  for (const result of results) if (result.status === "rejected") console.error("API usage could not be counted:", result.reason?.message || result.reason);
}

/**
 * Checks a request for a scope. Returns { response } to answer with, or { key, seller, headers } where headers are the
 * rate limit headers every answer to this request carries.
 */
export async function authenticate(request, scope, { db = prisma, limiter = rateLimit, now = new Date() } = {}) {
  const presented = bearerKey(request.headers.get("authorization"));
  if (!presented) return { response: await refuseKey(request, limiter, "missing_api_key", "Send your API key as Authorization: Bearer <key>.") };
  if (!looksLikeApiKey(presented)) return { response: await refuseKey(request, limiter, "invalid_api_key", "This API key is not valid.") };

  const key = await db.apiKey.findUnique({
    where: { keyHash: hashApiKey(presented) },
    select: { id: true, sellerId: true, keyHash: true, scopes: true, expiresAt: true, revokedAt: true, lastUsedAt: true },
  });
  if (!key || !keyMatches(presented, key.keyHash)) return { response: await refuseKey(request, limiter, "invalid_api_key", "This API key is not valid.") };
  const state = keyState(key, now);
  if (state === "revoked") return { response: await refuseKey(request, limiter, "api_key_revoked", "This API key was revoked.") };
  if (state === "expired") return { response: await refuseKey(request, limiter, "api_key_expired", "This API key expired after it was rotated. Use its replacement.") };

  const seller = await db.user.findUnique({ where: { id: key.sellerId }, select: { id: true, deletedAt: true, deletionRequestedAt: true, ...PLAN_FIELDS } });
  if (!seller || seller.deletedAt || seller.deletionRequestedAt) return { response: await refuseKey(request, limiter, "invalid_api_key", "This API key is not valid.") };

  const limit = await limiter(`api-key:${key.id}`, { limit: API_RATE_LIMIT, windowMs: API_RATE_WINDOW_MS });
  const headers = rateHeaders(limit);
  if (!limit.ok) {
    return { response: apiError(429, "rate_limited", `Rate limit of ${API_RATE_LIMIT} requests per minute reached for this key.`, { headers: { ...headers, "Retry-After": String(limit.retryAfter) } }) };
  }

  // Keys are kept when a plan ends: they answer again as soon as the plan includes API access.
  const plan = featureCheck(seller, "apiAccess");
  if (!plan.allowed) {
    return {
      response: apiError(403, "plan_required", `${plan.message} Your API keys are kept and work again after an upgrade.`, {
        headers,
        upgrade: plan.upgrade ? { plan: plan.upgrade.key ?? plan.upgrade.id, name: plan.upgrade.name } : null,
      }),
    };
  }
  if (scope && !(key.scopes ?? []).includes(scope)) {
    return { response: apiError(403, "insufficient_scope", `This API key does not have the ${scope} scope.`, { headers, required_scope: scope }) };
  }

  await countRequest(db, key, now);
  return { key, seller, headers };
}

/** Runs a handler for an authenticated request with the scope, and adds the rate limit headers to its answer. */
export async function withApiKey(request, scope, handler, options = {}) {
  const auth = await authenticate(request, scope, options);
  if (auth.response) return auth.response;
  try {
    const result = await handler(auth);
    if (result instanceof Response) {
      for (const [name, value] of Object.entries(auth.headers)) result.headers.set(name, value);
      return result;
    }
    return apiJson(result, { headers: auth.headers });
  } catch (error) {
    console.error("public API request failed:", error?.message || error);
    return apiError(500, "server_error", "Something went wrong on our side. Try again.", { headers: auth.headers });
  }
}
