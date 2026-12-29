import { prisma } from "@/lib/prisma";
import { attemptWebhook, newEventId, webhookBody } from "@/lib/deliver-webhook";
import { DataBoxError, openText, sealText } from "@/lib/data-box";
import { quickpayLimits, PLAN_FIELDS } from "@/lib/plan-features";
import { websiteWebhookSecret } from "@/lib/stored-secret";
import { endpointDedupeKey, endpointTarget, fanoutTargets } from "@/lib/webhook-endpoints";

// The life of a website webhook delivery:
//   pending   recorded, the first attempt is running or about to run
//   retrying  an attempt failed and another is scheduled (nextAttemptAt)
//   delivered the endpoint answered 2xx
//   failed    every automatic attempt failed, or the website has no usable endpoint any more
// Delivery is at least once: an attempt cut off after the endpoint received it is sent again, with the
// same event id in the body and X-Quickpay-Event-Id, which is what receivers deduplicate on.
//
// One logical event goes to the website's primary endpoint (its webhookUrl, endpointId null) and to each extra
// endpoint (Network) that is live and subscribed to it, as one delivery per endpoint. Each delivery has its own event
// id and its own idempotency key, so a replayed Stripe event sends nothing again to any endpoint.

export const MAX_AUTO_ATTEMPTS = 8;
export const MAX_TOTAL_ATTEMPTS = 20;
// Waits after attempt 1, 2, 3 ... (about 45 hours in all before a delivery is given up).
export const RETRY_DELAYS_MS = Object.freeze([60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000, 24 * 3_600_000]);
export const LEASE_MS = 2 * 60_000;
// Bodies of delivered events are only needed for a short look in the dashboard.
export const DELIVERED_BODY_DAYS = 3;
export const HISTORY_CAP_PER_WEBSITE = 10_000;
// Configuration problems a retry cannot fix until the seller changes something.
const PERMANENT = new Set(["not_configured", "invalid_url", "blocked_host"]);
export const DELIVERY_STATUSES = Object.freeze(["pending", "retrying", "delivered", "failed"]);

const DAY_MS = 86_400_000;
const bodyContext = (eventId) => `webhook-body:${eventId}`;

/** When the next automatic attempt runs after `attempts` attempts, or null when there is none left. */
export function nextRetryAt(attempts, now = Date.now(), random = Math.random) {
  if (attempts >= MAX_AUTO_ATTEMPTS) return null;
  const base = RETRY_DELAYS_MS[Math.min(attempts, RETRY_DELAYS_MS.length) - 1];
  if (!base) return null;
  // Up to 10% either way, so endpoints coming back up are not hit by every queued delivery at once.
  const jitter = base * 0.1 * (random() * 2 - 1);
  return new Date(Number(now) + Math.round(base + jitter));
}

/** Where a delivery stands after an attempt. Pure, so the lifecycle is tested without a database. */
export function afterAttempt({ ok, reason = null, attempts, test = false }, now = Date.now(), random = Math.random) {
  if (ok) return { status: "delivered", nextAttemptAt: null, deliveredAt: new Date(Number(now)) };
  // Test events report straight back to the seller, and a broken endpoint setting waits for the seller to fix it.
  if (test || PERMANENT.has(reason)) return { status: "failed", nextAttemptAt: null, deliveredAt: null };
  const next = nextRetryAt(attempts, now, random);
  return next ? { status: "retrying", nextAttemptAt: next, deliveredAt: null } : { status: "failed", nextAttemptAt: null, deliveredAt: null };
}

/** Whether a seller may send a delivery again by hand. Delivered events are not resent, so nothing is fulfilled twice. */
export const canRetry = (delivery) =>
  Boolean(delivery) && (delivery.status === "failed" || delivery.status === "retrying") && Boolean(delivery.payload) && delivery.attempts < MAX_TOTAL_ATTEMPTS;

/**
 * Whether a seller may replay a delivery on purpose: any settled delivery whose body is still kept, delivered ones
 * included (for a receiver that lost what it stored). The receiver deduplicates on the unchanged event id.
 */
export const canReplay = (delivery) =>
  Boolean(delivery) && (delivery.status === "delivered" || delivery.status === "failed") && Boolean(delivery.payload) && delivery.attempts < MAX_TOTAL_ATTEMPTS;

