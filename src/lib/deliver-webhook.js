import crypto from "crypto";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

export { WEBHOOK_EVENTS } from "@/lib/webhook-events";

const PRIVATE_RANGES = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
]) {
  PRIVATE_RANGES.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
]) {
  PRIVATE_RANGES.addSubnet(address, prefix, "ipv4");
}

function ipv6Groups(address) {
  let value = address.toLowerCase().split("%")[0];
  const tail = value.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) {
    const octets = tail[2].split(".").map(Number);
    if (octets.some((octet) => octet > 255)) return null;
    value = `${tail[1]}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

const embeddedIpv4 = (high, low) => `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;

function isPrivateIpv6(address) {
  const groups = ipv6Groups(address);
  if (!groups) return true;
  const [g0, g1] = groups;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return isPrivateAddress(embeddedIpv4(groups[6], groups[7]));
  }
  if ((g0 & 0xe000) !== 0x2000) return true;
  if (g0 === 0x2001 && g1 < 0x0200) return true;
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  if (g0 === 0x2002) return true;
  if (g0 === 0x3fff && g1 < 0x1000) return true;
  return false;
}

export function isPrivateAddress(address) {
  const version = isIP(String(address ?? "").split("%")[0]);
  if (!version) return true;
  if (version === 6) return isPrivateIpv6(String(address));
  return PRIVATE_RANGES.check(address, "ipv4");
}

// "private" when the host is, or resolves to, a private address; "unresolved" when the lookup fails or finds no
// address; "public" otherwise. A failed lookup is kept apart from a private address so a passing DNS outage at
// the seller's end is retried like any other unreachable endpoint, while a private address fails for good.
export async function classifyHost(hostname, resolve = lookup) {
  const host = String(hostname || "").replace(/^\[|\]$/g, "");
  if (!host) return "private";
  if (isIP(host)) return isPrivateAddress(host) ? "private" : "public";
  let records;
  try {
    records = await resolve(host, { all: true, verbatim: true });
  } catch {
    return "unresolved";
  }
  if (!records?.length) return "unresolved";
  return records.some((record) => isPrivateAddress(record.address)) ? "private" : "public";
}

// The lookup counts towards an attempt's time limit: a seller's slow name server cannot hold a delivery worker longer
// than an unanswered POST would.
export async function classifyHostWithin(hostname, timeoutMs, resolve = lookup) {
  let timer;
  const late = new Promise((done) => {
    timer = setTimeout(() => done("unresolved"), timeoutMs);
  });
  try {
    return await Promise.race([classifyHost(hostname, resolve), late]);
  } finally {
    clearTimeout(timer);
  }
}

// Fails closed: anything but a host that resolves only to public addresses counts as private.
export async function resolvesPrivately(hostname, resolve = lookup) {
  return (await classifyHost(hostname, resolve)) !== "public";
}

