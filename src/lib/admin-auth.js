import crypto from "crypto";
import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";

// The admin panel takes one shared password (ADMIN_PASSWORD). A login gives a signed cookie that names a server-side
// session: a row in the shared rate_limits table under SESSION_PREFIX, whose resetAt is when the session ends unless
// it is used again. So a session ends at the first of:
//   - IDLE_MS without a request to the panel,
//   - ABSOLUTE_MS after the login, whatever the activity (the expiry inside the signed cookie),
//   - logging out (that session's row is deleted),
//   - "End all admin sessions" in the panel, or deleting every row under SESSION_PREFIX by hand,
//   - changing ADMIN_PASSWORD or ADMIN_SESSION_SECRET (every cookie's MAC stops matching).
// What remains: a stolen cookie works from anywhere until one of those happens; the session is not bound to a device.
//
// quickshop shares rate_limits and only deletes rows more than an hour past their resetAt, which are ended sessions
// here as well; its own keys never start with SESSION_PREFIX.
export const SESSION_PREFIX = "qp-admin-session:";
export const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
export const IDLE_MS = 60 * 60 * 1000;
const TOKEN_VERSION = "v2";

// The __Host- prefix makes the browser refuse the cookie unless it is Secure, has Path=/ and no Domain, so no other
// site or subdomain can plant or overwrite it. It needs HTTPS, so local development keeps the plain name.
export const adminCookieName = (env = process.env) => (env.NODE_ENV === "production" ? "__Host-qp_admin" : "qp_admin");
export const OLD_COOKIE_NAMES = Object.freeze(["qp_admin"]);

// In production the panel stays closed until a dedicated ADMIN_SESSION_SECRET is set: signing cookies with the
// password would let anyone holding a cookie guess the password offline.
let warnedClosed = false;

export function isAdminConfigured() {
  if (!process.env.ADMIN_PASSWORD) return false;
  if (process.env.NODE_ENV !== "production" || process.env.ADMIN_SESSION_SECRET) return true;
  if (!warnedClosed) {
    warnedClosed = true;
    console.error("The admin panel is closed: ADMIN_PASSWORD is set but ADMIN_SESSION_SECRET is not. Set a separate random ADMIN_SESSION_SECRET.");
  }
  return false;
}

const password = () => process.env.ADMIN_PASSWORD ?? "";

let warnedFallback = false;

function secret() {
  const dedicated = process.env.ADMIN_SESSION_SECRET;
  if (dedicated) return dedicated;
  if (!warnedFallback) {
    warnedFallback = true;
    console.warn("ADMIN_SESSION_SECRET is not set, so the admin cookie is signed with ADMIN_PASSWORD. Set a separate random ADMIN_SESSION_SECRET.");
  }
  return password();
}

// A cookie is bound to the current password as well, so changing ADMIN_PASSWORD (or ADMIN_SESSION_SECRET) ends every
// admin session at once.
const mac = (sid, expiresAt) =>
  crypto
    .createHmac("sha256", secret())
    .update(`${TOKEN_VERSION}.${sid}.${expiresAt}.${crypto.createHash("sha256").update(password()).digest("hex")}`)
    .digest("hex");

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function checkPassword(input) {
  if (!isAdminConfigured()) return false;
  if (typeof input !== "string" || input.length === 0) return false;
  return safeEqual(input, password());
}

const SID = /^[A-Za-z0-9_-]{32}$/;

/** The session a cookie names when its signature and absolute expiry hold, else null. Says nothing about revocation. */
export function readSessionToken(token, now = Date.now()) {
  if (!isAdminConfigured() || typeof token !== "string" || token.length > 256) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== TOKEN_VERSION) return null;
  const [, sid, expiresAt, given] = parts;
  if (!SID.test(sid) || !/^\d{1,15}$/.test(expiresAt)) return null;
  const expiry = Number(expiresAt);
  if (expiry < now) return null;
  const expected = mac(sid, expiresAt);
  if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  return { sid, expiresAt: expiry };
}

export const verifyToken = (token, now = Date.now()) => readSessionToken(token, now) !== null;

// The row key is a hash of the session id, so reading the table gives nothing that can be put in a cookie.
const sessionHash = (sid) => crypto.createHash("sha256").update(`quickpay-admin-session.${sid}`).digest("hex");
const sessionKey = (sid) => `${SESSION_PREFIX}${sessionHash(sid)}`;
/** A short, stable label for one session in the audit log; it cannot be turned back into the cookie. */
export const sessionTag = (sid) => sessionHash(sid).slice(0, 12);