const errorText = (result) => (result.reason ? result.reason : result.status ? `http_${result.status}` : "error");

// Best effort: the endpoint's health columns only feed the dashboard, so a failure here never fails the delivery.
async function noteEndpointResult(db, endpointId, ok, at) {
  if (!endpointId || !db.webhookEndpoint) return;
  try {
    await db.webhookEndpoint.updateMany({
      where: { id: endpointId },
      data: ok ? { lastSuccessAt: at, consecutiveFailures: 0 } : { lastFailureAt: at, consecutiveFailures: { increment: 1 } },
    });
  } catch (error) {
    console.error(`webhook endpoint ${endpointId} health could not be recorded:`, error?.message || error);
  }
}

async function performAttempt(db, delivery, { url, secret, body, manual = false, replay = false, now = Date.now() }) {
  const attempt = delivery.attempts + 1;
  const result = await attemptWebhook(url, secret, { event: delivery.event, eventId: delivery.eventId, body, attempt });
  const finished = Date.now();
  // Replaying an event that was delivered once never turns it into a failure with automatic retries: the replay was
  // asked for by hand and its outcome is reported right back.
  const next =
    replay && delivery.status === "delivered"
      ? { status: "delivered", nextAttemptAt: null, deliveredAt: result.ok ? new Date(finished) : null }
      : afterAttempt({ ok: result.ok, reason: result.reason, attempts: attempt, test: delivery.test }, finished);
  // The attempt's log row and the delivery's new state are written together: a failure between them would leave a
  // logged attempt number the next try collides with, so the event would be sent again and again. A row already
  // holding this number (left by such a failure before both were written together) is kept, never allowed to roll
  // the delivery's state back.
  await db.$transaction(async (tx) => {
    await tx.webhookDeliveryAttempt.createMany({
      skipDuplicates: true,
      data: {
        deliveryId: delivery.id,
        number: attempt,
        manual,
        host: result.host ? String(result.host).slice(0, 255) : null,
        httpStatus: result.status ?? null,
        error: result.ok ? null : errorText(result),
        durationMs: Math.max(0, Math.round(result.durationMs ?? finished - Number(now))),
      },
    });
    await tx.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        attempts: attempt,
        status: next.status,
        nextAttemptAt: next.nextAttemptAt,
        deliveredAt: next.deliveredAt ?? undefined,
        lastAttemptAt: new Date(finished),
        lastStatus: result.status ?? null,
        lastError: result.ok ? null : errorText(result),
        lockedUntil: null,
      },
    });
  });
  await noteEndpointResult(db, delivery.endpointId, result.ok, new Date(finished));
  return { ...result, attempt, state: next.status };
}

const isUniqueViolation = (error) => error?.code === "P2002" || /unique constraint/i.test(String(error?.message));

/**
 * Records an event for a website and makes the first attempt right away, at the primary endpoint and at every live
 * extra endpoint subscribed to it, all at once. A dedupeKey makes the call idempotent per endpoint: when the same
 * logical event was already recorded for an endpoint (a replayed Stripe event), nothing is sent to it. The answer is
 * the primary endpoint's, as before extra endpoints existed, with the others listed under `endpoints`.
 */
export async function recordAndSend({ url, secret, event, data, websiteId, sellerId, saleId = null, dedupeKey = null, test = false, endpointId = null, db = prisma }) {
  if (!websiteId || !sellerId) throw new Error("A webhook delivery needs its website and seller");
  const common = { event, data, websiteId, sellerId, saleId, test, db };
  // A test asked for one endpoint goes there only.
  if (endpointId || test) return recordOne({ ...common, url, secret, dedupeKey, endpointId });

  let extras = [];
  try {
    extras = await fanoutTargets(db, { websiteId, sellerId, event });
  } catch (error) {
    // The primary endpoint still hears about the event when the extra ones cannot be read.
    console.error(`webhook endpoints of ${websiteId} could not be read:`, error?.message || error);
  }
  const [primary, ...others] = await Promise.all([
    recordOne({ ...common, url, secret, dedupeKey }),
    ...extras.map((target) => recordOne({ ...common, url: target.url, secret: target.secret, endpointId: target.id, dedupeKey: endpointDedupeKey(dedupeKey, target.id) })),
  ]);
  if (!extras.length) return primary;
  return { ...primary, endpoints: others.map((result, index) => ({ endpointId: extras[index].id, ...result })) };
}