function isBlockedHost(hostname) {
  if (process.env.NODE_ENV !== "production") return false;
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0" || h === "::1") return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true; // IPv6 ULA / link-local
  return false;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function webhookTarget(value) {
  let target;
  try {
    target = new URL(String(value ?? "").trim());
  } catch {
    return null;
  }
  if (target.protocol === "https:") return target;
  if (target.protocol === "http:" && process.env.NODE_ENV !== "production" && LOCAL_HOSTS.has(target.hostname)) {
    return target;
  }
  return null;
}

export function publicOnlyLookup(hostname, options, callback, resolve = dns.lookup) {
  const opts = typeof options === "object" && options !== null ? options : {};
  resolve(hostname, { ...opts, all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = Array.isArray(addresses) ? addresses : [];
    if (!list.length || list.some((entry) => isPrivateAddress(entry.address))) {
      return callback(Object.assign(new Error("blocked_host"), { code: "EBLOCKEDHOST" }));
    }
    if (opts.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

// Only the status matters. The connection closes as soon as it arrives, so an endpoint that keeps streaming a body
// cannot hold a socket open in quickpay after the attempt is recorded.
export function postWebhook(target, headers, body, timeoutMs) {
  const client = target.protocol === "https:" ? https : http;
  const pinned = process.env.NODE_ENV === "production";
  return new Promise((resolve, reject) => {
    const request = client.request(
      target,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
        ...(pinned ? { lookup: publicOnlyLookup } : {}),
        timeout: timeoutMs,
      },
      (response) => {
        clearTimeout(deadline);
        resolve(response.statusCode ?? 0);
        response.destroy();
      }
    );
    const deadline = setTimeout(
      () => request.destroy(Object.assign(new Error("timeout"), { name: "AbortError" })),
      timeoutMs
    );
    request.on("timeout", () => request.destroy(Object.assign(new Error("timeout"), { name: "AbortError" })));
    request.on("error", (error) => {
      clearTimeout(deadline);
      reject(error);
    });
    request.on("close", () => clearTimeout(deadline));
    request.end(body);
  });
}

export const webhookSignature = (secret, timestamp, body) =>
  crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

export const newEventId = () => `evt_${crypto.randomBytes(12).toString("hex")}`;

export const webhookBody = ({ id = newEventId(), event, created = Math.floor(Date.now() / 1000), data }) =>
  JSON.stringify({ id, event, created, data });

// One POST of an already built body. Every attempt is signed afresh with the current time, so a retry
// passes a receiver's timestamp tolerance, while the body (and its event id) stays exactly the same.
export async function attemptWebhook(url, secret, { event, eventId = null, body, attempt = 1, timeoutMs = 5000 }) {
  const started = Date.now();
  const done = (result) => ({ ...result, durationMs: Date.now() - started });
  if (!url || !secret) return done({ ok: false, reason: "not_configured" });
  // A secret still sealed for storage was not opened by the caller: signing with it would send a signature the
  // receiver can never check, so nothing is sent.
  if (String(secret).startsWith("sec1:")) {
    console.error("webhook not sent: the signing secret was passed while still sealed");
    return done({ ok: false, reason: "not_configured" });
  }

  const target = webhookTarget(url);
  if (!target) return done({ ok: false, reason: "invalid_url" });
  if (isBlockedHost(target.hostname)) return done({ ok: false, reason: "blocked_host", host: target.host });
  if (process.env.NODE_ENV === "production") {
    const kind = await classifyHostWithin(target.hostname, timeoutMs);
    if (kind === "private") return done({ ok: false, reason: "blocked_host", host: target.host });
    // Nothing is sent; the delivery is retried on its usual schedule.
    if (kind === "unresolved") return done({ ok: false, reason: "unreachable", host: target.host });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "quickpay-webhooks/1",
    "X-Quickpay-Event": event,
    "X-Quickpay-Timestamp": String(timestamp),
    "X-Quickpay-Signature": `sha256=${webhookSignature(secret, timestamp, body)}`,
  };
  if (eventId) headers["X-Quickpay-Event-Id"] = eventId;
  if (attempt > 1) headers["X-Quickpay-Attempt"] = String(attempt);

  try {
    const status = await postWebhook(target, headers, body, Math.max(Math.min(1_000, timeoutMs), timeoutMs - (Date.now() - started)));
    return done({ ok: status >= 200 && status < 300, status, host: target.host });
  } catch (e) {
    if (e?.code === "EBLOCKEDHOST") return done({ ok: false, reason: "blocked_host", host: target.host });
    return done({ ok: false, reason: e?.name === "AbortError" ? "timeout" : "unreachable", host: target.host });
  }
}

// Sends an event to a website's endpoint. With a delivery context ({ websiteId, sellerId, saleId,
// dedupeKey, test }) the event is recorded first, so a failed attempt is retried with backoff and the
// seller sees it in the delivery history; without one it is a single attempt, as before.
export async function deliverWebhook(url, secret, event, data, delivery = null) {
  if (delivery) {
    const { recordAndSend } = await import("@/lib/webhook-deliveries");
    return recordAndSend({ url, secret, event, data, ...delivery });
  }
  if (!url || !secret) return { ok: false, reason: "not_configured" };
  const id = newEventId();
  const { ok, status, reason } = await attemptWebhook(url, secret, { event, body: webhookBody({ id, event, data }) });
  return reason ? { ok, reason } : { ok, status };
}
