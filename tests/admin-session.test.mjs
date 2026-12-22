import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { adminSessionDb, loadModule } from "./helpers.mjs";

async function adminAuth(env, { db = adminSessionDb(), jar = new Map() } = {}) {
  const warnings = [];
  const audit = [];
  const logger = {
    ...console,
    warn: (...args) => warnings.push(args.join(" ")),
    error: (...args) => warnings.push(args.join(" ")),
    info: (...args) => audit.push(args.join(" ")),
  };
  const mod = await loadModule("src/lib/admin-auth.js", {
    crypto: { default: crypto },
    "@/lib/prisma": { prisma: db },
    "next/headers": { cookies: async () => ({ get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined) }) },
  }, { process: { env }, Buffer, console: logger });
  return { mod, warnings, audit, db, jar };
}

const SID = "A".repeat(32);
const forge = (key, password = "owner-password", { sid = SID, expiresAt = String(Date.now() + 60_000) } = {}) => {
  const bound = `v2.${sid}.${expiresAt}.${crypto.createHash("sha256").update(password).digest("hex")}`;
  return `v2.${sid}.${expiresAt}.${crypto.createHmac("sha256", key).update(bound).digest("hex")}`;
};

const OWNER = { ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" };

test("the admin cookie is signed with ADMIN_SESSION_SECRET, never with the password, once it is set", async () => {
  const { mod, warnings } = await adminAuth(OWNER);
  const cookie = await mod.sessionCookie();
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(mod.verifyToken(forge("cookie-key")), true);
  assert.equal(mod.verifyToken(forge("owner-password")), false);
  assert.equal(mod.checkPassword("owner-password"), true);
  assert.equal(mod.checkPassword("cookie-key"), false);
  assert.deepEqual(warnings, []);
});

test("without ADMIN_SESSION_SECRET the cookie keeps the old password key and warns only once", async () => {
  const { mod, warnings } = await adminAuth({ ADMIN_PASSWORD: "owner-password" });
  const cookie = await mod.sessionCookie();
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(mod.verifyToken(forge("owner-password")), true);
  assert.equal(mod.verifyToken(forge("other")), false);
  assert.equal(mod.checkPassword("owner-password"), true);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /ADMIN_SESSION_SECRET/);

  const rotated = await adminAuth({ ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "new-key" });
  assert.equal(rotated.mod.verifyToken(cookie.value), false);
});

test("the admin panel stays closed without a password even when a session secret is set", async () => {
  const { mod } = await adminAuth({ ADMIN_SESSION_SECRET: "cookie-key" });
  assert.equal(mod.isAdminConfigured(), false);
  assert.equal(mod.verifyToken(forge("cookie-key")), false);
  assert.equal(mod.checkPassword(""), false);
});

test("in production the admin panel stays closed until ADMIN_SESSION_SECRET is set, so a cookie never carries a password-keyed MAC", async () => {
  const closed = await adminAuth({ NODE_ENV: "production", ADMIN_PASSWORD: "owner-password" });
  assert.equal(closed.mod.isAdminConfigured(), false);
  assert.equal(closed.mod.checkPassword("owner-password"), false);
  assert.equal(closed.mod.verifyToken(forge("owner-password")), false);
  assert.equal(closed.warnings.filter((line) => line.includes("ADMIN_SESSION_SECRET is not")).length, 1, "the closed panel is explained once in the logs");

  const open = await adminAuth({ NODE_ENV: "production", ...OWNER });
  assert.equal(open.mod.isAdminConfigured(), true);
  assert.equal(open.mod.verifyToken((await open.mod.sessionCookie()).value), true);
});

test("changing ADMIN_PASSWORD ends every admin session, and cookies in the old formats are refused", async () => {
  const before = await adminAuth(OWNER);
  const cookie = (await before.mod.sessionCookie()).value;
  assert.equal(before.mod.verifyToken(cookie), true);
  const after = await adminAuth({ ...OWNER, ADMIN_PASSWORD: "new-password" });
  assert.equal(after.mod.verifyToken(cookie), false);
  assert.equal(after.mod.verifyToken(forge("cookie-key", "new-password")), true);
  const legacy = String(Date.now() + 60_000);
  assert.equal(after.mod.verifyToken(`${legacy}.${crypto.createHmac("sha256", "cookie-key").update(legacy).digest("hex")}`), false, "an unbound cookie from the first format is refused");
  const bound = `${legacy}.${crypto.createHash("sha256").update("new-password").digest("hex")}`;
  assert.equal(after.mod.verifyToken(`${legacy}.${crypto.createHmac("sha256", "cookie-key").update(bound).digest("hex")}`), false, "a stateless cookie from before server-side sessions is refused, so its owner logs in again");
});