async function recordOne({ url, secret, event, data, websiteId, sellerId, saleId, dedupeKey, test, endpointId = null, db }) {
  if (!url || !secret) return { ok: false, reason: "not_configured" };

  const eventId = newEventId();
  const body = webhookBody({ id: eventId, event, data });
  const now = new Date();
  let delivery;
  try {
    delivery = await db.webhookDelivery.create({
      data: {
        websiteId,
        sellerId,
        eventId,
        event,
        dedupeKey,
        saleId,
        test,
        ...(endpointId ? { endpointId } : {}),
        payload: sealText(body, bodyContext(eventId)),
        status: "pending",
        nextAttemptAt: now,
        // Held by this request for its first attempt, so the worker does not send it at the same time.
        lockedUntil: new Date(now.getTime() + LEASE_MS),
      },
      select: { id: true, eventId: true, event: true, attempts: true, test: true, status: true, endpointId: true },
    });
  } catch (error) {
    if (dedupeKey && isUniqueViolation(error)) return { ok: true, duplicate: true };
    if (error instanceof DataBoxError) console.error("webhook body could not be sealed; sending without a delivery record:", error.message);
    else console.error("could not record the webhook delivery; sending without a delivery record:", error?.message || error);
    // The seller's endpoint still hears about the event, exactly as before delivery records existed.
    const single = await attemptWebhook(url, secret, { event, eventId, body });
    return single.reason ? { ok: single.ok, reason: single.reason } : { ok: single.ok, status: single.status };
  }

  try {
    const result = await performAttempt(db, delivery, { url, secret, body, now: now.getTime() });
    return { ok: result.ok, ...(result.reason ? { reason: result.reason } : { status: result.status }), deliveryId: delivery.id, state: result.state };
  } catch (error) {
    // The row stays pending with an expiring lease, so the worker picks it up.
    console.error(`webhook delivery ${delivery.id} attempt could not be recorded:`, error?.message || error);
    return { ok: false, reason: "error", deliveryId: delivery.id };
  }
}

// How many of one claim's slots a single seller's deliveries take first. A batch is sent in parallel and lasts as long as
// its slowest attempt (up to the attempt timeout), so without this one seller with a backlog of slow endpoints could
// fill every slot of every batch and hold back everyone else's retries. Slots no other seller needs still go to that
// seller, so a lone backlog drains at full speed.
export const CLAIM_SHARE_PER_SELLER = 3;

/**
 * Takes up to `limit` due deliveries for this worker, oldest first but at most `perSeller` of one seller's before
 * every other seller with due deliveries had theirs. Rows another worker holds are skipped, never waited for.
 */
export async function claimDue(db = prisma, { now = new Date(), limit = 20, perSeller = CLAIM_SHARE_PER_SELLER } = {}) {
  const until = new Date(now.getTime() + LEASE_MS);
  return db.$queryRaw`
    UPDATE "quicksystems"."webhook_deliveries" d
    SET "lockedUntil" = ${until}
    WHERE d."id" IN (
      SELECT ranked."id" FROM (
        SELECT due."id", due."nextAttemptAt",
          row_number() OVER (PARTITION BY sellers."sellerId" ORDER BY due."nextAttemptAt", due."id") AS "place"
        FROM (
          SELECT DISTINCT "sellerId" FROM "quicksystems"."webhook_deliveries"
          WHERE "status" IN ('pending', 'retrying')
            AND "nextAttemptAt" <= ${now}
            AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
        ) sellers
        CROSS JOIN LATERAL (
          SELECT "id", "nextAttemptAt" FROM "quicksystems"."webhook_deliveries" w
          WHERE w."sellerId" = sellers."sellerId"
            AND w."status" IN ('pending', 'retrying')
            AND w."nextAttemptAt" <= ${now}
            AND (w."lockedUntil" IS NULL OR w."lockedUntil" < ${now})
          ORDER BY w."nextAttemptAt", w."id"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        ) due
      ) ranked
      ORDER BY (ranked."place" > ${perSeller}), ranked."nextAttemptAt", ranked."id"
      LIMIT ${limit}
    )
    RETURNING d."id", d."websiteId", d."sellerId", d."endpointId", d."eventId", d."event", d."attempts", d."test", d."status", d."payload"`;
}

