import crypto from "node:crypto";

import { webhookTarget } from "@/lib/deliver-webhook";
import { lockSeller } from "@/lib/plan-usage";
import { sealSecret } from "@/lib/stored-secret";
import { recordAndSend } from "@/lib/webhook-deliveries";
import {
  ENDPOINT_DESCRIPTION_MAX,
  ENDPOINT_SECRET_PREFIX,
  ENDPOINT_URL_MAX,
  endpointState,
  extraEndpointLimit,
  extraEndpointsCheck,
  liveEndpointIds,
} from "@/lib/webhook-endpoints";
import { endpointEvents } from "@/lib/webhook-events";

// Managing a website's extra webhook endpoints from the dashboard: checked input, the plan gate on creating and
// switching on, secrets shown once, signed test events, and health over the last days.

export const HEALTH_DAYS = 7;

/** The fields a seller may set on an endpoint, checked. With partial, only the fields present are returned. */
export function endpointInput(body, { partial = false } = {}) {
  const data = {};
  const source = body && typeof body === "object" ? body : {};
  if (!partial || "url" in source) {
    const raw = String(source.url ?? "").trim();
    if (!raw || raw.length > ENDPOINT_URL_MAX) return { error: "Enter a valid https webhook URL" };
    // The same rule as the primary endpoint: https only (plain http to localhost outside production). Private and
    // internal addresses are refused when the event is sent, after the name is resolved, exactly as for the primary.
    const target = webhookTarget(raw);
    if (!target) return { error: "Enter a valid https webhook URL" };
    data.url = target.toString();
  }
  if (!partial || "description" in source) {
    const text = String(source.description ?? "").trim();
    if (text.length > ENDPOINT_DESCRIPTION_MAX) return { error: `The description can be at most ${ENDPOINT_DESCRIPTION_MAX} characters` };
    data.description = text || null;
  }
  if (!partial || "events" in source) {
    const events = endpointEvents(source.events ?? []);
    if (events.error) return { error: events.error };
    data.events = events.value;
  }
  if (partial && "enabled" in source) {
    if (typeof source.enabled !== "boolean") return { error: "Enabled must be true or false" };
    data.enabled = source.enabled;
  }
  return { data };
}

export const newEndpointSecret = () => `${ENDPOINT_SECRET_PREFIX}${crypto.randomBytes(24).toString("hex")}`;

// Ids follow the database default (whe_ and 16 hex characters); made here so the secret can be sealed to its row
// in the same insert.
const newEndpointId = () => `whe_${crypto.randomBytes(8).toString("hex")}`;

/** What the dashboard and API answers show of an endpoint. Never its secret. */
export function publicEndpoint(endpoint, liveIds) {
  return {
    id: endpoint.id,
    url: endpoint.url,
    description: endpoint.description ?? null,
    events: endpoint.events ?? [],
    enabled: endpoint.enabled,
    state: endpointState(endpoint, liveIds),
    consecutiveFailures: endpoint.consecutiveFailures ?? 0,
    lastSuccessAt: endpoint.lastSuccessAt ?? null,
    lastFailureAt: endpoint.lastFailureAt ?? null,
    createdAt: endpoint.createdAt,
  };
}

export const ENDPOINT_SELECT = Object.freeze({
  id: true,
  websiteId: true,
  url: true,
  description: true,
  events: true,
  enabled: true,
  consecutiveFailures: true,
  lastSuccessAt: true,
  lastFailureAt: true,
  createdAt: true,
});