test("a signed cookie only works while its server-side session lives: logout and idle time end it, use extends it", async () => {
  const world = await adminAuth(OWNER);
  const { mod, db, jar } = world;
  const cookie = await mod.sessionCookie();
  assert.equal(cookie.name, "qp_admin", "local development keeps the plain name, which works over http");
  jar.set("qp_admin", cookie.value);
  assert.equal(await mod.isAdmin(), true);
  assert.equal(db.rows.size, 1);
  const [key, row] = [...db.rows][0];
  assert.match(key, /^qp-admin-session:[0-9a-f]{64}$/);
  assert.ok(!key.includes(cookie.value.split(".")[1]), "the row does not hold the session id itself");
  assert.ok(row.resetAt.getTime() <= Date.now() + mod.IDLE_MS + 1000);

  // Idle: the row's deadline passed, so a cookie with a valid signature and a later absolute expiry is refused.
  row.resetAt = new Date(Date.now() - 1);
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(await mod.isAdmin(), false);

  // Use moves the deadline forward, never past the absolute expiry in the cookie.
  const fresh = await mod.sessionCookie(Date.now() - mod.ABSOLUTE_MS + 10 * 60_000);
  const freshRow = [...db.rows.values()].at(-1);
  freshRow.resetAt = new Date(Date.now() + 60_000);
  jar.set("qp_admin", fresh.value);
  assert.equal(await mod.isAdmin(), true);
  assert.ok(freshRow.resetAt.getTime() <= Date.now() + 10 * 60_000 + 1000, "the idle deadline stops at the 8 hour limit");

  // Logout deletes the row: a copy of the cookie stops working at once.
  const copy = jar.get("qp_admin");
  assert.match(await mod.endSession(copy), /^[0-9a-f]{12}$/);
  jar.set("qp_admin", copy);
  assert.equal(await mod.isAdmin(), false);
});

test("the absolute limit holds whatever the server-side row says, and a database failure keeps the panel closed", async () => {
  const { mod, db, jar } = await adminAuth(OWNER);
  const old = await mod.sessionCookie(Date.now() - mod.ABSOLUTE_MS - 1);
  for (const row of db.rows.values()) row.resetAt = new Date(Date.now() + 60_000);
  jar.set("qp_admin", old.value);
  assert.equal(await mod.isAdmin(), false);
  const calls = db.calls;
  assert.equal(await mod.isAdmin(), false);
  assert.equal(db.calls, calls, "an expired or forged cookie never reaches the database");

  const live = await mod.sessionCookie();
  jar.set("qp_admin", live.value);
  db.failing = true;
  assert.equal(await mod.isAdmin(), false);
  db.failing = false;
  assert.equal(await mod.isAdmin(), true);
});

test("ending all admin sessions refuses every cookie handed out before, and the owner gets back in with the password", async () => {
  const { mod, jar } = await adminAuth(OWNER);
  const first = await mod.sessionCookie();
  const second = await mod.sessionCookie();
  assert.equal(await mod.endAllSessions(), 2);
  for (const cookie of [first, second]) {
    jar.set("qp_admin", cookie.value);
    assert.equal(await mod.isAdmin(), false);
  }
  jar.set("qp_admin", (await mod.sessionCookie()).value);
  assert.equal(await mod.isAdmin(), true, "the same ADMIN_PASSWORD and ADMIN_SESSION_SECRET still let the owner in");
});

test("in production the cookie is __Host-qp_admin: Secure, Path=/, no Domain, and the old qp_admin cookie is cleared", async () => {
  const { mod, jar } = await adminAuth({ NODE_ENV: "production", ...OWNER });
  const cookie = await mod.sessionCookie();
  assert.equal(cookie.name, "__Host-qp_admin");
  const header = mod.cookieHeader(cookie);
  assert.match(header, /^__Host-qp_admin=v2\./);
  assert.match(header, /; Path=\/;/);
  assert.match(header, /; Secure$/);
  assert.match(header, /HttpOnly/);
  assert.doesNotMatch(header, /Domain=/i);
  assert.deepEqual([...mod.clearCookieHeaders()], [
    "__Host-qp_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    "qp_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
  ]);
  jar.set("qp_admin", cookie.value);
  assert.equal(await mod.isAdmin(), false, "the old cookie name is no longer read");
  jar.set("__Host-qp_admin", cookie.value);
  assert.equal(await mod.isAdmin(), true);
});