async function websiteEndpoint(db, websiteId) {
  return db.website.findUnique({ where: { id: websiteId }, select: { id: true, webhookUrl: true, webhookSecret: true } });
}

async function giveUp(db, id, error) {
  await db.webhookDelivery.update({
    where: { id },
    data: { status: "failed", nextAttemptAt: null, lockedUntil: null, lastError: error },
  });
}

/** Where a delivery goes now: its extra endpoint, or the website's primary endpoint, as configured at this moment. */
async function currentTarget(db, delivery) {
  if (delivery.endpointId) return endpointTarget(db, { endpointId: delivery.endpointId, sellerId: delivery.sellerId });
  const site = await websiteEndpoint(db, delivery.websiteId);
  const secret = websiteWebhookSecret(site);
  return site?.webhookUrl && secret ? { url: site.webhookUrl, secret } : { reason: "not_configured" };
}

/** Sends one claimed delivery to its endpoint as it is configured now. */
export async function sendClaimed(db, delivery, { manual = false, replay = false } = {}) {
  const target = await currentTarget(db, delivery);
  if (target.reason) {
    // A removed, switched off or paused endpoint stops its retries; a replay of a delivered event leaves it delivered.
    if (replay && delivery.status === "delivered") await db.webhookDelivery.updateMany({ where: { id: delivery.id }, data: { lockedUntil: null } });
    else await giveUp(db, delivery.id, target.reason);
    return { ok: false, reason: target.reason };
  }
  let body;
  try {
    body = openText(delivery.payload, bodyContext(delivery.eventId));
  } catch {
    await giveUp(db, delivery.id, "body_unavailable");
    return { ok: false, reason: "body_unavailable" };
  }
  return performAttempt(db, delivery, { url: target.url, secret: target.secret, body, manual, replay });
}

// An attempt that broke before it could be recorded still counts, so a delivery that breaks every time runs out of
// attempts like any other instead of coming back for ever.
async function countBrokenAttempt(db, delivery) {
  const attempts = delivery.attempts + 1;
  const next = afterAttempt({ ok: false, reason: "error", attempts, test: delivery.test }, Date.now());
  await db.webhookDelivery.updateMany({
    where: { id: delivery.id, attempts: delivery.attempts, status: { in: ["pending", "retrying"] } },
    data: { attempts, status: next.status, nextAttemptAt: next.nextAttemptAt, lastError: "error", lockedUntil: null },
  });
}

/** Works through due retries until there are none or the time budget is spent. */
export async function runDueDeliveries(db = prisma, { budgetMs = 20_000, batch = 10 } = {}) {
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  while (Date.now() - started < budgetMs) {
    const due = await claimDue(db, { now: new Date(), limit: batch });
    if (!due.length) break;
    const results = await Promise.allSettled(due.map((delivery) => sendClaimed(db, delivery)));
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled" && result.value.ok) sent += 1;
      else failed += 1;
      if (result.status === "rejected") {
        console.error("webhook retry failed:", result.reason?.message || result.reason);
        await countBrokenAttempt(db, due[index]).catch((error) => console.error("webhook retry could not be counted:", error?.message || error));
      }
    }
  }
  return { sent, failed };
}

/**
 * A seller's manual retry: one attempt now. Refused for delivered events and while another attempt
 * holds the delivery, so a double click cannot send it twice at once.
 */
const CLAIM_SELECT = Object.freeze({ id: true, websiteId: true, sellerId: true, endpointId: true, eventId: true, event: true, attempts: true, test: true, status: true, payload: true });

