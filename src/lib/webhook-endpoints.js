import { PLAN_FIELDS, featureCheck, quickpayLimits } from "@/lib/plan-features";
import { webhookEndpointSecret } from "@/lib/stored-secret";
import { subscribesTo } from "@/lib/webhook-events";

// Extra webhook endpoints of a website (Network). The website's own webhookUrl is its primary endpoint and keeps
// working on every plan; quickpayLimits(seller).webhookEndpoints counts it, so a plan with 5 endpoints allows 4 extra.
//
// Extra endpoints are configuration, never customer data: when the plan no longer allows them they are kept exactly as
// they are but paused, so nothing is sent to them and their queued retries stop. They resume by themselves after an
// upgrade. Where a plan allows fewer than exist (only possible if limits shrink), the oldest enabled ones keep working.

export const ENDPOINT_DESCRIPTION_MAX = 120;
export const ENDPOINT_URL_MAX = 2048;
export const ENDPOINT_SECRET_PREFIX = "whsec_";

/** How many endpoints a website may have besides its primary one on this plan. */
export const extraEndpointLimit = (seller) => Math.max(0, Number(quickpayLimits(seller ?? "BASIC").webhookEndpoints ?? 1) - 1);

/** Whether the plan lets extra endpoints receive events at all, with the upgrade hint when it does not. */
export function extraEndpointsCheck(seller) {
  const check = featureCheck(seller ?? "BASIC", "webhookEndpoints");
  return { ...check, allowed: check.allowed && extraEndpointLimit(seller) > 0, limit: extraEndpointLimit(seller) };
}

const byAge = (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || String(a.id).localeCompare(String(b.id));

/** The ids of the endpoints that may receive events now: enabled ones, oldest first, as many as the plan allows. */
export function liveEndpointIds(endpoints, seller) {
  if (!extraEndpointsCheck(seller).allowed) return new Set();
  const enabled = (endpoints ?? []).filter((endpoint) => endpoint.enabled).sort(byAge);
  return new Set(enabled.slice(0, extraEndpointLimit(seller)).map((endpoint) => endpoint.id));
}

/** active, disabled (switched off by the seller) or paused (the plan does not allow it now). */
export function endpointState(endpoint, liveIds) {
  if (!endpoint.enabled) return "disabled";
  return liveIds.has(endpoint.id) ? "active" : "paused";
}

async function sellerPlan(db, sellerId) {
  return db.user.findUnique({ where: { id: sellerId }, select: { id: true, deletedAt: true, ...PLAN_FIELDS } });
}

/**
 * The extra endpoints an event goes to now, with their opened secrets: enabled, allowed by the plan and subscribed to
 * the event. Test events never fan out; they go to the one endpoint they were asked for.
 */
export async function fanoutTargets(db, { websiteId, sellerId, event }) {
  if (!db?.webhookEndpoint || event === "test") return [];
  const endpoints = await db.webhookEndpoint.findMany({
    where: { websiteId, enabled: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, url: true, secret: true, events: true, enabled: true, createdAt: true },
  });
  if (!endpoints.length) return [];
  const seller = await sellerPlan(db, sellerId);
  if (!seller || seller.deletedAt) return [];
  const live = liveEndpointIds(endpoints, seller);
  const targets = [];
  for (const endpoint of endpoints) {
    if (!live.has(endpoint.id) || !subscribesTo(endpoint.events, event)) continue;
    const secret = webhookEndpointSecret(endpoint);
    // A secret that cannot be opened (a missing key) is logged by openSecret; nothing unsigned is ever sent.
    if (!secret) continue;
    targets.push({ id: endpoint.id, url: endpoint.url, secret });
  }
  return targets;
}

/**
 * Where a queued delivery for an extra endpoint goes now: the endpoint's current address and secret, or the reason
 * nothing is sent (removed, switched off, paused by the plan).
 */
export async function endpointTarget(db, { endpointId, sellerId }) {
  const endpoint = await db.webhookEndpoint.findUnique({
    where: { id: endpointId },
    select: { id: true, websiteId: true, url: true, secret: true, enabled: true, createdAt: true },
  });
  if (!endpoint) return { reason: "endpoint_removed" };
  if (!endpoint.enabled) return { reason: "endpoint_disabled" };
  const seller = await sellerPlan(db, sellerId);
  if (!seller || seller.deletedAt) return { reason: "endpoint_paused" };
  if (!extraEndpointsCheck(seller).allowed) return { reason: "endpoint_paused" };
  // Which enabled endpoints fit the plan's count depends on their siblings: the oldest ones keep working.
  const siblings = await db.webhookEndpoint.findMany({
    where: { websiteId: endpoint.websiteId, enabled: true },
    select: { id: true, enabled: true, createdAt: true },
  });
  if (!liveEndpointIds(siblings, seller).has(endpoint.id)) return { reason: "endpoint_paused" };
  const secret = webhookEndpointSecret(endpoint);
  if (!secret) return { reason: "not_configured" };
  return { url: endpoint.url, secret };
}

/** The idempotency key of one logical event at one extra endpoint; the primary endpoint keeps the key as it is. */
export const endpointDedupeKey = (dedupeKey, endpointId) => (dedupeKey && endpointId ? `${dedupeKey}@${endpointId}` : dedupeKey ?? null);
