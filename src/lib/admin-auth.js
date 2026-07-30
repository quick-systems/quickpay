import crypto from "crypto";
import { cookies } from "next/headers";

/**
 * Password gate for the admin panel.
 *
 * The panel reads every seller's revenue, so this is the most sensitive surface
 * in the app and it deliberately does not reuse the Discord session: an admin is
 * not "a signed-in user with a flag", it is whoever holds a secret that lives
 * only in the host's environment. Nothing in the database can grant it, so a
 * compromised account cannot escalate into it.
 *
 * The cookie carries no data, only an HMAC of an expiry stamped with the same
 * secret. There is no session table, so there is nothing to leak and nothing to
 * clean up, and rotating ADMIN_PASSWORD invalidates every existing cookie.
 */

const COOKIE = "qp_admin";

/** Eight hours. Long enough for a working session, short enough to expire. */
const TTL_MS = 8 * 60 * 60 * 1000;

/** Admin is off unless a password is configured, exactly like BOT_SECRET. */
export const isAdminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

const secret = () => process.env.ADMIN_PASSWORD ?? "";

/** `expiry.hmac(expiry)`. The HMAC is what makes the expiry unforgeable. */
function sign(expiresAt) {
  const mac = crypto.createHmac("sha256", secret()).update(String(expiresAt)).digest("hex");
  return `${expiresAt}.${mac}`;
}

/**
 * Compares two strings without leaking where they differ.
 *
 * A plain `===` on a secret returns as soon as it finds a mismatched byte, and
 * the time that takes is measurable over enough requests. Hashing both sides
 * first means timingSafeEqual always gets equal-length inputs, which it
 * requires, without leaking the password's length either.
 */
function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Whether a submitted password is the configured one. */
export function checkPassword(input) {
  if (!isAdminConfigured()) return false;
  if (typeof input !== "string" || input.length === 0) return false;
  return safeEqual(input, secret());
}

/** Verifies a cookie value: well-formed, unexpired, and signed by this secret. */
export function verifyToken(token) {
  if (!isAdminConfigured() || typeof token !== "string") return false;

  const [expiresAt, mac] = token.split(".");
  if (!expiresAt || !mac) return false;

  const expiry = Number(expiresAt);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return false;

  const expected = crypto.createHmac("sha256", secret()).update(expiresAt).digest("hex");
  // Both are hex of the same length, so this cannot throw on length mismatch.
  if (mac.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

/** The cookie to set after a correct password. */
export function sessionCookie() {
  const expiresAt = Date.now() + TTL_MS;
  return {
    name: COOKIE,
    value: sign(expiresAt),
    options: {
      httpOnly: true,
      sameSite: "lax",
      // Set only over TLS in production; a local http dev server still works.
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(TTL_MS / 1000),
    },
  };
}

export const COOKIE_NAME = COOKIE;

/** Whether this request carries a valid admin cookie. Server components only. */
export async function isAdmin() {
  const jar = await cookies();
  return verifyToken(jar.get(COOKIE)?.value);
}
