// Every event a website's webhook endpoints can receive, in the order the dashboard and the docs list them. An extra
// endpoint subscribes to a subset (an empty list means all of them); the primary endpoint always receives all.
// Subscription events come from website subscriptions; an endpoint may subscribe to them before the first one exists.
export const WEBHOOK_EVENTS = Object.freeze([
  "payment.completed",
  "payment.refunded",
  "payment.refund_failed",
  "payment.disputed",
  "payment.dispute_closed",
  "subscription.created",
  "subscription.renewed",
  "subscription.payment_failed",
  "subscription.updated",
  "subscription.canceled",
  "subscription.ended",
  "test",
]);

const KNOWN = new Set(WEBHOOK_EVENTS);

// What an endpoint can choose. A test event is only ever sent to the one endpoint it was asked for, whatever its list.
export const SUBSCRIBABLE_EVENTS = Object.freeze(WEBHOOK_EVENTS.filter((event) => event !== "test"));

export const isWebhookEvent = (value) => typeof value === "string" && KNOWN.has(value);

/**
 * The event list an endpoint is saved with: known events only, each once, in catalogue order. Returns { value } or
 * { error } so a typo is refused instead of silently subscribing to nothing.
 */
export function endpointEvents(value) {
  if (value == null) return { value: [] };
  if (!Array.isArray(value)) return { error: "Events must be a list" };
  const asked = new Set();
  for (const item of value) {
    if (!isWebhookEvent(item)) return { error: "Unknown webhook event" };
    asked.add(item);
  }
  // Every event at once is the same as none chosen: the endpoint then also receives events added later.
  if (SUBSCRIBABLE_EVENTS.every((event) => asked.has(event))) return { value: [] };
  return { value: SUBSCRIBABLE_EVENTS.filter((event) => asked.has(event)) };
}

/** Whether an endpoint with this event list receives an event. */
export const subscribesTo = (events, event) => event === "test" || !Array.isArray(events) || events.length === 0 || events.includes(event);
