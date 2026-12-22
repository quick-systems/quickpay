import { createHash } from "node:crypto";

import { pruneExpired } from "@/lib/housekeeping";
import { prisma } from "@/lib/prisma";

const MAX_IP_LENGTH = 64;
const MAX_KEY_LENGTH = 128;

const firstHop = (value) => (value ? value.split(",")[0].trim() : "");

const lastHop = (value) => {
  if (!value) return "";
  const hops = value.split(",").map((hop) => hop.trim()).filter(Boolean);
  return hops.at(-1) ?? "";
};

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function ipv6Groups(value) {
  let address = value;
  const tail = address.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) {
    const octets = tail[2].split(".").map(Number);
    if (octets.some((octet) => octet > 255)) return null;
    address = `${tail[1]}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

const validIpv4 = (value) => {
  const match = value.match(IPV4);
  return Boolean(match) && match.slice(1).every((octet) => Number(octet) <= 255);
};

export function clientKey(ip) {
  const value = String(ip || "").trim().slice(0, MAX_IP_LENGTH).replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!value) return "unknown";
  if (!value.includes(":")) return validIpv4(value) ? value : "unknown";
  const groups = ipv6Groups(value);
  if (!groups) return "unknown";
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join(".");
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(":")}::/64`;
}

export function clientIp(request) {
  const candidates = [
    firstHop(request.headers.get("x-vercel-forwarded-for")),
    firstHop(request.headers.get("x-real-ip")),
    lastHop(request.headers.get("x-forwarded-for")),
  ];
  for (const candidate of candidates) {
    const key = candidate ? clientKey(candidate) : "unknown";
    if (key !== "unknown") return key;
  }
  return "unknown";
}

export function networkKey(client) {
  const value = String(client || "");
  if (!value.endsWith("::/64")) return value;
  return `${value.slice(0, -5).split(":").slice(0, 3).join(":")}::/48`;
}

export function limitKey(key) {
  const value = String(key);
  if (value.length <= MAX_KEY_LENGTH) return value;
  const scope = value.slice(0, Math.min(48, value.indexOf(":") + 1));
  return `${scope}sha256:${createHash("sha256").update(value).digest("hex")}`;
}

export async function rateLimit(rawKey, { limit = 30, windowMs = 60_000, failClosed = false } = {}) {
  const key = limitKey(rawKey);
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const window = `${windowSec} seconds`;
  try {
    const rows = await prisma.$queryRaw`
      INSERT INTO "quicksystems"."rate_limits" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + ${window}::interval)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "rate_limits"."resetAt" < now() THEN 1 ELSE "rate_limits"."count" + 1 END,
        "resetAt" = CASE WHEN "rate_limits"."resetAt" < now() THEN now() + ${window}::interval ELSE "rate_limits"."resetAt" END
      RETURNING "count", "resetAt"`;
    if (Math.random() < 0.01) {
      pruneExpired(prisma).catch(() => {});
    }
    const row = rows?.[0];
    const count = Number(row?.count ?? 1);
    const resetAt = row?.resetAt ? new Date(row.resetAt) : new Date();
    // resetAt and remaining are for callers that tell the client where it stands (the public API's X-RateLimit headers).
    if (count > limit) {
      return { ok: false, count, remaining: 0, resetAt, retryAfter: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)) };
    }
    return { ok: true, count, remaining: Math.max(0, limit - count), resetAt, retryAfter: 0 };
  } catch (error) {
    console.error("rate limit check failed:", error?.message || error);
    return failClosed ? { ok: false, retryAfter: 60 } : { ok: true, retryAfter: 0 };
  }
}

export async function currentCount(rawKey) {
  const key = limitKey(rawKey);
  try {
    const rows = await prisma.$queryRaw`
      SELECT "count" FROM "quicksystems"."rate_limits" WHERE "key" = ${key} AND "resetAt" >= now()`;
    return Number(rows?.[0]?.count ?? 0);
  } catch (error) {
    console.error("rate limit read failed:", error?.message || error);
    return 0;
  }
}

// Checking a checkout reads the session on the seller's account with the platform key. Stripe counts those reads in
// one allowance shared by every connected account, so checks are bounded per client, per IPv6 /48 and per website.
export const STATUS_CLIENT_LIMIT = 20;
export const STATUS_NETWORK_LIMIT = 60;
export const STATUS_SITE_LIMIT = 600;

export async function statusClientAllowed(client) {
  const own = await rateLimit(`session-status:${client}`, { limit: STATUS_CLIENT_LIMIT, windowMs: 60_000 });
  if (!own.ok || networkKey(client) === client) return own;
  return rateLimit(`session-status:${networkKey(client)}`, { limit: STATUS_NETWORK_LIMIT, windowMs: 60_000 });
}

// Counted only for a website that exists, right before Stripe is asked, so made-up ids cost nothing here.
export const statusSiteAllowed = (websiteId) =>
  rateLimit(`session-status-site:${websiteId}`, { limit: STATUS_SITE_LIMIT, windowMs: 60_000 });

export function tooManyRequests(retryAfter, headers = {}) {
  return Response.json(
    { error: true, message: "Too many requests" },
    { status: 429, headers: { ...headers, "Retry-After": String(retryAfter) } }
  );
}
