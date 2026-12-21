import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

async function adminAuth(env) {
  const warnings = [];
  const mod = await loadModule("src/lib/admin-auth.js", {
    crypto: { default: crypto },
    "next/headers": { cookies: async () => ({ get: () => undefined }) },
  }, { process: { env }, Buffer, console: { ...console, warn: (...args) => warnings.push(args.join(" ")), error: (...args) => warnings.push(args.join(" ")) } });
  return { mod, warnings };
}

const forge = (key, password = "owner-password") => {
  const expiresAt = String(Date.now() + 60_000);
  const bound = `${expiresAt}.${crypto.createHash("sha256").update(password).digest("hex")}`;
  return `${expiresAt}.${crypto.createHmac("sha256", key).update(bound).digest("hex")}`;
};

test("the admin cookie is signed with ADMIN_SESSION_SECRET, never with the password, once it is set", async () => {
  const { mod, warnings } = await adminAuth({ ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" });
  const cookie = mod.sessionCookie();
  assert.equal(mod.verifyToken(cookie.value), true);
  assert.equal(mod.verifyToken(forge("cookie-key")), true);
  assert.equal(mod.verifyToken(forge("owner-password")), false);
  assert.equal(mod.checkPassword("owner-password"), true);
  assert.equal(mod.checkPassword("cookie-key"), false);
  assert.deepEqual(warnings, []);
});

test("without ADMIN_SESSION_SECRET the cookie keeps the old password key and warns only once", async () => {
  const { mod, warnings } = await adminAuth({ ADMIN_PASSWORD: "owner-password" });
  const cookie = mod.sessionCookie();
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

  const open = await adminAuth({ NODE_ENV: "production", ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" });
  assert.equal(open.mod.isAdminConfigured(), true);
  assert.equal(open.mod.verifyToken(open.mod.sessionCookie().value), true);
});

test("changing ADMIN_PASSWORD ends every admin session, and a cookie from before the change is refused", async () => {
  const before = await adminAuth({ ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" });
  const cookie = before.mod.sessionCookie().value;
  assert.equal(before.mod.verifyToken(cookie), true);
  const after = await adminAuth({ ADMIN_PASSWORD: "new-password", ADMIN_SESSION_SECRET: "cookie-key" });
  assert.equal(after.mod.verifyToken(cookie), false);
  assert.equal(after.mod.verifyToken(forge("cookie-key", "new-password")), true);
  const legacy = String(Date.now() + 60_000);
  assert.equal(after.mod.verifyToken(`${legacy}.${crypto.createHmac("sha256", "cookie-key").update(legacy).digest("hex")}`), false, "an unbound cookie from the old format is refused");
});