/** Starts a session: writes its row, then returns the cookie that names it. Throws when the row cannot be written. */
export async function sessionCookie(now = Date.now(), db = prisma) {
  const sid = crypto.randomBytes(24).toString("base64url");
  const expiresAt = now + ABSOLUTE_MS;
  const idleUntil = new Date(Math.min(now + IDLE_MS, expiresAt)).toISOString();
  await db.$executeRaw`
    INSERT INTO "quicksystems"."rate_limits" ("key", "count", "resetAt") VALUES (${sessionKey(sid)}, 1, ${idleUntil}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET "count" = 1, "resetAt" = EXCLUDED."resetAt"`;
  return {
    name: adminCookieName(),
    value: `${TOKEN_VERSION}.${sid}.${expiresAt}.${mac(sid, String(expiresAt))}`,
    tag: sessionTag(sid),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(ABSOLUTE_MS / 1000),
    },
  };
}

/** The Set-Cookie value for a cookie from sessionCookie(). */
export function cookieHeader(cookie) {
  return [
    `${cookie.name}=${cookie.value}`,
    `Path=${cookie.options.path}`,
    `Max-Age=${cookie.options.maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    cookie.options.secure ? "Secure" : null,
  ]
    .filter(Boolean)
    .join("; ");
}

/** Set-Cookie values that remove the admin cookie, under its current name and the name it had before. */
export function clearCookieHeaders() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return [...new Set([adminCookieName(), ...OLD_COOKIE_NAMES])].map((name) => `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
}

/**
 * Whether this cookie names a live session. A live session is extended by IDLE_MS (never past its absolute expiry),
 * in the same statement that checks it. Any database error counts as no session: the panel fails closed.
 */
export async function activeSession(token, now = Date.now(), db = prisma) {
  const session = readSessionToken(token, now);
  if (!session) return null;
  try {
    const rows = await db.$queryRaw`
      UPDATE "quicksystems"."rate_limits"
      SET "resetAt" = ${new Date(Math.min(now + IDLE_MS, session.expiresAt)).toISOString()}::timestamptz
      WHERE "key" = ${sessionKey(session.sid)} AND "resetAt" > now()
      RETURNING "key"`;
    return rows?.length ? { ...session, tag: sessionTag(session.sid) } : null;
  } catch (error) {
    console.error("admin session check failed:", error?.code || error?.message || error);
    return null;
  }
}

/** Ends the session this cookie names, if any. Returns its tag for the audit log. */
export async function endSession(token, db = prisma) {
  const session = readSessionToken(token);
  if (!session) return null;
  await db.$executeRaw`DELETE FROM "quicksystems"."rate_limits" WHERE "key" = ${sessionKey(session.sid)}`;
  return sessionTag(session.sid);
}

/** Ends every admin session, this one included. Returns how many were live. */
export async function endAllSessions(db = prisma) {
  const prefix = `${SESSION_PREFIX}%`;
  return Number(await db.$executeRaw`DELETE FROM "quicksystems"."rate_limits" WHERE "key" LIKE ${prefix} AND "resetAt" > now()`) || 0;
}

export async function adminCookieValue() {
  const jar = await cookies();
  return jar.get(adminCookieName())?.value;
}

/** The live admin session of this request, or null. */
export async function adminSession() {
  if (!isAdminConfigured()) return null;
  return activeSession(await adminCookieValue());
}

export async function isAdmin() {
  return Boolean(await adminSession());
}

/**
 * One structured line per admin event, for the function logs: never a password, a cookie or a token. `network` is the
 * caller's address reduced the way the login limits reduce it, `session` the tag of the admin session.
 */
export function adminAudit(event, fields = {}) {
  const line = { audit: "quickpay-admin", event, at: new Date().toISOString() };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    line[key] = typeof value === "string" ? value.slice(0, 120) : value;
  }
  console.info(JSON.stringify(line));
}

const tokenMac = (body) => crypto.createHmac("sha256", secret()).update(`embed-test.${body}`).digest("base64url");

export function signAdminToken(payload, ttlMs, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + ttlMs })).toString("base64url");
  return `${body}.${tokenMac(body)}`;
}

export function readAdminToken(token, now = Date.now()) {
  if (!isAdminConfigured() || typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (!safeEqual(parts[1], tokenMac(parts[0]))) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object" || !Number.isFinite(payload.exp) || payload.exp < now) return null;
  return payload;
}
