import crypto from "crypto";

/**
 * Blocks obviously-internal targets so a seller can't point a webhook at cloud
 * metadata or the private network (SSRF). Only enforced in production, so
 * localhost and LAN endpoints still work while developing.
 */
function isBlockedHost(hostname) {
  if (process.env.NODE_ENV !== "production") return false;
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0" || h === "::1") return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true; // IPv6 ULA / link-local
  return false;
}

/**
 * POSTs a signed event to a seller's own webhook endpoint so their backend can
 * react to a payment (grant the purchase, etc.). Best-effort: any failure is
 * swallowed so it never breaks the Stripe webhook that triggered it.
 *
 * Headers:
 *   X-Quickpay-Event      the event name (payment.completed | payment.refunded | test)
 *   X-Quickpay-Timestamp  unix seconds, part of the signed string (replay guard)
 *   X-Quickpay-Signature  sha256=HMAC_SHA256(secret, `${timestamp}.${rawBody}`)
 */
export async function deliverWebhook(url, secret, event, data) {
  if (!url || !secret) return { ok: false, reason: "not_configured" };

  let target;
  try {
    target = new URL(url);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (isBlockedHost(target.hostname)) return { ok: false, reason: "blocked_host" };

  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: `evt_${crypto.randomBytes(12).toString("hex")}`,
    event,
    created: timestamp,
    data,
  });
  const signature = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "quickpay-webhooks/1",
        "X-Quickpay-Event": event,
        "X-Quickpay-Timestamp": String(timestamp),
        "X-Quickpay-Signature": `sha256=${signature}`,
      },
      body,
    });
    clearTimeout(timer);
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, reason: e?.name === "AbortError" ? "timeout" : "unreachable" };
  }
}