export async function retryNow(db, { deliveryId, sellerId, now = new Date() }) {
  const select = CLAIM_SELECT;
  const current = await db.webhookDelivery.findFirst({ where: { id: deliveryId, sellerId }, select });
  if (!current) return { error: "not_found" };
  if (!canRetry(current)) return { error: current.status === "delivered" ? "delivered" : "not_retryable" };
  const claimed = await db.webhookDelivery.updateMany({
    where: { id: deliveryId, sellerId, status: { in: ["failed", "retrying"] }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  if (!claimed.count) return { error: "busy" };
  // Read the row again under the claim: a worker may have finished an attempt between the first read and the
  // claim, and the attempt number has to follow that one.
  const fresh = await db.webhookDelivery.findFirst({ where: { id: deliveryId, sellerId }, select });
  if (!fresh || !canRetry(fresh)) {
    await db.webhookDelivery.updateMany({ where: { id: deliveryId }, data: { lockedUntil: null } });
    return { error: fresh?.status === "delivered" ? "delivered" : "not_retryable" };
  }
  const result = await sendClaimed(db, fresh, { manual: true });
  return { result };
}

/**
 * A seller's replay of a settled delivery (delivered or failed) to its endpoint: one new attempt now with the same
 * body and event id, signed afresh with the current time. A waiting delivery is simply retried. Refused while another
 * attempt holds the delivery, and once its body was cleared.
 */
export async function replayNow(db, { deliveryId, sellerId, now = new Date() }) {
  const current = await db.webhookDelivery.findFirst({ where: { id: deliveryId, sellerId }, select: CLAIM_SELECT });
  if (!current) return { error: "not_found" };
  if (current.status === "retrying") return retryNow(db, { deliveryId, sellerId, now });
  if (current.status === "pending") return { error: "busy" };
  if (!current.payload) return { error: "body_cleared" };
  if (!canReplay(current)) return { error: "not_retryable" };
  const claimed = await db.webhookDelivery.updateMany({
    where: { id: deliveryId, sellerId, status: { in: ["delivered", "failed"] }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  if (!claimed.count) return { error: "busy" };
  const fresh = await db.webhookDelivery.findFirst({ where: { id: deliveryId, sellerId }, select: CLAIM_SELECT });
  if (!fresh || !canReplay(fresh)) {
    await db.webhookDelivery.updateMany({ where: { id: deliveryId }, data: { lockedUntil: null } });
    return { error: "not_retryable" };
  }
  const result = await sendClaimed(db, fresh, { manual: true, replay: true });
  return { result };
}

/**
 * Keeps the history bounded: bodies of delivered events go after a few days, rows go after the seller's
 * plan window (failed rows included), and no website keeps more than HISTORY_CAP_PER_WEBSITE rows.
 */
export async function pruneDeliveries(db = prisma, now = new Date()) {
  const bodyCutoff = new Date(now.getTime() - DELIVERED_BODY_DAYS * DAY_MS);
  await db.webhookDelivery.updateMany({
    where: { status: "delivered", payload: { not: null }, createdAt: { lt: bodyCutoff } },
    data: { payload: null },
  });

  const shortest = Math.min(...["BASIC", "PRO", "NETWORK"].map((plan) => quickpayLimits(plan).webhookHistoryDays));
  const sellers = await db.$queryRaw`
    SELECT DISTINCT "sellerId" FROM "quicksystems"."webhook_deliveries"
    WHERE "createdAt" < ${new Date(now.getTime() - shortest * DAY_MS)}`;
  let removed = 0;
  for (const { sellerId } of sellers) {
    const seller = await db.user.findUnique({ where: { id: sellerId }, select: PLAN_FIELDS });
    const days = quickpayLimits(seller ?? "BASIC").webhookHistoryDays;
    const gone = await db.webhookDelivery.deleteMany({
      where: { sellerId, createdAt: { lt: new Date(now.getTime() - days * DAY_MS) }, status: { in: ["delivered", "failed"] } },
    });
    removed += gone.count;
  }

  removed += Number(
    await db.$executeRaw`
      DELETE FROM "quicksystems"."webhook_deliveries" d
      USING (
        SELECT "id" FROM (
          SELECT "id", row_number() OVER (PARTITION BY "websiteId" ORDER BY "createdAt" DESC) AS "n"
          FROM "quicksystems"."webhook_deliveries"
          WHERE "websiteId" IN (
            SELECT "websiteId" FROM "quicksystems"."webhook_deliveries"
            GROUP BY "websiteId" HAVING count(*) > ${HISTORY_CAP_PER_WEBSITE}
          )
        ) ranked WHERE ranked."n" > ${HISTORY_CAP_PER_WEBSITE}
      ) extra
      WHERE d."id" = extra."id" AND d."status" NOT IN ('pending', 'retrying')`
  );
  return { removed };
}

/** The body as it was sent, for the dashboard, or null once it was cleared or cannot be opened. */
export function storedBody(delivery) {
  if (!delivery?.payload) return null;
  try {
    return openText(delivery.payload, bodyContext(delivery.eventId));
  } catch {
    return null;
  }
}