/** The website's extra endpoints, oldest first, each with its state under the seller's plan. */
export async function listEndpoints(db, { websiteId, seller }) {
  const endpoints = await db.webhookEndpoint.findMany({ where: { websiteId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: ENDPOINT_SELECT });
  const live = liveEndpointIds(endpoints, seller);
  return endpoints.map((endpoint) => publicEndpoint(endpoint, live));
}

const refused = (check, extra = {}) => ({
  refused: { message: check.message, code: "plan_feature", upgrade: check.upgrade ?? null, ...extra },
});

/**
 * Adds an extra endpoint. Inside one transaction the seller row is locked, the plan is checked and the endpoints are
 * counted, so two requests at once cannot both take the last place. Returns { endpoint, secret } (the only time the
 * secret is given out), { refused } or { closed }.
 */
export async function createEndpoint(db, { websiteId, sellerId, input }) {
  return db.$transaction(async (tx) => {
    const seller = await lockSeller(tx, sellerId);
    if (!seller) return { closed: true };
    const check = extraEndpointsCheck(seller);
    if (!check.allowed) return refused(check);
    const limit = extraEndpointLimit(seller);
    const used = await tx.webhookEndpoint.count({ where: { websiteId } });
    if (used >= limit) {
      return {
        refused: {
          message: `Your plan includes ${limit + 1} webhook endpoints per website, the primary one and ${limit} more.`,
          code: "plan_limit",
          upgrade: null,
          limit,
          used,
        },
      };
    }
    const id = newEndpointId();
    const secret = newEndpointSecret();
    const created = await tx.webhookEndpoint.create({
      data: { id, websiteId, sellerId, enabled: true, ...input, secret: sealSecret("webhookEndpointSecret", id, secret) },
      select: ENDPOINT_SELECT,
    });
    const live = liveEndpointIds([created], seller);
    return { endpoint: publicEndpoint(created, live), secret };
  });
}

/**
 * Changes an endpoint. Switching one on is refused while the plan does not allow extra endpoints; everything else
 * (address, description, events, switching off) stays possible, so a paused endpoint can be prepared for later.
 */
export async function updateEndpoint(db, { websiteId, sellerId, endpointId, input }) {
  return db.$transaction(async (tx) => {
    const seller = await lockSeller(tx, sellerId);
    if (!seller) return { closed: true };
    const current = await tx.webhookEndpoint.findFirst({ where: { id: endpointId, websiteId }, select: { id: true, enabled: true } });
    if (!current) return { missing: true };
    if (input.enabled === true && !current.enabled) {
      const check = extraEndpointsCheck(seller);
      if (!check.allowed) return refused(check);
    }
    await tx.webhookEndpoint.update({ where: { id: endpointId }, data: input });
    const all = await tx.webhookEndpoint.findMany({ where: { websiteId }, select: ENDPOINT_SELECT });
    const live = liveEndpointIds(all, seller);
    return { endpoint: publicEndpoint(all.find((row) => row.id === endpointId), live) };
  });
}

/** A new signing secret for an endpoint, sealed to its row. The old one stops working at once. */
export async function rotateEndpointSecret(db, { websiteId, endpointId }) {
  const secret = newEndpointSecret();
  const updated = await db.webhookEndpoint.updateMany({
    where: { id: endpointId, websiteId },
    data: { secret: sealSecret("webhookEndpointSecret", endpointId, secret) },
  });
  return updated.count ? { secret } : { missing: true };
}

/**
 * Sends a signed test event to one endpoint and records it in the delivery history, whatever the endpoint's event list.
 * A paused or switched off endpoint is tested too: the seller checks it works before switching it on.
 */
export async function sendEndpointTest(db, { endpoint, secret, sellerId }) {
  return recordAndSend({
    url: endpoint.url,
    secret,
    event: "test",
    data: { website_id: endpoint.websiteId, endpoint_id: endpoint.id, message: "This is a test event from quickpay." },
    websiteId: endpoint.websiteId,
    sellerId,
    endpointId: endpoint.id,
    test: true,
    db,
  });
}

/** Success rate, average time and last problem per endpoint (key "primary" for the website's own) from attempt rows. */
export function healthOf(totals, problems) {
  const health = new Map();
  for (const row of totals ?? []) {
    const attempts = Number(row.attempts ?? 0);
    const succeeded = Number(row.succeeded ?? 0);
    health.set(row.endpointId ?? "primary", {
      attempts,
      succeeded,
      successRate: attempts ? Math.round((succeeded / attempts) * 1000) / 10 : null,
      averageMs: row.avgMs == null ? null : Math.round(Number(row.avgMs)),
      lastError: null,
      lastErrorAt: null,
    });
  }
  for (const row of problems ?? []) {
    const entry = health.get(row.endpointId ?? "primary");
    if (!entry) continue;
    entry.lastError = row.error ?? null;
    entry.lastErrorAt = row.createdAt ?? null;
  }
  return health;
}

/** Health of every endpoint of a website over the last HEALTH_DAYS days, from the recorded attempts. */
export async function endpointHealth(db, { websiteId, now = new Date() }) {
  const since = new Date(now.getTime() - HEALTH_DAYS * 86_400_000);
  const [totals, problems] = await Promise.all([
    db.$queryRaw`
      SELECT d."endpointId" AS "endpointId", count(*)::int AS "attempts",
        (count(*) FILTER (WHERE a."httpStatus" BETWEEN 200 AND 299))::int AS "succeeded",
        round(avg(a."durationMs"))::int AS "avgMs"
      FROM "quicksystems"."webhook_delivery_attempts" a
      JOIN "quicksystems"."webhook_deliveries" d ON d."id" = a."deliveryId"
      WHERE d."websiteId" = ${websiteId} AND a."createdAt" >= ${since}
      GROUP BY d."endpointId"`,
    db.$queryRaw`
      SELECT DISTINCT ON (d."endpointId") d."endpointId" AS "endpointId", a."error" AS "error", a."createdAt" AS "createdAt"
      FROM "quicksystems"."webhook_delivery_attempts" a
      JOIN "quicksystems"."webhook_deliveries" d ON d."id" = a."deliveryId"
      WHERE d."websiteId" = ${websiteId} AND a."createdAt" >= ${since} AND a."error" IS NOT NULL
      ORDER BY d."endpointId", a."createdAt" DESC`,
  ]);
  return healthOf(totals, problems);
}

/** What the dashboard is told about a test event: whether the endpoint took it, and what it answered or why not. */
export const testSummary = (result) => ({
  delivered: Boolean(result?.ok),
  status: result?.status ?? null,
  reason: result?.ok ? null : result?.reason ?? (result?.status ? `http_${result.status}` : "error"),
  deliveryId: result?.deliveryId ?? null,
});
