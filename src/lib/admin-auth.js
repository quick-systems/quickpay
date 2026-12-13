import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE = "qp_admin";

const TTL_MS = 8 * 60 * 60 * 1000;

export const isAdminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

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

function sign(expiresAt) {
  const mac = crypto.createHmac("sha256", secret()).update(String(expiresAt)).digest("hex");
  return `${expiresAt}.${mac}`;
}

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

export function verifyToken(token) {
  if (!isAdminConfigured() || typeof token !== "string") return false;

  const [expiresAt, mac] = token.split(".");
  if (!expiresAt || !mac) return false;

  const expiry = Number(expiresAt);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return false;

  const expected = crypto.createHmac("sha256", secret()).update(expiresAt).digest("hex");
  if (mac.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

export function sessionCookie() {
  const expiresAt = Date.now() + TTL_MS;
  return {
    name: COOKIE,
    value: sign(expiresAt),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(TTL_MS / 1000),
    },
  };
}

export async function isAdmin() {
  const jar = await cookies();
  return verifyToken(jar.get(COOKIE)?.value);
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