async function routes(env) {
  const world = await adminAuth(env);
  const limiter = {
    rateLimit: async () => ({ ok: true, count: 1 }),
    clientIp: () => "203.0.113.5",
    networkKey: (value) => value,
    currentCount: async () => 0,
    tooManyRequests: () => new Response(null, { status: 429 }),
  };
  const sameOrigin = await loadModule("src/lib/same-origin.js", {}, { process: { env }, URL });
  const login = await loadModule("src/app/api/admin/login/route.js", { "@/lib/admin-auth": world.mod, "@/lib/rate-limit": limiter }, { console });
  const sessions = await loadModule("src/app/api/admin/sessions/route.js", { "@/lib/admin-auth": world.mod, "@/lib/rate-limit": limiter, "@/lib/same-origin": sameOrigin }, { console });
  return { ...world, login, sessions };
}

const loginRequest = (password) =>
  new Request("https://quickpay.example/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
const setCookies = (response) => response.headers.getSetCookie();

test("login, logout and ending all sessions work through the routes and leave one audit line each, without secrets", async () => {
  const env = { NODE_ENV: "production", ...OWNER };
  const { login, sessions, jar, audit, db } = await routes(env);

  assert.equal((await login.POST(loginRequest("wrong"))).status, 401);
  const ok = await login.POST(loginRequest("owner-password"));
  assert.equal(ok.status, 200);
  const cookies = setCookies(ok);
  assert.ok(cookies.includes("qp_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure"), "a leftover old cookie is removed");
  const set = cookies.find((line) => line.startsWith("__Host-qp_admin=v2."));
  assert.ok(set);
  const value = set.split(";")[0].slice("__Host-qp_admin=".length);
  jar.set("__Host-qp_admin", value);

  // Ending all sessions needs a same-origin request from a live session.
  const crossSite = new Request("https://quickpay.example/api/admin/sessions", { method: "DELETE", headers: { origin: "https://evil.example" } });
  assert.equal((await sessions.DELETE(crossSite)).status, 403);
  const copy = value;
  assert.equal((await login.DELETE(new Request("https://quickpay.example/api/admin/login", { method: "DELETE" }))).status, 200);
  jar.set("__Host-qp_admin", copy);
  const sameSite = () => new Request("https://quickpay.example/api/admin/sessions", { method: "DELETE", headers: { origin: "https://quickpay.example", host: "quickpay.example" } });
  assert.equal((await sessions.DELETE(sameSite())).status, 404, "the logged out cookie no longer counts");

  await login.POST(loginRequest("owner-password"));
  const again = setCookies(await login.POST(loginRequest("owner-password"))).find((line) => line.startsWith("__Host-qp_admin=v2."));
  jar.set("__Host-qp_admin", again.split(";")[0].slice("__Host-qp_admin=".length));
  const ended = await sessions.DELETE(sameSite());
  assert.equal(ended.status, 200);
  assert.equal((await ended.json()).ended, 2);
  assert.equal([...db.rows.values()].filter((row) => row.resetAt.getTime() > Date.now()).length, 0);

  const lines = audit.map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((line) => line.event), ["login_failure", "login_success", "logout", "login_success", "login_success", "sessions_ended"]);
  for (const line of lines) {
    assert.equal(line.audit, "quickpay-admin");
    assert.equal(line.network, "203.0.113.5");
  }
  assert.match(lines[1].session, /^[0-9a-f]{12}$/);
  assert.equal(lines[2].session, lines[1].session, "logout names the session it ended");
  const text = audit.join("\n");
  for (const secret of ["owner-password", "cookie-key", "wrong", copy, copy.split(".")[1]]) assert.ok(!text.includes(secret), "no secret in the audit log");
});

test("when the session cannot be stored the login hands out no cookie", async () => {
  const { login, db, audit } = await routes(OWNER);
  db.failing = true;
  const response = await login.POST(loginRequest("owner-password"));
  assert.equal(response.status, 503);
  assert.deepEqual(setCookies(response), []);
  assert.equal(audit.length, 0);
});
